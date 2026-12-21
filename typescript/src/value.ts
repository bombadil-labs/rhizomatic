// Typed values, one order and set membership: spec/alg2/01-values.md §1 under the local policy of
// docs/alg2/3-1-typed-keys.md. Canonical typed bytes and response digests:
// spec/alg2/05-typed-bytes.md under the local policy of docs/alg2/3-2-typed-bytes.md.
//
// makeValue checks a fully expanded type and one input of it, then builds an immutable checked
// value. Sets are sorted once by the value order and keep one of each equal group. sameType,
// compareValues and memberOf work on checked values only. A semantic refusal is a returned
// reason. A local limit throws ExecutionLimit with no value or answer. Host errors propagate.
//
// encodeValue and decodeValue handle the standalone five-item array and its SHA-256.
// encodeValuePair and decodeValuePair handle the embedded [type, payload] pair under an assumed
// preview.1 binding, with no digest. The decoders never sort or collapse a received
// representation: they check received order and build the checked value directly. The codec
// lives in this module because it reads and builds the private checked representation.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { MAX_POINTERS, reducedWithWidths, sha256, width, type Target } from "./assertion.ts";
import { MAX_REPORTS, ProbeWork } from "./internal/probe.ts";
import { DiscoverWork } from "./internal/discover-work.ts";
import { StrictWork } from "./internal/strict.ts";
import { LIMITS as DEMAND_LIMITS } from "./internal/totals.ts";
import { ExecutionLimit, framed, itemEnd, Unimplemented, Work } from "./restricted.ts";
import {
  MAX_NODES, MAX_TYPE_LEVELS, MAX_ITEM_OCTETS, MAX_RESULT_FIELDS,
  MAX_ARITHMETIC_UNITS, MAX_OPERATION_STEPS, MAX_OPERATION_COMPONENTS, RULE_LIMITS,
} from "./internal/limits.ts";
import { requireCalculationKey } from "./internal/calculation.ts";
import { isProgramArgumentKey } from "./internal/program.ts";

/** The local limits of one construction (docs/alg2/3-1-typed-keys.md, "One order and bounded work"). */
export { MAX_TYPE_LEVELS };
export { MAX_NODES };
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
  static comparisonCount(m: ValueWork): number { return m.#comparisons; }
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
let isChecked: (value: object) => boolean;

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
    isChecked = (value) => #payload in value;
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
function findName(m: ValueWork, names: readonly string[], name: string, xm?: ExpressionWork): number {
  let lo = 0;
  let hi = names.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    if (xm !== undefined) ExpressionWork.lookup(xm);
    const c = compareText(m, name, names[mid]!);
    if (c === 0) return mid;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return -1;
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
        const at = findName(b.m, r.names, b.text(pair[0]));
        if (at < 0 || seen[at] === 1) throw new Invalid();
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
  // The children already have their counts, so this adds one step per child.
  payloadNodes(ty, payload);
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
// Expanded sizes of checked parts, by object identity

// Each count is computed once per object and never from caller storage. A checked set counts
// its canonical elements. A shared part counts per appearance, but its count is looked up, not
// recomputed, so a container adds one step per child.
const payloadCounts = new WeakMap<object, number>();
const typeCounts = new WeakMap<Ty, number>();
const typeLevelCounts = new WeakMap<Ty, number>();

/** Expanded payload nodes of a checked payload: one per scalar, None or container, per appearance. */
function payloadNodes(ty: Ty, p: P): number {
  const k = ty.k;
  if (k <= TARGET || p === NONE) return 1;
  const known = payloadCounts.get(p as object);
  if (known !== undefined) return known;
  let n = 1;
  if (k === OPTION) {
    n += payloadNodes((ty as { of: Ty }).of, (p as Some).some);
  } else if (k === LIST || k === SET) {
    const of = (ty as { of: Ty }).of;
    for (const e of p as readonly P[]) n += payloadNodes(of, e);
  } else {
    const types = (ty as { types: readonly Ty[] }).types;
    const items = p as readonly P[];
    for (let i = 0; i < types.length; i += 1) n += payloadNodes(types[i]!, items[i]!);
  }
  payloadCounts.set(p as object, n);
  return n;
}

function counted<T extends P>(ty: Ty, p: T): T {
  payloadNodes(ty, p);
  return p;
}

/** Expanded type nodes, one per type occurrence. */
function typeNodes(ty: Ty): number {
  const k = ty.k;
  if (k <= TARGET) return 1;
  const known = typeCounts.get(ty);
  if (known !== undefined) return known;
  let n = 1;
  if (k === OPTION || k === LIST || k === SET) n += typeNodes((ty as { of: Ty }).of);
  else for (const t of (ty as { types: readonly Ty[] }).types) n += typeNodes(t);
  typeCounts.set(ty, n);
  return n;
}

/** Type levels: a scalar, Target or empty record is one, a container one above its deepest child. */
function typeLevels(ty: Ty): number {
  const k = ty.k;
  if (k <= TARGET) return 1;
  const known = typeLevelCounts.get(ty);
  if (known !== undefined) return known;
  let n = 0;
  if (k === OPTION || k === LIST || k === SET) n = typeLevels((ty as { of: Ty }).of);
  else for (const t of (ty as { types: readonly Ty[] }).types) n = Math.max(n, typeLevels(t));
  typeLevelCounts.set(ty, n + 1);
  return n + 1;
}

// ---------------------------------------------------------------------------------------------
// The one order

function element(m: ValueWork, ty: Ty, a: P, b: P, budget?: Comparisons): number {
  ValueWork.comparison(m);
  return order(m, ty, a, b, budget);
}

function sign(x: number | bigint): number {
  return x < 0 ? -1 : x > 0 ? 1 : 0;
}

/** -1, 0 or 1 for two payloads of one type. Records compare in name order, tuples by position. */
function order(m: ValueWork, ty: Ty, a: P, b: P, budget?: Comparisons): number {
  spendComponent(m, budget);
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
      return order(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some, budget);
    }
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i += 1) {
        const c = order(m, of, x[i]!, y[i]!, budget);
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
        const c = order(m, types[i]!, x[i]!, y[i]!, budget);
        if (c !== 0) return c;
      }
      return 0;
    }
    default:
      throw new Error("unreachable type code");
  }
}

/** One component visit: from the shared allowance first, stopping before an excess visit, then counted. */
function spendComponent(m: ValueWork, budget?: Comparisons): void {
  if (budget !== undefined) {
    if (budget.components === 0) {
      throw new ExecutionLimit(budget.sets === true
        ? `a Set construction exceeds ${MAX_SET_COMPONENTS} component visits`
        : `an operation run exceeds ${MAX_OPERATION_COMPONENTS} component visits`);
    }
    budget.components--;
  }
  ValueWork.component(m);
}

/**
 * Whether f's scalar sequence is an initial segment of e's (07 §1), equality and the empty f
 * included. No normalization or case folding. The walk stops at the first unequal pair of scalars,
 * charging both UTF-8 widths through it, or where either side ends, charging twice the common
 * width. Equal scalars occupy the same UTF-16 units, so both strings advance together. Constant
 * additional space; no encoding, slicing or early length test.
 */
function hasPrefix(m: ValueWork, e: string, f: string): boolean {
  const end = Math.min(e.length, f.length);
  let common = 0;
  for (let i = 0; i < end;) {
    const x = e.codePointAt(i)!;
    const y = f.codePointAt(i)!;
    if (x !== y) {
      ValueWork.octets(m, 2 * common + utf8Width(x) + utf8Width(y));
      return false;
    }
    common += utf8Width(x);
    i += x > 0xffff ? 2 : 1;
  }
  ValueWork.octets(m, 2 * common);
  return f.length <= e.length;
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

/** The remaining structural visits of one check (docs/alg2/3-4-target-options.md, "Bound checking"). */
interface Visits { left: number }

/**
 * Exact type equality. Each visited node, the root included even on identity, is one type check.
 * Under a check's allowance, stop before the visit that would exceed it.
 */
function typeEqual(m: ValueWork, a: Ty, b: Ty, visits?: Visits): boolean {
  if (visits !== undefined) {
    if (visits.left === 0) throw new ExecutionLimit(`a check exceeds ${MAX_CHECK_VISITS} type-node visits`);
    visits.left--;
  }
  ValueWork.typeCheck(m);
  if (a === b) return true;
  if (a.k !== b.k) return false;
  switch (a.k) {
    case OPTION:
    case LIST:
    case SET:
      return typeEqual(m, (a as { of: Ty }).of, (b as { of: Ty }).of, visits);
    case RECORD: {
      const x = a as Extract<Ty, { k: typeof RECORD }>;
      const y = b as Extract<Ty, { k: typeof RECORD }>;
      if (x.names.length !== y.names.length) return false;
      for (let i = 0; i < x.names.length; i += 1) {
        if (compareText(m, x.names[i]!, y.names[i]!) !== 0) return false;
        if (!typeEqual(m, x.types[i]!, y.types[i]!, visits)) return false;
      }
      return true;
    }
    case TUPLE: {
      const x = (a as { types: readonly Ty[] }).types;
      const y = (b as { types: readonly Ty[] }).types;
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!typeEqual(m, x[i]!, y[i]!, visits)) return false;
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

/** Whether x is a checked Value from this module. Reads no caller-defined property. */
export function isValue(x: unknown): x is Value {
  return typeof x === "object" && x !== null && isChecked(x);
}

/**
 * Whether a checked Value is a named record, empty or not: its type constructor only, with no
 * copy, walk or comparison (docs/alg2/4-17-retain-replay.md). A forged value throws TypeError.
 */
export function isRecordValue(value: Value): boolean {
  return open(value).type.k === RECORD;
}

/**
 * Exact type equality between a checked value and a fully expanded type (docs/alg2/3-16-requests.md).
 * A forged value throws TypeError first. The expected type is then checked and built once, under
 * the 3.1 limits and charging its nodes; an invalid one throws TypeError. The comparison stops at
 * the first difference, so its work is bounded by the expected type.
 */
export function hasType(value: Value, type: ValueType, meter: ValueWork = new ValueWork()): boolean {
  const x = open(value);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const want = expectedType(meter, type);
  if (want === undefined) throw new TypeError("hasType needs a ValueType");
  return typeEqual(meter, x.type, want);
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
  return { ok: true, member: contains(meter, of, e.payload, set.payload as readonly P[]) };
}

/** The argument and the set elements already have the same checked type. */
function contains(meter: ValueWork, of: Ty, needle: P, items: readonly P[], budget?: RunBudget): boolean {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const c = element(meter, of, needle, items[mid]!, budget);
    if (c === 0) return true;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return false;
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

// ---------------------------------------------------------------------------------------------
// Canonical typed bytes (spec/alg2/05-typed-bytes.md, docs/alg2/3-2-typed-bytes.md)

/**
 * The local ceiling on one input or output item, standalone or pair, inclusive. A private
 * execution policy of this witness, not a wire rule. Above it the operation throws ExecutionLimit.
 */
export { MAX_ITEM_OCTETS };

export type ValueDecodeRefusal = "invalid-encoding" | "unsupported" | "invalid-value" | "type-mismatch";
export type PairDecodeRefusal = "invalid-encoding" | "invalid-value" | "type-mismatch";

/** A standalone encoding and the SHA-256 of exactly those octets. */
export interface EncodedValue {
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
}
export interface EncodedPair {
  readonly bytes: Uint8Array;
}
export type DecodeValueResult =
  | { readonly ok: true; readonly value: Value; readonly digest: Uint8Array }
  | { readonly ok: false; readonly reason: ValueDecodeRefusal };
export type DecodePairResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: PairDecodeRefusal };

const VALUE_DOMAIN = "rhizomatic.value";
const VALUE_GENERATION = 2n;
const VALUE_PROFILE = "preview.1";
const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** ["rhizomatic.value", 2, "preview.1", followed by the type and payload: 29 octets. */
const PREFIX: Uint8Array = (() => {
  const domain = utf8.encode(VALUE_DOMAIN);
  const profile = utf8.encode(VALUE_PROFILE);
  return Uint8Array.of(0x85, 0x60 | domain.length, ...domain, 0x02, 0x60 | profile.length, ...profile);
})();
const PAIR_HEAD = 0x82;

/** Scalar components on the wire, by variant. One component is written bare, more as an array. */
const FIELD_COUNT = [1, 2, 1, 2, 1, 1, 1, 1, 3, 2] as const;
const TWO_64 = 1n << 64n;

// ---- Encoding ------------------------------------------------------------------------------

/**
 * Canonical bytes of a checked value. The encoding follows the checked type and contents alone:
 * sets and record fields are already in canonical order, so nothing is sorted, merged or reduced.
 * The exact size is bounded before any output is allocated. A forged value throws TypeError.
 */
export function encodeValue(value: Value, meter: ValueWork = new ValueWork()): EncodedValue {
  const { type, payload } = open(value);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const bytes = emit(meter, PREFIX, type, payload);
  Work.hash(ValueWork.budget(meter), bytes.length);
  return { bytes, digest: sha256(bytes) };
}

/** The embedded [type, payload] pair of 05 §1, under the preview.1 binding the caller assumes. */
export function encodeValuePair(value: Value, meter: ValueWork = new ValueWork()): EncodedPair {
  const { type, payload } = open(value);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  return { bytes: emit(meter, Uint8Array.of(PAIR_HEAD), type, payload) };
}

function emit(m: ValueWork, prefix: Uint8Array, ty: Ty, p: P): Uint8Array {
  const sizer = new Sizer(prefix.length);
  sizer.type(ty);
  sizer.payload(ty, p);
  const out = new Out(m, new Uint8Array(sizer.total));
  out.raw(prefix);
  out.type(ty);
  out.payload(ty, p);
  if (out.at !== out.bytes.length) throw new Error("typed value size disagrees with its encoding");
  return out.bytes;
}

function headSize(argument: number | bigint): number {
  return argument < 24 ? 1 : argument < 0x100 ? 2 : argument < 0x10000 ? 3 : argument < 0x100000000 ? 5 : 9;
}

/** The CBOR argument of an integer: z itself, or −1−z for a negative z. */
function argumentOf(z: bigint): bigint {
  return z < 0n ? -1n - z : z;
}

/** Octets of the shortest big-endian magnitude, for a bignum argument of at least 2^64. */
function magnitudeLength(a: bigint): number {
  return Math.ceil(a.toString(16).length / 2);
}

/**
 * Adds the exact encoded size without writing, and stops as soon as the item would exceed the
 * local ceiling. Repeated appearances of one string or byte array are counted per appearance.
 */
class Sizer {
  total: number;
  readonly limit: number;
  readonly what: string;
  constructor(start: number, limit: number = MAX_ITEM_OCTETS, what = "a typed value item") {
    this.total = start;
    this.limit = limit;
    this.what = what;
    if (start > limit) throw new ExecutionLimit(`${what} exceeds ${limit} octets`);
  }

  add(octets: number): void {
    this.total += octets;
    if (this.total > this.limit) {
      throw new ExecutionLimit(`${this.what} exceeds ${this.limit} octets`);
    }
  }
  head(argument: number | bigint): void { this.add(headSize(argument)); }
  text(s: string): void {
    const n = Buffer.byteLength(s, "utf8");
    this.head(n);
    this.add(n);
  }
  bstr(b: Uint8Array): void {
    this.head(b.length);
    this.add(b.length);
  }
  integer(z: bigint): void {
    const a = argumentOf(z);
    if (a < TWO_64) return this.head(a);
    const n = magnitudeLength(a);
    this.add(1);
    this.head(n);
    this.add(n);
  }

  type(ty: Ty): void {
    const k = ty.k;
    if (k <= TARGET) return this.head(k);
    this.add(2); // a two-item array head and the constructor code, both below 24
    if (k === OPTION || k === LIST || k === SET) return this.type((ty as { of: Ty }).of);
    const types = (ty as { types: readonly Ty[] }).types;
    this.head(types.length);
    if (k === RECORD) {
      const names = (ty as { names: readonly string[] }).names;
      for (let i = 0; i < types.length; i += 1) {
        this.add(1);
        this.text(names[i]!);
        this.type(types[i]!);
      }
    } else {
      for (const t of types) this.type(t);
    }
  }

  payload(ty: Ty, p: P): void {
    const k = ty.k;
    if (k < TARGET) return this.scalar(k, p, false);
    switch (k) {
      case TARGET:
        return this.scalar((p as Tgt).v, (p as Tgt).p, true);
      case OPTION:
        this.add(1);
        if (p !== NONE) this.payload((ty as { of: Ty }).of, (p as Some).some);
        return;
      case LIST:
      case SET: {
        const of = (ty as { of: Ty }).of;
        const items = p as readonly P[];
        this.head(items.length);
        for (const e of items) this.payload(of, e);
        return;
      }
      default: {
        const types = (ty as { types: readonly Ty[] }).types;
        const items = p as readonly P[];
        this.head(items.length);
        for (let i = 0; i < types.length; i += 1) this.payload(types[i]!, items[i]!);
      }
    }
  }

  /** Under Target the array also holds the variant code. */
  scalar(v: number, p: P, tagged: boolean): void {
    const fields = FIELD_COUNT[v]!;
    if (tagged) this.add(2); // array head of at most four items and a code below 24
    else if (fields > 1) this.add(1);
    switch (KINDS[v]) {
      case "bool":
        return this.add(1);
      case "number":
        this.integer((p as Num).n);
        return this.integer((p as Num).d);
      case "text":
        return this.text(p as string);
      case "bytes":
        this.text((p as Byt).media);
        return this.bstr((p as Byt).contents);
      case "time":
        return this.integer((p as Int).z);
      case "entity":
      case "ref":
      case "key":
        return this.bstr(p as Uint8Array);
      case "external":
        for (const s of p as readonly string[]) this.text(s);
        return;
      case "occurrence":
        this.bstr((p as Occ).address);
        return this.integer((p as Occ).position.z);
      default:
        throw new Error("unreachable scalar code");
    }
  }
}

/**
 * A result or report can combine numbers from independently checked inputs. Predict the work
 * of one fresh reader while sizing, without repeating gcd checks or spending the sender's Work.
 * Filtering a Set can also make formerly separated rows neighbours. Only when the largest widths
 * could cross the guard do we need to check which Numbers the reader will actually compare.
 */
class PortableSizer extends Sizer {
  readonly receipt = new Work();
  readonly meter: ValueWork;
  private maxNumerator = 0;
  private maxDenominator = 0;

  constructor(start: number, limit: number, what: string, meter: ValueWork) {
    super(start, limit, what);
    this.meter = meter;
  }

  override scalar(v: number, p: P, tagged: boolean): void {
    if (KINDS[v] === "number") {
      const { wn, wd } = p as Num;
      Work.chargeFraction(this.receipt, wn, wd);
      this.maxNumerator = Math.max(this.maxNumerator, wn);
      this.maxDenominator = Math.max(this.maxDenominator, wd);
    }
    super.scalar(v, p, tagged);
  }

  override payload(ty: Ty, p: P): void {
    super.payload(ty, p);
    if (ty.k !== SET || this.maxNumerator * this.maxDenominator <= MAX_COMPARISON_WIDTH) return;
    const of = (ty as { of: Ty }).of;
    const items = p as readonly P[];
    for (let i = 1; i < items.length; i++) {
      if (element(this.meter, of, items[i - 1]!, items[i]!) >= 0) throw new Error("a checked Set is out of order");
    }
  }
}

/** Writes into storage of the exact size the Sizer measured. */
class Out {
  at = 0;
  readonly m: ValueWork;
  readonly bytes: Uint8Array;
  constructor(m: ValueWork, bytes: Uint8Array) {
    this.m = m;
    this.bytes = bytes;
  }

  raw(b: Uint8Array): void {
    this.bytes.set(b, this.at);
    this.at += b.length;
  }
  head(major: number, argument: number | bigint): void {
    const top = major << 5;
    if (argument < 24) {
      this.bytes[this.at++] = top | Number(argument);
      return;
    }
    const w = argument < 0x100 ? 1 : argument < 0x10000 ? 2 : argument < 0x100000000 ? 4 : 8;
    this.bytes[this.at++] = top | (24 + Math.log2(w));
    let a = BigInt(argument);
    for (let i = w - 1; i >= 0; i -= 1, a >>= 8n) this.bytes[this.at + i] = Number(a & 0xffn);
    this.at += w;
  }
  text(s: string): void {
    const n = Buffer.byteLength(s, "utf8");
    this.head(3, n);
    const { written } = utf8.encodeInto(s, this.bytes.subarray(this.at, this.at + n));
    if (written !== n) throw new Error("text encoding disagrees with its measured size");
    this.at += n;
    ValueWork.octets(this.m, n);
  }
  bstr(b: Uint8Array): void {
    this.head(2, b.length);
    this.raw(b);
    ValueWork.octets(this.m, b.length);
  }
  integer(z: bigint, w: number): void {
    ValueWork.widths(this.m, w);
    const a = argumentOf(z);
    if (a < TWO_64) return this.head(z < 0n ? 1 : 0, a);
    this.bytes[this.at++] = z < 0n ? 0xc3 : 0xc2;
    let hex = a.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    this.head(2, hex.length / 2);
    this.at += Buffer.from(this.bytes.buffer, this.bytes.byteOffset + this.at, hex.length / 2).write(hex, "hex");
  }

  type(ty: Ty): void {
    ValueWork.nodes(this.m, 1, 0);
    const k = ty.k;
    if (k <= TARGET) return this.head(0, k);
    this.head(4, 2);
    this.head(0, k);
    if (k === OPTION || k === LIST || k === SET) return this.type((ty as { of: Ty }).of);
    const types = (ty as { types: readonly Ty[] }).types;
    this.head(4, types.length);
    if (k === RECORD) {
      const names = (ty as { names: readonly string[] }).names;
      for (let i = 0; i < types.length; i += 1) {
        this.head(4, 2);
        this.text(names[i]!);
        this.type(types[i]!);
      }
    } else {
      for (const t of types) this.type(t);
    }
  }

  payload(ty: Ty, p: P): void {
    ValueWork.nodes(this.m, 0, 1);
    const k = ty.k;
    if (k < TARGET) return this.scalar(k, p, false);
    switch (k) {
      case TARGET:
        return this.scalar((p as Tgt).v, (p as Tgt).p, true);
      case OPTION:
        if (p === NONE) return this.head(4, 0);
        this.head(4, 1);
        return this.payload((ty as { of: Ty }).of, (p as Some).some);
      case LIST:
      case SET: {
        const of = (ty as { of: Ty }).of;
        const items = p as readonly P[];
        this.head(4, items.length);
        for (const e of items) this.payload(of, e);
        return;
      }
      default: {
        const types = (ty as { types: readonly Ty[] }).types;
        const items = p as readonly P[];
        this.head(4, items.length);
        for (let i = 0; i < types.length; i += 1) this.payload(types[i]!, items[i]!);
      }
    }
  }

  scalar(v: number, p: P, tagged: boolean): void {
    const fields = FIELD_COUNT[v]!;
    if (tagged) {
      this.head(4, 1 + fields);
      this.head(0, v);
    } else if (fields > 1) {
      this.head(4, fields);
    }
    switch (KINDS[v]) {
      case "bool":
        this.bytes[this.at++] = p === true ? 0xf5 : 0xf4;
        return;
      case "number":
        this.integer((p as Num).n, (p as Num).wn);
        return this.integer((p as Num).d, (p as Num).wd);
      case "text":
        return this.text(p as string);
      case "bytes":
        this.text((p as Byt).media);
        return this.bstr((p as Byt).contents);
      case "time":
        return this.integer((p as Int).z, (p as Int).w);
      case "entity":
      case "ref":
      case "key":
        return this.bstr(p as Uint8Array);
      case "external":
        for (const s of p as readonly string[]) this.text(s);
        return;
      case "occurrence":
        this.bstr((p as Occ).address);
        return this.integer((p as Occ).position.z, (p as Occ).position.w);
      default:
        throw new Error("unreachable scalar code");
    }
  }
}

// ---- Decoding ------------------------------------------------------------------------------

/**
 * Decodes one standalone item (05 §4) to a checked value and the SHA-256 of the supplied octets.
 *
 * An expected type is checked and copied first, before the input is read: an invalid one throws
 * TypeError and one past the local limits throws ExecutionLimit. Then the input's real extent is
 * bounded by MAX_ITEM_OCTETS and shared storage is copied once. The checks follow 05 §4: framing
 * and domain (invalid-encoding), binding (unsupported), arity, schema and payload
 * (invalid-value), then the expected type (type-mismatch). The input is hashed once, on success.
 */
export function decodeValue(bytes: Uint8Array, expected?: ValueType, meter: ValueWork = new ValueWork()): DecodeValueResult {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const want = expectedType(meter, expected);
  const input = snapshot(meter, bytes);
  if (!framed(input, ValueWork.budget(meter))) return { ok: false, reason: "invalid-encoding" };
  const c = new Cursor(input);
  const count = c.array();
  if (count === null || count === 0 || c.text() !== VALUE_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (count < 3 || c.uint() !== VALUE_GENERATION || c.text() !== VALUE_PROFILE) {
    return { ok: false, reason: "unsupported" };
  }
  if (count !== 5) return { ok: false, reason: "invalid-value" };
  const decoded = typedItem(meter, c, want);
  if (!decoded.ok) return decoded;
  Work.hash(ValueWork.budget(meter), input.length);
  return { ok: true, value: decoded.value, digest: sha256(input) };
}

/**
 * Decodes exactly one embedded [type, payload] pair under the preview.1 binding the caller
 * assumes (05 §1). One complete restricted item (invalid-encoding), then the two-item array and
 * its contents (invalid-value), then the expected type (type-mismatch). No digest.
 */
export function decodeValuePair(bytes: Uint8Array, expected?: ValueType, meter: ValueWork = new ValueWork()): DecodePairResult {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const want = expectedType(meter, expected);
  const input = snapshot(meter, bytes);
  if (!framed(input, ValueWork.budget(meter))) return { ok: false, reason: "invalid-encoding" };
  const c = new Cursor(input);
  if (c.array() !== 2) return { ok: false, reason: "invalid-value" };
  return typedItem(meter, c, want);
}

/** A checked private copy of the expected type, or undefined when none was given. */
function expectedType(m: ValueWork, expected: unknown): Ty | undefined {
  if (expected === undefined) return undefined;
  try {
    return checkType(new Build(m), expected, 1);
  } catch (error) {
    if (error instanceof Invalid) throw new TypeError("the expected type is not a valid ValueType");
    throw error;
  }
}

/** The real extent of a Uint8Array or Buffer, bounded first. Shared storage is copied once. */
function snapshot(m: ValueWork, bytes: unknown): Uint8Array {
  if (!isUint8Array(bytes)) throw new TypeError("the input must be a Uint8Array");
  const length: number = Reflect.get(Uint8Array.prototype, "length", bytes);
  if (length > MAX_ITEM_OCTETS) throw new ExecutionLimit(`a typed value item exceeds ${MAX_ITEM_OCTETS} octets`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", bytes);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", bytes);
  const view = new Uint8Array(buffer, offset, length);
  if (!isSharedArrayBuffer(buffer)) return view;
  Work.copy(ValueWork.budget(m), length);
  return new Uint8Array(view);
}

/** The type and payload items, then the expected type. The cursor is framed and positioned. */
function typedItem(m: ValueWork, c: Cursor, want: Ty | undefined): DecodePairResult {
  const b = new Build(m);
  let value: Value;
  try {
    const ty = readType(b, c, 1);
    value = construct(ty, readPayload(b, c, ty));
    if (c.at !== c.bytes.length) throw new Error("a framed typed item was not fully consumed");
    if (want !== undefined && !typeEqual(m, ty, want)) return { ok: false, reason: "type-mismatch" };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-value" };
    throw error;
  }
  return { ok: true, value };
}

/**
 * Reads items from input that framed() accepted. Each read consumes exactly one item when it
 * returns a value, and consumes nothing when it returns null. Byte strings are fresh copies.
 */
class Cursor {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private major(): number {
    return this.at < this.bytes.length ? this.bytes[this.at]! >> 5 : -1;
  }
  /** Consume one head and return its argument. */
  private argument(): bigint {
    const info = this.bytes[this.at++]! & 0x1f;
    if (info < 24) return BigInt(info);
    const w = 1 << (info - 24);
    let a = 0n;
    for (let i = 0; i < w; i += 1) a = (a << 8n) | BigInt(this.bytes[this.at++]!);
    return a;
  }
  private take(major: number): bigint | null {
    return this.major() === major ? this.argument() : null;
  }

  uint(): bigint | null { return this.take(0); }
  isUint(): boolean { return this.major() === 0; }
  array(): number | null {
    const n = this.take(4);
    return n === null ? null : Number(n);
  }
  /** The UTF-8 length of the last text read. */
  textOctets = 0;
  text(): string | null {
    const n = this.take(3);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    this.textOctets = Number(n);
    return strictUtf8.decode(this.bytes.subarray(start, this.at));
  }
  bstr(): Uint8Array | null {
    const n = this.take(2);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    return this.bytes.slice(start, this.at);
  }
  integer(): bigint | null {
    const major = this.major();
    if (major === 0) return this.argument();
    if (major === 1) return -1n - this.argument();
    if (major !== 6) return null;
    const tag = this.argument(); // framing admitted only bignum tags 2 and 3 on a byte string
    const n = Number(this.take(2)!);
    const start = this.at;
    this.at += n;
    const m = BigInt(`0x${Buffer.from(this.bytes.buffer, this.bytes.byteOffset + start, n).toString("hex")}`);
    return tag === 2n ? m : -1n - m;
  }
  bool(): boolean | null {
    const octet = this.bytes[this.at];
    if (octet !== 0xf4 && octet !== 0xf5) return null;
    this.at += 1;
    return octet === 0xf5;
  }
}

/**
 * One schema item. Each type occurrence is one node and one level as in makeValue. A declared
 * count is checked against the remaining nodes before any child is read. Record names must be
 * strictly increasing as received, each checked against its predecessor once.
 */
function readType(b: Build, c: Cursor, level: number): Ty {
  if (level > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a type exceeds ${MAX_TYPE_LEVELS} levels`);
  b.node("type");
  if (c.isUint()) {
    const code = c.uint()!;
    if (code > BigInt(TARGET)) throw new Invalid();
    return SCALARS[Number(code)]!;
  }
  if (c.array() !== 2) throw new Invalid();
  const code = c.uint();
  if (code === null) throw new Invalid();
  switch (code) {
    case BigInt(OPTION):
    case BigInt(LIST):
    case BigInt(SET): {
      const k = Number(code) as typeof OPTION | typeof LIST | typeof SET;
      return Object.freeze({ k, of: readType(b, c, level + 1) });
    }
    case BigInt(RECORD): {
      const count = c.array();
      if (count === null) throw new Invalid();
      b.requireNodes(count);
      const names: string[] = [];
      const types: Ty[] = [];
      for (let i = 0; i < count; i += 1) {
        if (c.array() !== 2) throw new Invalid();
        const name = c.text();
        if (name === null) throw new Invalid();
        ValueWork.octets(b.m, c.textOctets);
        if (i > 0 && compareText(b.m, names[i - 1]!, name) >= 0) throw new Invalid();
        names.push(name);
        types.push(readType(b, c, level + 1));
      }
      return Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) });
    }
    case BigInt(TUPLE): {
      const count = c.array();
      if (count === null || count === 0) throw new Invalid();
      b.requireNodes(count);
      const types: Ty[] = [];
      for (let i = 0; i < count; i += 1) types.push(readType(b, c, level + 1));
      return Object.freeze({ k: TUPLE, types: Object.freeze(types) });
    }
    default:
      throw new Invalid();
  }
}

/**
 * One payload item under its declared type. Each value occurrence is one node. Set elements are
 * compared with their predecessor once as they arrive: an equal or descending pair refuses at
 * once. Lists keep order and repeats. Records and tuples need exactly one payload per field.
 */
function readPayload(b: Build, c: Cursor, ty: Ty): P {
  b.node("value");
  const k = ty.k;
  if (k < TARGET) {
    const fields = FIELD_COUNT[k]!;
    if (fields > 1 && c.array() !== fields) throw new Invalid();
    return readScalar(b, c, k);
  }
  switch (k) {
    case TARGET: {
      const count = c.array();
      if (count === null || count === 0) throw new Invalid();
      const v = c.uint();
      if (v === null || v >= BigInt(TARGET) || count !== 1 + FIELD_COUNT[Number(v)]!) throw new Invalid();
      return Object.freeze({ v: Number(v), p: readScalar(b, c, Number(v)) });
    }
    case OPTION: {
      const count = c.array();
      if (count === 0) return NONE;
      if (count !== 1) throw new Invalid();
      return counted(ty, Object.freeze({ some: readPayload(b, c, (ty as { of: Ty }).of) }));
    }
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const count = c.array();
      if (count === null) throw new Invalid();
      b.requireNodes(count);
      const out: P[] = [];
      for (let i = 0; i < count; i += 1) {
        const e = readPayload(b, c, of);
        if (k === SET && i > 0 && element(b.m, of, out[i - 1]!, e) >= 0) throw new Invalid();
        out.push(e);
      }
      return counted(ty, Object.freeze(out));
    }
    default: {
      const types = (ty as { types: readonly Ty[] }).types;
      if (c.array() !== types.length) throw new Invalid();
      b.requireNodes(types.length);
      const out: P[] = [];
      for (let i = 0; i < types.length; i += 1) out.push(readPayload(b, c, types[i]!));
      return counted(ty, Object.freeze(out));
    }
  }
}

/** The components of one scalar after any enclosing array head, with the 02 §2 constraints. */
function readScalar(b: Build, c: Cursor, v: number): P {
  switch (KINDS[v]) {
    case "bool": {
      const value = c.bool();
      if (value === null) throw new Invalid();
      return value;
    }
    case "number": {
      const { z: n, w: wn } = readInt(b, c);
      const { z: d, w: wd } = readInt(b, c);
      if (d <= 0n) throw new Invalid();
      if (!reducedWithWidths(n, d, wn, wd, ValueWork.budget(b.m))) throw new Invalid();
      return Object.freeze({ n, d, wn, wd });
    }
    case "text":
      return readText(b, c);
    case "bytes": {
      const media = readText(b, c);
      if (media === "") throw new Invalid();
      return Object.freeze({ media, contents: readBytes(b, c) });
    }
    case "time":
      return readInt(b, c);
    case "entity": {
      const name = readBytes(b, c);
      if (name.length === 0) throw new Invalid();
      return name;
    }
    case "ref":
    case "key": {
      const value = readBytes(b, c);
      if (value.length !== 32) throw new Invalid();
      return value;
    }
    case "external":
      return Object.freeze([readText(b, c), readText(b, c), readText(b, c)]);
    case "occurrence": {
      const address = readBytes(b, c);
      if (address.length !== 32) throw new Invalid();
      const position = readInt(b, c);
      if (position.z < 0n) throw new Invalid();
      return Object.freeze({ address, position });
    }
    default:
      throw new Error("unreachable scalar code");
  }
}

function readText(b: Build, c: Cursor): string {
  const s = c.text();
  if (s === null) throw new Invalid();
  ValueWork.octets(b.m, c.textOctets);
  return s;
}

function readBytes(b: Build, c: Cursor): Uint8Array {
  const value = c.bstr();
  if (value === null) throw new Invalid();
  ValueWork.octets(b.m, value.length);
  Work.copy(ValueWork.budget(b.m), value.length);
  return value;
}

function readInt(b: Build, c: Cursor): Int {
  const z = c.integer();
  if (z === null) throw new Invalid();
  const w = width(z);
  ValueWork.widths(b.m, w);
  return Object.freeze({ z, w });
}

// ---- Result records (spec/alg2/12-result-bytes.md §1, docs/alg2/4-2-result-bytes.md) --------
//
// The outputs and candidates records of a result item are embedded pairs [type, payload] whose
// type is a named record of relations. ./internal/result.ts frames the envelope and owns the
// portable result; the two functions below read and write the pairs here because they need the
// private checked representation. Neither builds a Value from host records: the reader builds
// each field from received bytes it has checked, the writer takes checked Values only.

export { MAX_RESULT_FIELDS };

/** One field of a result record: an exact label and a checked relation. */
export interface RecordField {
  readonly label: string;
  readonly value: Value;
}

/** One record read from a result item, and the offset just after it. */
export interface RecordRead {
  readonly fields: readonly RecordField[];
  readonly end: number;
}

/** A relation: Set(T) with T a named record or a tuple. */
function relationTy(ty: Ty): boolean {
  if (ty.k !== SET) return false;
  const of = (ty as { of: Ty }).of.k;
  return of === RECORD || of === TUPLE;
}

/** The chapter 01 Text order of two labels: unsigned UTF-8, a proper prefix first. Charges the octets compared. */
export function labelOrder(a: string, b: string, meter: ValueWork): number {
  return compareText(meter, a, b);
}

/**
 * Reads one record pair [[14, fields], payloads] at offset `at`. Check its own framing here
 * (12 §1, 05 §§1–2). Returns null on any violation: the pair head, the record type, a field count
 * below `minimum`, an empty or repeated label, labels out of strict Text order, a field type other than a relation
 * of either row form, or a payload outside its type. A field count above `allowance` throws
 * ExecutionLimit before any field is read. One construction allowance covers the pair: the outer
 * record counts one type node and one payload node at level one, each field type starts at level
 * two, and every shared subtree counts per appearance. The fraction budget is the meter's Work,
 * shared with any other pair read on the same meter. Report comparisons after all byte access.
 * Received order is checked once per neighbouring pair, never repaired.
 */
export function readResultRecord(
  bytes: Uint8Array,
  at: number,
  allowance: number,
  minimum: 0 | 1,
  meter: ValueWork,
  compared: (n: number) => void,
): RecordRead | null {
  // This helper is callable separately from the result reader. Never trust a caller's
  // framing or use Buffer.slice for checked bytes. Read no caller properties between
  // framing and construction, even via the meter callback.
  if (!Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(allowance) || allowance < 0 ||
      allowance > MAX_RESULT_FIELDS || (minimum !== 0 && minimum !== 1)) throw new TypeError("invalid record bounds");
  const input = snapshot(meter, bytes);
  const end = itemEnd(input, at, ValueWork.budget(meter));
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  const b = new Build(meter);
  let comparisons = 0;
  try {
    if (c.array() !== 2) throw new Invalid();
    b.node("type");
    if (c.array() !== 2 || c.uint() !== BigInt(RECORD)) throw new Invalid();
    const count = c.array();
    if (count === null) throw new Invalid();
    if (count > allowance) throw new ExecutionLimit("a result exceeds its field allowance");
    if (count < minimum) throw new Invalid();
    b.requireNodes(count);
    const names: string[] = [];
    const types: Ty[] = [];
    for (let i = 0; i < count; i += 1) {
      if (c.array() !== 2) throw new Invalid();
      const name = c.text();
      if (name === null) throw new Invalid();
      ValueWork.octets(b.m, c.textOctets);
      if (name === "") throw new Invalid();
      if (i > 0) {
        comparisons++;
        if (compareText(b.m, names[i - 1]!, name) >= 0) throw new Invalid();
      }
      const ty = readType(b, c, 2);
      if (!relationTy(ty)) throw new Invalid();
      names.push(name);
      types.push(ty);
    }
    b.node("value");
    if (c.array() !== count) throw new Invalid();
    b.requireNodes(count);
    const fields: RecordField[] = [];
    for (let i = 0; i < count; i += 1) {
      const ty = types[i]!;
      fields.push(Object.freeze({ label: names[i]!, value: construct(ty, readPayload(b, c, ty)) }));
    }
    if (c.at !== end) throw new Error("a framed record was not fully consumed");
    return Object.freeze({ fields: Object.freeze(fields), end });
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  } finally {
    compared(comparisons);
  }
}

/**
 * Reads one embedded [type, payload] pair of any type at offset `at` (05 §§1–2,
 * docs/alg2/4-5-invocation-items.md). It frames the pair again within `bytes` and charges that
 * scan, so it never trusts a caller's framing. Returns null on any violation of the pair: the
 * two-item head, the schema or a payload outside its type, an unsorted or repeated Set element or
 * an unreduced Number. Otherwise the checked Value, the offset just after the pair and the
 * expanded type plus payload nodes it used. One construction allowance covers the pair: 128 type
 * levels and 65,536 nodes, each shared subtree per appearance, a crossing throwing ExecutionLimit
 * at the point reached. The fraction budget and the Number comparison guard are the meter's Work,
 * shared with any other pair read on the same Work. Shared storage is copied once, as for any
 * reader here; an unshared view is read in place and never retained.
 */
export function readEmbeddedPair(bytes: Uint8Array, at: number, meter: ValueWork): { readonly value: Value; readonly end: number; readonly nodes: number } | null {
  if (!Number.isSafeInteger(at) || at < 0) throw new TypeError("invalid pair offset");
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const input = snapshot(meter, bytes);
  const end = itemEnd(input, at, ValueWork.budget(meter));
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  const b = new Build(meter);
  try {
    if (c.array() !== 2) throw new Invalid();
    const ty = readType(b, c, 1);
    const value = construct(ty, readPayload(b, c, ty));
    if (c.at !== end) throw new Invalid();
    return Object.freeze({ value, end, nodes: MAX_NODES - b.remaining });
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}

/**
 * Writes a result item: `head` (the envelope up to and including the form), then one record pair
 * per entry of `records`, each a nonempty-label list of relations already in strict Text order.
 * Every bound is checked before any output is allocated: per record the type levels (the outer
 * record at level one) and the expanded type and payload nodes (the outer record once in each,
 * every shared subtree per appearance), then the octets of the whole item against `maxOctets`,
 * stopping on the first crossing addition. A value under several labels is measured once and
 * added per appearance, so a repeated large field stops without being walked or copied again.
 * Returns the bytes and the span of each record pair. A field that is not a relation is a defect
 * of the caller and throws Error.
 */
export function writeResultRecords(
  head: Uint8Array,
  records: readonly (readonly RecordField[])[],
  maxOctets: number,
  meter: ValueWork,
): { readonly bytes: Uint8Array; readonly spans: readonly (readonly [start: number, end: number])[] } {
  // No caller-provided array method may see the private type or payload.
  if (!Number.isSafeInteger(maxOctets) || maxOctets < 0 || maxOctets > MAX_ITEM_OCTETS) throw new TypeError("invalid result size limit");
  const prefix = snapshot(meter, head);
  type Opened = { label: string; value: Value; ty: Ty; p: P };
  const opened: Opened[][] = [];
  let count = 0;
  for (const fields of records) {
    if (opened.length === 2) throw new TypeError("a result has at most two records");
    const row: Opened[] = [];
    for (const { label, value } of fields) {
      if (++count > MAX_RESULT_FIELDS) throw new ExecutionLimit(`a result exceeds ${MAX_RESULT_FIELDS} fields`);
      if (typeof label !== "string") throw new TypeError("expected a result label");
      const { type, payload } = open(value);
      if (!relationTy(type)) throw new Error("a result field must be a relation");
      row.push({ label, value, ty: type, p: payload });
    }
    opened.push(row);
  }
  for (const fields of opened) {
    let levels = 0;
    let nodes = 2;
    for (const f of fields) {
      levels = Math.max(levels, typeLevels(f.ty));
      nodes += typeNodes(f.ty) + payloadNodes(f.ty, f.p);
    }
    if (1 + levels > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result record exceeds ${MAX_TYPE_LEVELS} type levels`);
    if (nodes > MAX_NODES) throw new ExecutionLimit(`a result record exceeds ${MAX_NODES} expanded nodes`);
  }
  // Exact size first, each distinct value measured once in this call.
  const measured = new Map<Value, { octets: number; fractions: number }>();
  const sizer = new PortableSizer(prefix.length, maxOctets, "a result", meter);
  for (const fields of opened) {
    sizer.add(3); // the pair head, the record type's array head and code 14
    sizer.head(fields.length);
    for (const f of fields) {
      sizer.add(1);
      sizer.text(f.label);
      const prior = measured.get(f.value);
      if (prior === undefined) {
        const start = sizer.total;
        const spent = sizer.receipt.fractions;
        sizer.type(f.ty);
        sizer.payload(f.ty, f.p);
        measured.set(f.value, { octets: sizer.total - start, fractions: sizer.receipt.fractions - spent });
      } else {
        sizer.add(prior.octets);
        // Repeat the field's whole charge once, without walking it again.
        if (prior.fractions > 0) Work.chargeFraction(sizer.receipt, prior.fractions, 1);
      }
    }
    sizer.head(fields.length);
  }
  const out = new Out(meter, new Uint8Array(sizer.total));
  out.raw(prefix);
  const spans: (readonly [number, number])[] = [];
  for (const fields of opened) {
    const start = out.at;
    ValueWork.nodes(meter, 1, 1);
    out.head(4, 2);
    out.head(4, 2);
    out.head(0, RECORD);
    out.head(4, fields.length);
    for (const f of fields) {
      out.head(4, 2);
      out.text(f.label);
      out.type(f.ty);
    }
    out.head(4, fields.length);
    for (const f of fields) out.payload(f.ty, f.p);
    spans.push(Object.freeze([start, out.at] as const));
  }
  if (out.at !== out.bytes.length) throw new Error("a result's size disagrees with its encoding");
  return Object.freeze({ bytes: out.bytes, spans: Object.freeze(spans) });
}

// ---- Invocation arguments (spec/alg2/13-invocations.md §1, docs/alg2/4-7-root.md) ------------
//
// ./internal/root.ts writes the root item of an authorized binding. Its arguments are embedded
// pairs of checked Values, so their bounds, sizes and bytes come from the private representation.

/** The ceilings an argument list must fit before it is written. All inclusive. */
export interface ArgumentBounds {
  /** Type levels of one pair, the outermost type at level one. */
  readonly levels: number;
  /** Expanded type plus payload nodes of one pair, each shared subtree per appearance. */
  readonly pairNodes: number;
  /** Expanded nodes across every pair of the list. */
  readonly nodes: number;
  /** Octets of the whole item the pairs belong to. */
  readonly octets: number;
}

/** The measured arguments of one item, written later into storage of the exact size. */
export interface SizedArguments {
  /** The running item size after the pairs, starting from the given offset. */
  readonly total: number;
  /** Expanded nodes across the pairs, and the fraction units a fresh reader spends on them. */
  readonly nodes: number;
  readonly fractions: number;
  /** Writes the pairs, without their array head, at `at` in `bytes`. Returns the offset after them. */
  readonly write: (bytes: Uint8Array, at: number) => number;
}

/**
 * Bounds and sizes the argument pairs of one invocation item in order, each appearance in full:
 * per pair its type levels, then its expanded nodes against the pair and list ceilings, before its
 * payload is walked; then its encoded size against the item ceiling, stopping at the first
 * crossing addition. A Value at several positions is walked once and charged per appearance:
 * octets, nodes and fraction units alike. One fresh fraction budget covers the list, as one
 * fresh reader spends it, and the landed Number guard checks the neighbours a reader will compare
 * within each Set. Report the size measured even if a later pair crosses a limit.
 */
export function sizeArgumentPairs(
  values: readonly Value[], start: number, bounds: ArgumentBounds, meter: ValueWork,
  charge: { readonly pair: (nodes: number) => void; readonly measured: (octets: number, units: number) => void },
): SizedArguments {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  // Keep opened payloads inside this module, including for caller-defined array methods.
  const opened = [];
  for (const value of values) opened.push({ value, ...open(value) });
  const sizer = new PortableSizer(start, bounds.octets, "an invocation item", meter);
  try {
    return sizePairs(opened, sizer, bounds, meter, charge.pair);
  } finally {
    // Work spent before a crossing still counts.
    charge.measured(sizer.total, sizer.receipt.fractions);
  }
}

function sizePairs(
  opened: readonly { readonly value: Value; readonly type: Ty; readonly payload: P }[], sizer: PortableSizer, bounds: ArgumentBounds,
  meter: ValueWork, onPair: (nodes: number) => void,
): SizedArguments {
  const measured = new Map<Value, { octets: number; fractions: number }>();
  let nodes = 0;
  for (const { value, type, payload } of opened) {
    if (typeLevels(type) > bounds.levels) throw new ExecutionLimit(`an argument exceeds ${bounds.levels} type levels`);
    const n = typeNodes(type) + payloadNodes(type, payload);
    if (n > bounds.pairNodes) throw new ExecutionLimit(`an argument exceeds ${bounds.pairNodes} expanded nodes`);
    if (n > bounds.nodes - nodes) throw new ExecutionLimit(`the arguments exceed ${bounds.nodes} expanded nodes`);
    nodes += n;
    onPair(n);
    sizer.add(1); // the pair head
    const prior = measured.get(value);
    if (prior === undefined) {
      const before = sizer.total;
      const spent = sizer.receipt.fractions;
      sizer.type(type);
      sizer.payload(type, payload);
      measured.set(value, { octets: sizer.total - before, fractions: sizer.receipt.fractions - spent });
    } else {
      sizer.add(prior.octets);
      // Charge the whole repeated field once more, without walking it again.
      if (prior.fractions > 0) Work.chargeFraction(sizer.receipt, prior.fractions, 1);
    }
  }
  return Object.freeze({
    total: sizer.total,
    nodes,
    fractions: sizer.receipt.fractions,
    write(bytes: Uint8Array, at: number): number {
      // Write through an ordinary view. A caller-supplied subarray or set could retain
      // the private payload passed to Out.raw.
      if (!isUint8Array(bytes)) throw new TypeError("the destination must be a Uint8Array");
      const length: number = Reflect.get(Uint8Array.prototype, "length", bytes);
      const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", bytes);
      const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", bytes);
      if (!Number.isSafeInteger(at) || at < 0 || at > length) throw new RangeError("invalid argument offset");
      const out = new Out(meter, new Uint8Array(buffer, offset + at, length - at));
      for (const { type, payload } of opened) {
        out.head(4, 2);
        out.type(type);
        out.payload(type, payload);
      }
      return at + out.at;
    },
  });
}

// ---- Basis and evaluation items (spec/alg2/14-basis.md and 15-replay.md §§1–2) -------------
//
// ./internal/produce.ts and ./internal/retain.ts assemble items from a success. Embedded pairs and result
// records are checked Values, so their bounds, sizes and bytes come from the private
// representation. Everything else is raw octets the producer already encoded.

/** The ceiling of the two node aggregates of one Basis: argument pairs, and request keys with strict responses. */
export const MAX_AGGREGATE_NODES = 262_144;

/**
 * One piece of an item in item order: raw octets, an embedded pair counted against aggregate 0
 * (arguments or context) or 1 (request keys and any strict responses), or a result record whose labels are
 * already nonempty and in strict Text order.
 */
export type Segment =
  | Uint8Array
  | { readonly pair: Value; readonly aggregate: 0 | 1 }
  | { readonly record: readonly RecordField[] };

/** The ceilings of one item, inclusive, none above the 4.9 defaults. */
export interface SegmentBounds {
  readonly octets: number;
  /** Type levels and expanded nodes of one embedded pair, each result record included. */
  readonly levels: number;
  readonly pairNodes: number;
  /** Expanded nodes across the pairs of each aggregate. */
  readonly aggregates: readonly [number, number];
}

/** A measured item, written later into storage of the exact size. */
export interface SizedSegments {
  readonly total: number;
  /** Fraction units a fresh reader spends across every pair and record of the item. */
  readonly fractions: number;
  /** Allocates the measured item and writes every segment. */
  readonly write: () => Uint8Array;
}

/**
 * Bounds and sizes one item in order before any output exists (docs/alg2/4-10-produce-basis.md).
 * For each pair its type levels, then its expanded nodes against the pair and aggregate ceilings,
 * before its payload is walked; for each record the levels and nodes of 4.2, the outer record
 * counting once in each. Every addition is checked against the octet ceiling, the first crossing
 * throwing ExecutionLimit. One fresh fraction budget covers every pair and record of the item, as
 * one fresh reader spends it, with the landed Number guard on the actual neighbours of each Set. A
 * Value at several places, in pairs and records alike, is walked once and then charged per
 * appearance: octets, nodes and fraction units. Bounds above the defaults throw TypeError.
 */
export function sizeSegments(
  segments: readonly Segment[], bounds: SegmentBounds, meter: ValueWork,
  charge: { readonly pair: (nodes: number, aggregate: 0 | 1) => void; readonly measured: (octets: number, units: number) => void },
  kind: "basis" | "evaluation" = "basis",
): SizedSegments {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const within = (n: unknown, max: number) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;
  if (typeof bounds !== "object" || bounds === null) throw new TypeError("the bounds are an object");
  const { octets, levels, pairNodes } = bounds;
  const { aggregates: caps } = bounds;
  const aggregates = [caps[0], caps[1]] as const;
  if (!within(octets, MAX_ITEM_OCTETS) || !within(levels, MAX_TYPE_LEVELS) || !within(pairNodes, MAX_NODES) ||
      !within(aggregates[0], MAX_AGGREGATE_NODES) || !within(aggregates[1], MAX_AGGREGATE_NODES)) {
    throw new TypeError("a ceiling can only be lowered");
  }
  // Open every piece first, so no caller-defined method sees a private payload later.
  type Opened =
    | { readonly kind: 0; readonly raw: Uint8Array }
    | { readonly kind: 1; readonly value: Value; readonly ty: Ty; readonly p: P; readonly aggregate: 0 | 1 }
    | { readonly kind: 2; readonly fields: readonly { readonly label: string; readonly value: Value; readonly ty: Ty; readonly p: P }[] };
  const opened: Opened[] = [];
  for (const segment of segments) {
    if (isUint8Array(segment)) {
      const length: number = Reflect.get(Uint8Array.prototype, "length", segment);
      const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", segment);
      const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", segment);
      opened.push({ kind: 0, raw: new Uint8Array(buffer, offset, length) });
    } else if ("pair" in segment) {
      const value = segment.pair;
      const { type, payload } = open(value);
      opened.push({ kind: 1, value, ty: type, p: payload as P, aggregate: segment.aggregate === 1 ? 1 : 0 });
    } else {
      const fields: { readonly label: string; readonly value: Value; readonly ty: Ty; readonly p: P }[] = [];
      for (const { label, value } of segment.record) {
        if (typeof label !== "string") throw new TypeError("expected a result label");
        const { type, payload } = open(value);
        if (!relationTy(type)) throw new Error("a result field must be a relation");
        fields.push({ label, value, ty: type, p: payload as P });
      }
      if (fields.length > MAX_RESULT_FIELDS) throw new ExecutionLimit(`a result exceeds ${MAX_RESULT_FIELDS} fields`);
      opened.push({ kind: 2, fields });
    }
  }
  const item = kind === "evaluation" ? "an evaluation" : "a Basis item";
  const aggregate = kind === "evaluation" ? "the evaluation key aggregate" : "a Basis aggregate";
  const sizer = new PortableSizer(0, octets, item, meter);
  const measured = new Map<Value, { octets: number; fractions: number }>();
  const used = [0, 0];
  /** The type and payload of one Value, walked at its first appearance only. */
  const body = (value: Value, ty: Ty, p: P): void => {
    const prior = measured.get(value);
    if (prior === undefined) {
      const before = sizer.total;
      const spent = sizer.receipt.fractions;
      sizer.type(ty);
      sizer.payload(ty, p);
      measured.set(value, { octets: sizer.total - before, fractions: sizer.receipt.fractions - spent });
    } else {
      sizer.add(prior.octets);
      // The whole repeated charge once more, without walking it again.
      if (prior.fractions > 0) Work.chargeFraction(sizer.receipt, prior.fractions, 1);
    }
  };
  try {
    for (const x of opened) {
      if (x.kind === 0) {
        sizer.add(x.raw.length);
        continue;
      }
      if (x.kind === 1) {
        if (typeLevels(x.ty) > levels) throw new ExecutionLimit(`an embedded pair exceeds ${levels} type levels`);
        const n = typeNodes(x.ty) + payloadNodes(x.ty, x.p);
        if (n > pairNodes) throw new ExecutionLimit(`an embedded pair exceeds ${pairNodes} expanded nodes`);
        if (n > aggregates[x.aggregate] - used[x.aggregate]!) throw new ExecutionLimit(`${aggregate} exceeds ${aggregates[x.aggregate]} expanded nodes`);
        used[x.aggregate]! += n;
        charge.pair(n, x.aggregate);
        sizer.add(1);
        body(x.value, x.ty, x.p);
        continue;
      }
      let deepest = 0;
      let nodes = 2;
      for (const f of x.fields) {
        deepest = Math.max(deepest, typeLevels(f.ty));
        nodes += typeNodes(f.ty) + payloadNodes(f.ty, f.p);
      }
      if (1 + deepest > levels) throw new ExecutionLimit(`a result record exceeds ${levels} type levels`);
      if (nodes > pairNodes) throw new ExecutionLimit(`a result record exceeds ${pairNodes} expanded nodes`);
      sizer.add(3); // the pair head, the record type's array head and code 14
      sizer.head(x.fields.length);
      for (const f of x.fields) {
        sizer.add(1);
        sizer.text(f.label);
        body(f.value, f.ty, f.p);
      }
      sizer.head(x.fields.length);
    }
  } finally {
    // Work spent before a crossing still counts.
    charge.measured(sizer.total, sizer.receipt.fractions);
  }
  const total = sizer.total;
  return Object.freeze({
    total,
    fractions: sizer.receipt.fractions,
    write(): Uint8Array {
      const out = new Out(meter, new Uint8Array(total));
      for (const x of opened) {
        if (x.kind === 0) {
          if (out.at + x.raw.length > total) throw new Error(`${item}'s size disagrees with its encoding`);
          out.raw(x.raw);
        } else if (x.kind === 1) {
          out.head(4, 2);
          out.type(x.ty);
          out.payload(x.ty, x.p);
        } else {
          ValueWork.nodes(meter, 1, 1);
          out.head(4, 2);
          out.head(4, 2);
          out.head(0, RECORD);
          out.head(4, x.fields.length);
          for (const f of x.fields) {
            out.head(4, 2);
            out.text(f.label);
            out.type(f.ty);
          }
          out.head(4, x.fields.length);
          for (const f of x.fields) out.payload(f.ty, f.p);
        }
      }
      if (out.at !== total) throw new Error(`${item}'s size disagrees with its encoding`);
      return out.bytes;
    },
  });
}

// ---- Support changes (spec/alg2/10-observations.md §4, 12-result-bytes.md §3, docs/alg2/4-3-support.md)
//
// ./internal/support.ts frames the report, its sides and the outcome tag and owns the sealed
// report. The helpers below handle the typed part of a "changes" outcome because they
// need the private checked representation: computing the six relations from four checked
// relations, reserving room for the sides, and reading them from received bytes. A
// SupportDelta holds the checked Q, V and W types and the six sets. Only a calculation supplies a writer.
// Decoding changes for inspection grants no way to reissue that claim under new side records.

const SUPPORT_CHANGES = "changes";
const VERDICT_NAMES: readonly string[] = Object.freeze(["question", "verdict"]);
const SUPPORT_NAMES: readonly string[] = Object.freeze(["question", "verdict", "witness"]);

interface DeltaState {
  readonly q: Ty;
  readonly v: Ty;
  readonly w: Ty;
  /** Set(Record{question Q, verdict V}) and Set(Record{question Q, verdict V, witness W}). */
  readonly verdictTy: Ty;
  readonly supportTy: Ty;
  /** addedVerdicts, removedVerdicts, addedSupport, removedSupport, unmatchedBefore, unmatchedAfter. */
  readonly sets: readonly Value[];
}

const sealedDelta = Symbol("support delta");
let constructDelta: (state: DeltaState) => SupportDelta;
let openDelta: (x: unknown) => DeltaState | null;

/** The checked Q, V and W and the six relations of one changes outcome. Immutable. */
export class SupportDelta {
  readonly #state: DeltaState;
  private constructor(token: typeof sealedDelta, state: DeltaState) {
    if (token !== sealedDelta) throw new TypeError("only a support calculation or a received report produces a SupportDelta");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructDelta = (state) => new SupportDelta(sealedDelta, state);
    openDelta = (x) => (typeof x === "object" && x !== null && #state in x ? (x as SupportDelta).#state : null);
  }
}

function deltaOf(x: unknown): DeltaState {
  const s = openDelta(x);
  if (s === null) throw new TypeError("expected a SupportDelta");
  return s;
}

/** Set i of the six, in wire order: a checked relation, immutable. Bad positions throw RangeError. */
export function supportDeltaSet(delta: SupportDelta, i: number): Value {
  const s = deltaOf(delta);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i > 5) throw new RangeError("a change set position is 0 to 5");
  return s.sets[i]!;
}

/** Fresh copies of the question, verdict and witness types. */
export function supportDeltaTypes(delta: SupportDelta): { readonly question: ValueType; readonly verdict: ValueType; readonly witness: ValueType } {
  const s = deltaOf(delta);
  return { question: showType(s.q), verdict: showType(s.v), witness: showType(s.w) };
}

/** Set(Record) with exactly these field names, in order: the field types, or null. */
function relationOf(m: ValueWork, ty: Ty, names: readonly string[]): readonly Ty[] | null {
  if (ty.k !== SET) return null;
  const of = (ty as { of: Ty }).of;
  if (of.k !== RECORD) return null;
  const r = of as Extract<Ty, { k: typeof RECORD }>;
  if (r.names.length !== names.length) return null;
  for (let i = 0; i < names.length; i += 1) if (compareText(m, r.names[i]!, names[i]!) !== 0) return null;
  return r.types;
}

function supportRelation(q: Ty, v: Ty, w?: Ty): Ty {
  const names = w === undefined ? VERDICT_NAMES : SUPPORT_NAMES;
  const types = Object.freeze(w === undefined ? [q, v] : [q, v, w]);
  return Object.freeze({ k: SET, of: Object.freeze({ k: RECORD, names, types }) });
}

/** The work of one calculation, beside the typed work on the meter. */
export interface SupportComputed {
  /** Allocate the measured report and fill its outcome. The caller fills the reserved prefix. */
  readonly write: (prefixOctets: number, maxOctets: number) => Uint8Array;
  readonly delta: SupportDelta;
  /** Supplied rows read, each once: both verdict relations and both support relations. */
  readonly rows: number;
  /** Comparisons of a (question, verdict) pair: splitting each side's support, then merging the verdicts. */
  readonly pairComparisons: number;
  /** Comparisons of two witnesses inside one continuing pair. */
  readonly witnessComparisons: number;
}

/**
 * The six relations of 10 §4 from the before and after verdict and support relations, or null
 * when the schemas fail: each verdict relation exactly Set(Record{question Q, verdict V}), each
 * support relation exactly Set(Record{question Q, verdict V, witness W}), Q and V equal within each
 * side and Q, V and W equal across sides, empty relations included. The schemas are compared once,
 * before any row. Then two ordered passes, each linear in the rows: each side's support is split
 * against its own verdicts into retained groups and unmatched triples, and the two verdict sets are
 * merged by the full pair, walking the two retained witness groups together only for a continuing
 * pair. Every row keeps its checked payload and the output sets come out in strict typed order.
 * A forged Value or meter throws TypeError.
 */
export function computeSupportDelta(beforeVerdicts: Value, beforeSupport: Value, afterVerdicts: Value, afterSupport: Value, meter: ValueWork): SupportComputed | null {
  if (!Work.isWork(ValueWork.budget(meter))) throw new TypeError("the meter must be a ValueWork");
  const m = meter;
  const bv = open(beforeVerdicts);
  const bs = open(beforeSupport);
  const av = open(afterVerdicts);
  const as = open(afterSupport);
  const bvT = relationOf(m, bv.type, VERDICT_NAMES);
  const bsT = relationOf(m, bs.type, SUPPORT_NAMES);
  const avT = relationOf(m, av.type, VERDICT_NAMES);
  const asT = relationOf(m, as.type, SUPPORT_NAMES);
  if (bvT === null || bsT === null || avT === null || asT === null) return null;
  const [q, v] = bvT as [Ty, Ty];
  const w = bsT[2]!;
  if (!typeEqual(m, q, bsT[0]!) || !typeEqual(m, v, bsT[1]!)) return null;
  if (!typeEqual(m, avT[0]!, asT[0]!) || !typeEqual(m, avT[1]!, asT[1]!)) return null;
  if (!typeEqual(m, q, avT[0]!) || !typeEqual(m, v, avT[1]!) || !typeEqual(m, w, asT[2]!)) return null;

  const A = bv.payload as readonly (readonly P[])[];
  const S = bs.payload as readonly (readonly P[])[];
  const B = av.payload as readonly (readonly P[])[];
  const T = as.payload as readonly (readonly P[])[];
  let pairs = 0;
  let witnesses = 0;
  const pair = (x: readonly P[], y: readonly P[]): number => {
    pairs++;
    ValueWork.comparison(m);
    return order(m, q, x[0]!, y[0]!) || order(m, v, x[1]!, y[1]!);
  };
  // Pass 1, per side: the retained triples grouped by their verdict's position, and the rest.
  const split = (verdicts: readonly (readonly P[])[], support: readonly (readonly P[])[]) => {
    const counts = new Array<number>(verdicts.length).fill(0);
    const retained: (readonly P[])[] = [];
    const unmatched: (readonly P[])[] = [];
    let i = 0;
    for (const t of support) {
      let c = 1;
      while (i < verdicts.length) {
        c = pair(verdicts[i]!, t);
        if (c < 0) i += 1;
        else break;
      }
      if (i < verdicts.length && c === 0) {
        retained.push(t);
        counts[i]! += 1;
      } else {
        unmatched.push(t);
      }
    }
    return { counts, retained, unmatched };
  };
  const before = split(A, S);
  const after = split(B, T);
  // Pass 2: the verdict merge, and for each continuing pair its two witness groups together.
  const addedVerdicts: (readonly P[])[] = [];
  const removedVerdicts: (readonly P[])[] = [];
  const addedSupport: (readonly P[])[] = [];
  const removedSupport: (readonly P[])[] = [];
  let i = 0;
  let j = 0;
  let s = 0;
  let t = 0;
  while (i < A.length || j < B.length) {
    const c = i === A.length ? 1 : j === B.length ? -1 : pair(A[i]!, B[j]!);
    if (c < 0) {
      removedVerdicts.push(A[i]!);
      s += before.counts[i]!;
      i += 1;
    } else if (c > 0) {
      addedVerdicts.push(B[j]!);
      t += after.counts[j]!;
      j += 1;
    } else {
      const sEnd = s + before.counts[i]!;
      const tEnd = t + after.counts[j]!;
      while (s < sEnd || t < tEnd) {
        let d: number;
        if (s === sEnd) d = 1;
        else if (t === tEnd) d = -1;
        else {
          witnesses++;
          ValueWork.comparison(m);
          d = order(m, w, before.retained[s]![2]!, after.retained[t]![2]!);
        }
        if (d < 0) removedSupport.push(before.retained[s++]!);
        else if (d > 0) addedSupport.push(after.retained[t++]!);
        else {
          s += 1;
          t += 1;
        }
      }
      i += 1;
      j += 1;
    }
  }
  const verdictTy = bv.type;
  const supportTy = bs.type;
  const set = (ty: Ty, rows: (readonly P[])[]) => construct(ty, Object.freeze(rows));
  const delta = constructDelta(Object.freeze({
    q, v, w, verdictTy, supportTy,
    sets: Object.freeze([
      set(verdictTy, addedVerdicts), set(verdictTy, removedVerdicts),
      set(supportTy, addedSupport), set(supportTy, removedSupport),
      set(supportTy, before.unmatched), set(supportTy, after.unmatched),
    ]),
  }));
  const write = (prefixOctets: number, maxOctets: number) => writeSupportChanges(prefixOctets, delta, maxOctets, m);
  return Object.freeze({ delta, write, rows: A.length + S.length + B.length + T.length, pairComparisons: pairs, witnessComparisons: witnesses });
}

/**
 * Reserve space for the measured prefix, then write the changes computed above.
 * The caller must fill exactly that prefix with the envelope and both sides.
 * No output storage is allocated until the whole item fits.
 */
function writeSupportChanges(prefixOctets: number, delta: SupportDelta, maxOctets: number, meter: ValueWork): Uint8Array {
  const d = deltaOf(delta);
  if (!Number.isSafeInteger(prefixOctets) || prefixOctets < 0) throw new TypeError("invalid report prefix size");
  if (!Number.isSafeInteger(maxOctets) || maxOctets < 0 || maxOctets > MAX_ITEM_OCTETS) throw new TypeError("invalid report size limit");
  const sizer = new PortableSizer(prefixOctets, maxOctets, "a support report", meter);
  sizer.add(1);
  sizer.text(SUPPORT_CHANGES);
  sizer.type(d.q);
  sizer.type(d.v);
  sizer.type(d.w);
  d.sets.forEach((x, i) => sizer.payload(i < 2 ? d.verdictTy : d.supportTy, open(x).payload));
  const out = new Out(meter, new Uint8Array(sizer.total));
  out.at = prefixOctets;
  out.head(4, 10);
  out.text(SUPPORT_CHANGES);
  out.type(d.q);
  out.type(d.v);
  out.type(d.w);
  d.sets.forEach((x, i) => out.payload(i < 2 ? d.verdictTy : d.supportTy, open(x).payload));
  if (out.at !== out.bytes.length) throw new Error("a support report's size disagrees with its encoding");
  return out.bytes;
}

/**
 * Reads one changes outcome item at offset `at` of `bytes`: ["changes", Q, V, W, six Set payloads].
 * Returns null on any violation (framing of the item at `at`, arity, tag, a type item, a payload
 * outside its type, a repeated or descending row at any depth). Each implied relation has its own
 * construction allowance: the Set and the named row record count one type node each and one payload
 * node per appearance, Q, V and W start at level three, and every shared subtree counts per
 * appearance. Q, V and W are read once, under one allowance bounding the support relation's type.
 * A crossing throws ExecutionLimit. The fraction budget is the meter's Work, shared across the six
 * sets and with any other use of that Work. Nothing is sorted or repaired. Callable on its own: it
 * frames the outcome item again and charges that scan.
 */
export function readSupportChanges(bytes: Uint8Array, at: number, meter: ValueWork): { readonly delta: SupportDelta; readonly end: number } | null {
  if (!Work.isWork(ValueWork.budget(meter))) throw new TypeError("the meter must be a ValueWork");
  if (!Number.isSafeInteger(at) || at < 0) throw new TypeError("invalid offset");
  const input = snapshot(meter, bytes);
  const end = itemEnd(input, at, ValueWork.budget(meter));
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  try {
    if (c.array() !== 10) throw new Invalid();
    const tag = c.text();
    if (tag === null) throw new Invalid();
    ValueWork.octets(meter, c.textOctets);
    if (tag !== SUPPORT_CHANGES) throw new Invalid();
    const types = new Build(meter);
    types.remaining = MAX_NODES - 2;
    let left = types.remaining;
    const nodes = () => {
      const n = left - types.remaining;
      left = types.remaining;
      return n;
    };
    const q = readType(types, c, 3);
    const nq = nodes();
    const v = readType(types, c, 3);
    const nv = nodes();
    const w = readType(types, c, 3);
    const nw = nodes();
    const verdictTy = supportRelation(q, v);
    const supportTy = supportRelation(q, v, w);
    const sets: Value[] = [];
    for (let i = 0; i < 6; i += 1) {
      const ty = i < 2 ? verdictTy : supportTy;
      const b = new Build(meter);
      b.remaining = MAX_NODES - 2 - nq - nv - (i < 2 ? 0 : nw);
      sets.push(construct(ty, readPayload(b, c, ty)));
    }
    if (c.at !== end) throw new Error("a framed changes outcome was not fully consumed");
    return Object.freeze({ delta: constructDelta(Object.freeze({ q, v, w, verdictTy, supportTy, sets: Object.freeze(sets) })), end });
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// Row expressions: spec/alg2/07-relations.md §1 and 11 §2 under docs/alg2/3-3-row-keys.md,
// extended by docs/alg2/3-4-target-options.md with Target variants, Options, option cases and
// local references.
//
// checkExpression checks one expression of the supported subset against an optional current record
// type and a sequence of parameter declarations, before any row exists. It compiles the caller's
// arrays into private frozen nodes and returns a reusable checked expression or invalid-program.
// runExpression binds checked Values by name, checks every binding, then evaluates. Nodes carry
// their static types, so evaluation compares, selects and constructs payloads directly. It
// never rebuilds, copies or walks a supplied value to bind it or to take a part of it.

/** Expression levels with the root at one, and expression occurrences per check, inclusive. */
export const MAX_EXPRESSION_LEVELS = 128;
export const MAX_EXPRESSION_OCCURRENCES = 65_536;
/** One allowance shared by the current record type, every parameter type and every type
 * supplied to `none`, each appearance counted, in one check. */
export const MAX_DECLARATION_NODES = 65_536;
/** Type-node visits of structural type equality in one call of checkExpression, inclusive. */
export const MAX_CHECK_VISITS = 1_048_576;

export type ParameterKind = "value" | "relation";
/** One parameter declaration: a nonempty Text name, its kind and its full type. */
export type ParameterDeclaration = readonly [name: string, kind: ParameterKind, type: ValueType];
/** One supplied argument, by name. */
export type Binding = readonly [name: string, value: Value];

export type CheckExpressionResult =
  | { readonly ok: true; readonly expression: CheckedExpression }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunExpressionResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/**
 * Counts for one phase of expression work. Type, comparison and Text work goes to `values`, a
 * ValueWork that a caller may share with other operations. Pass a fresh meter to each phase to
 * see that phase alone.
 */
export class ExpressionWork {
  readonly #values: ValueWork;
  #checked = 0;
  #executed = 0;
  #lookups = 0;
  #declarationNodes = 0;
  #inferredNodes = 0;
  #constructedNodes = 0;
  #pairs = 0;
  #attachments = 0;
  #expansions = 0;
  #summaries = 0;
  #vertexVisits = 0;
  #edgeVisits = 0;
  #productUnits = 0;
  #arithmeticUnits = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork)) throw new TypeError("an ExpressionWork needs a ValueWork");
    this.#values = values;
  }

  /** Type checks, comparisons, octets and widths, as defined by ValueWork. */
  get values() { return this.#values; }
  /** Expression occurrences checked, each shared input per appearance. */
  get checked() { return this.#checked; }
  /** Expression occurrences evaluated. An unchosen arm and a skipped operand add nothing. */
  get executed() { return this.#executed; }
  /** Name comparisons for declarations, record fields, bindings and reducers, and in scanning
   * the active option binders for a binder or a local reference. */
  get lookups() { return this.#lookups; }
  /** Expanded type nodes of the current record type or the declared row type of values, every
   * parameter type and each type supplied to `none`, per appearance: the nodes of the shared
   * allowance. */
  get declarationNodes() { return this.#declarationNodes; }
  /** Expanded type nodes summed over record, tuple, `inject`, `none`, `some`, `extract`, `div`,
   * `list`, `set` and Bytes `octets` occurrences, including the Option, List or Set wrapper where present. */
  get inferredNodes() { return this.#inferredNodes; }
  /** Expanded type and payload nodes of each constructed result, summed: records, tuples,
   * injected Targets, Some and None, Lists with every item and Sets with each distinct element.
   * This includes Options returned by division and Lists selected from Bytes. */
  get constructedNodes() { return this.#constructedNodes; }
  /** Pairs a join has formed, each counted as it is built, including in a run that then stops.
   * A join that stops at its size bound forms none. */
  get pairs() { return this.#pairs; }
  /** Rows an attach has formed, each counted as it is built, including in a run that then stops.
   * An attach that refuses ambiguous or stops at its size bound forms none. */
  get attachments() { return this.#attachments; }
  /** Rows an expand has formed, each counted as it is built. An expand that stops, at its size
   * bound or anywhere else, forms none, since it sizes the whole result before forming a row. */
  get expansions() { return this.#expansions; }
  /** Summary rows placed in final order, one per request. Sizing, evaluation and ordering
   * must all finish before any row is counted. */
  get summaries() { return this.#summaries; }
  /** Vertices a walk has visited, one per reached vertex as it leaves the queue
   * (docs/alg2/3-61-reach.md, "Work and limits"). Indexing, sizing and link assembly add nothing.
   * A walk that stops at output sizing has already counted every visit. */
  get vertexVisits() { return this.#vertexVisits; }
  /** Supplied edges a walk has visited, one per edge from a reached source, even when its
   * destination was already reached. */
  get edgeVisits() { return this.#edgeVisits; }
  /** Multiplication units reserved by products that went ahead, summed over every call that used
   * this meter. A product that does not fit adds nothing (docs/alg2/3-12-product.md). */
  get productUnits() { return this.#productUnits; }
  /** Arithmetic units reserved by every `add`, `sub`, `mul` and `div` that went ahead, summed over
   * every call that used this meter: productUnits plus the other three tags. An operation that does
   * not fit adds nothing (docs/alg2/3-13-sensors.md, "Local allowance"). */
  get arithmeticUnits() { return this.#arithmeticUnits; }

  toJSON() {
    return {
      checked: this.#checked,
      executed: this.#executed,
      lookups: this.#lookups,
      declarationNodes: this.#declarationNodes,
      inferredNodes: this.#inferredNodes,
      constructedNodes: this.#constructedNodes,
      pairs: this.#pairs,
      attachments: this.#attachments,
      expansions: this.#expansions,
      summaries: this.#summaries,
      vertexVisits: this.#vertexVisits,
      edgeVisits: this.#edgeVisits,
      productUnits: this.#productUnits,
      arithmeticUnits: this.#arithmeticUnits,
      values: this.#values.toJSON(),
    };
  }

  static valueMeter(m: ExpressionWork): ValueWork { return m.#values; }
  static checkedCount(m: ExpressionWork): number { return m.#checked; }
  static executedCount(m: ExpressionWork): number { return m.#executed; }
  static checked(m: ExpressionWork): void { m.#checked++; }
  static executed(m: ExpressionWork): void { m.#executed++; }
  static lookup(m: ExpressionWork): void { m.#lookups++; }
  static declarationNodes(m: ExpressionWork, n: number): void { m.#declarationNodes += n; }
  static inferred(m: ExpressionWork, n: number): void { m.#inferredNodes += n; }
  static constructed(m: ExpressionWork, n: number): void { m.#constructedNodes += n; }
  static pair(m: ExpressionWork): void { m.#pairs++; }
  static attachment(m: ExpressionWork): void { m.#attachments++; }
  static expansion(m: ExpressionWork): void { m.#expansions++; }
  static summary(m: ExpressionWork): void { m.#summaries++; }
  static vertexVisit(m: ExpressionWork): void { m.#vertexVisits++; }
  static edgeVisit(m: ExpressionWork): void { m.#edgeVisits++; }
  static productUnits(m: ExpressionWork, n: number): void { m.#productUnits += n; }
  static arithmeticUnits(m: ExpressionWork, n: number): void { m.#arithmeticUnits += n; }
}

const BOOL: Ty = SCALARS[0]!;
const NUMBER: Ty = SCALARS[1]!;
const TEXT: Ty = SCALARS[2]!;
const TIME: Ty = SCALARS[4]!;
const BYTES: Ty = SCALARS[3]!;
const REF: Ty = SCALARS[6]!;
const OCCURRENCE: Ty = SCALARS[9]!;
/** List(Number), the type of the octets component of Bytes: two expanded type nodes. */
const OCTETS_TY: Ty = Object.freeze({ k: LIST, of: NUMBER });
/** The 256 exact Numbers n/1 of an octet, both widths one, zero included. Immutable and shared by
 * every selected List (docs/alg2/3-58-bytes.md, item 2). */
const OCTET_NUMBERS: readonly Num[] = Object.freeze(Array.from({ length: 256 }, (_, i) => Object.freeze({ n: BigInt(i), d: 1n, wn: 1, wd: 1 })));
/**
 * Octets of conversion (docs/alg2/3-58-bytes.md, "Work and local limits"), inclusive: one
 * allowance per program execution or Basis calculation, shared by every reached octets selection
 * across rows, instructions, arguments, children and corrections. Outside programs, one per
 * standalone expression, operation, values run, summary or rule budget (all pairs of that budget
 * included), and one per inspection preparation. A TypeScript resource limit only.
 */
const MAX_CONVERSION_OCTETS = 1_048_576;

// Node operations.
const X_LITERAL = 0;
const X_ROW = 1;
const X_PARAM = 2;
const X_RECORD = 3; // record and tuple constructors differ only in their type
const X_FIELD = 4;
const X_COMPARE = 5;
const X_MEMBER = 6;
const X_NOT = 7;
const X_AND = 8;
const X_OR = 9;
const X_IF = 10;
const X_INJECT = 11;
const X_IS = 12;
const X_EXTRACT = 13;
const X_NONE = 14;
const X_SOME = 15;
const X_CASE = 16;
const X_LOCAL = 17;
const X_MUL = 18;
const X_ADD = 19;
const X_SUB = 20;
const X_DIV = 21;
/** Time minus Time: `sub` with two Time operands. */
const X_ELAPSED = 22;
/** A matching, pointer, exists or correlate form of a correction rule: the Bool of its site, computed
 * before the test runs (docs/alg2/3-30-matching.md, 3-35-source-pointers.md, 3-37-earlier-rows.md and
 * 3-38-correlate.md). */
const X_RULE_SITE = 23;
/** List and Set constructors (11 §2, docs/alg2/3-52-collection-items.md): items in written order. */
const X_LIST = 24;
const X_SET = 25;
/** Has prefix (07 §1, docs/alg2/3-56-reference-prefixes.md): two Text operands, a Bool result. */
const X_PREFIX = 26;
/** Occurrence construction (01 §3, docs/alg2/3-57-occurrences.md, item 1): a Ref and a Number, an
 * Option(Occurrence) result. */
const X_OCCURRENCE = 27;
/** A component of an Occurrence (docs/alg2/3-57-occurrences.md, item 2): at 0 its Ref, at 1 its
 * position as an exact Number. */
const X_ADDRESS = 28;
/** The media component of Bytes (docs/alg2/3-58-bytes.md, item 1): the checked Text itself. */
const X_MEDIA = 29;
/** The octets component of Bytes (docs/alg2/3-58-bytes.md, items 1 and 2): one exact Number per
 * contents octet in order, as a List(Number). */
const X_OCTETS = 30;
/** Site kinds of a correction rule, in the flat site order of a plan. */
const MATCHING_SITE = 0;
const POINTER_SITE = 1;
const EXISTS_SITE = 2;
const CORRELATE_SITE = 3;

/** One checked site of a correction rule. A matching or pointer site has only its predicate. An
 * exists site also has the declaration position of its relation G, its key E on the pair and its
 * key F on a row of G, both of one type (docs/alg2/3-37-earlier-rows.md). A correlate site has the
 * same three, with E on the record {p, pair} and the predicate on {g, p, pair}
 * (docs/alg2/3-38-correlate.md). */
interface Site {
  readonly kind: number;
  readonly predicate: Node;
  readonly relation: number;
  readonly left: Node | null;
  readonly right: Node | null;
}

/** One checked occurrence. Every field is fixed while checking. */
interface Node {
  readonly op: number;
  /** The inferred result type. */
  readonly ty: Ty;
  /** Operands in evaluation order. */
  readonly kids: readonly Node[];
  /** Parameter position, payload position of a field, comparison operator index, variant code,
   * or the depth of the active binder a local reference names. */
  readonly at: number;
  /** The literal payload. */
  readonly p: P;
  /** A constructor's expanded type nodes, the Option wrapper included. */
  readonly size: number;
}

const COMPARISONS = ["eq", "ne", "lt", "le", "gt", "ge"] as const;
/** The two components of Bytes (01 §1, docs/alg2/3-58-bytes.md, item 1). */
const BYTES_COMPONENTS: readonly string[] = Object.freeze(["media", "octets"]);
/** The two components of Occurrence (01 §1, docs/alg2/3-57-occurrences.md, item 2), in payload
 * order: the selector's position is the component position. */
const OCCURRENCE_COMPONENTS: readonly string[] = Object.freeze(["ref", "position"]);
/** The three Text components of External (01 §1, docs/alg2/3-56-reference-prefixes.md, item 1), in
 * payload order: the selector's position is the payload position. */
const EXTERNAL_COMPONENTS: readonly string[] = Object.freeze(["scheme", "locator", "version"]);

// TypeScript enforces private constructors only at compile time. Only the checker holds this token.
const checkedExpression = Symbol("checked expression");
let makeExpression: (root: Node, row: Ty | undefined, decls: Declarations) => CheckedExpression;
let openExpression: (value: unknown) => { root: Node; row: Ty | undefined; decls: Declarations };

/** Parameter declarations in ascending unsigned UTF-8 name order. */
interface Declarations {
  readonly names: readonly string[];
  readonly kinds: readonly ParameterKind[];
  readonly types: readonly Ty[];
}

/** One checked expression with its current record type and declarations. Immutable. */
export class CheckedExpression {
  readonly #root: Node;
  readonly #row: Ty | undefined;
  readonly #decls: Declarations;
  private constructor(token: typeof checkedExpression, root: Node, row: Ty | undefined, decls: Declarations) {
    if (token !== checkedExpression) throw new TypeError("use checkExpression to construct a CheckedExpression");
    this.#root = root;
    this.#row = row;
    this.#decls = decls;
    Object.freeze(this);
  }
  static {
    makeExpression = (root, row, decls) => new CheckedExpression(checkedExpression, root, row, decls);
    openExpression = (value) => {
      if (typeof value !== "object" || value === null || !(#root in value)) {
        throw new TypeError("expected a CheckedExpression from checkExpression");
      }
      const e = value as CheckedExpression;
      return { root: e.#root, row: e.#row, decls: e.#decls };
    };
  }
}

/** A fresh copy of the inferred result type. */
export function expressionType(expression: CheckedExpression): ValueType {
  return showType(openExpression(expression).root.ty);
}

function isRowType(ty: Ty): boolean {
  return ty.k === RECORD || ty.k === TUPLE;
}

/**
 * Checks a row expression, including Target and Option forms, exact arithmetic and the List and Set
 * constructors (slices 3.3, 3.4, 3.12, 3.13 and 3.52), the External components and has prefix
 * (3.56), Occurrence construction and components (3.57) and the Bytes components (3.58). checkSummary uses this compiler for each
 * reducer operand. A constructor checks its arity, then T as `none` reads its type, then the items
 * array, its length against the remaining occurrences before any entry is read, then each item left
 * to right against T by full type equality, then the inferred List(T) or Set(T) against the 3.1
 * limits, even with no items.
 * The current record type and the
 * declarations are checked first, in order, under one shared allowance of expanded type nodes
 * that each type supplied to `none` also draws on. Then the tree is checked depth first, left
 * to right, each node after its operands. A case requires an Option operand before its arms are
 * checked, and checks its binder after its None arm and before its Some arm. The first fault
 * decides: invalid-program or ExecutionLimit at a local limit. No scalar component is deferred
 * (docs/alg2/3-58-bytes.md). Every arm and every declaration is checked. Each call has its own allowance of MAX_CHECK_VISITS structural
 * type visits, whatever the meter has already counted. Host errors propagate. A non-Value object
 * whose prototype chain includes Value.prototype is a forged handle (TypeError).
 */
export function checkExpression(
  syntax: unknown,
  row: ValueType | undefined,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckExpressionResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    let rowTy: Ty | undefined;
    if (row !== undefined) {
      rowTy = checkType(b, row, 1);
      if (!isRowType(rowTy)) throw new Invalid();
    }
    const decls = declarations(b, meter, parameters);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    const c = new Compile(b, meter, rowTy, decls);
    const root = compile(c, syntax, 1);
    return { ok: true, expression: makeExpression(root, rowTy, decls) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** Read each declaration once, check it, then sort by name and refuse a repeated name. */
function declarations(b: Build, xm: ExpressionWork, input: unknown, program = false): Declarations {
  // Each declaration's type takes at least one node of the shared allowance.
  const { items, count } = sequence(b, input);
  const read: { name: string; kind: ParameterKind; type: Ty }[] = [];
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = items[i];
    if (!Array.isArray(entry)) throw new Invalid();
    b.enter(entry);
    if (entry.length !== 3) throw new Invalid();
    const name = b.text(entry[0]);
    if (name === "") throw new Invalid();
    const kind: unknown = entry[1];
    if (kind !== "value" && kind !== "relation") throw new Invalid();
    let type: Ty;
    if (program) {
      // A shared input still occupies its full expanded size in this operation's allowance.
      type = openProgramType(entry[2]);
      const size = typeNodes(type);
      b.requireNodes(size);
      b.remaining -= size;
    } else {
      type = checkType(b, entry[2], 1);
    }
    if (kind === "relation" && !(type.k === SET && isRowType((type as { of: Ty }).of))) throw new Invalid();
    b.leave(entry);
    read.push({ name, kind, type });
  }
  read.sort((x, y) => {
    ExpressionWork.lookup(xm);
    return compareText(b.m, x.name, y.name);
  });
  for (let i = 1; i < read.length; i += 1) {
    ExpressionWork.lookup(xm);
    if (compareText(b.m, read[i - 1]!.name, read[i]!.name) === 0) throw new Invalid();
  }
  return Object.freeze({
    names: Object.freeze(read.map((d) => d.name)),
    kinds: Object.freeze(read.map((d) => d.kind)),
    types: Object.freeze(read.map((d) => d.type)),
  });
}

/** State of one check: the remaining occurrences and visits, the arrays on the current path and
 * the names bound by the enclosing Some arms, outermost first. */
class Compile {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  readonly visits: Visits = { left: MAX_CHECK_VISITS };
  binders: string[] = [];
  binderTypes: Ty[] = [];
  /** In a correction rule (docs/alg2/3-30-matching.md), the current test's matching, pointer, exists
   * and correlate sites in tree order. Undefined outside a rule. */
  sites: Site[] | undefined = undefined;
  /** Site kinds across all tests in order, indexed by the plan's offsets. */
  readonly kinds: number[] = [];
  /** Inside an argument of a correction form, where no correction form can occur. */
  inPredicate = false;
  /** The option binders active outside the current predicate: not readable there, and reserved. */
  reserved: readonly string[] = [];
  /** Matching and pointer predicates and the correlate key E see {p Pointer, pair}
   * with the rule's resolved pair type (docs/alg2/3-32-endpoints.md). */
  env: Ty | undefined = undefined;
  /** In a correction rule, the resolved pair type: the current row of an exists site's key E. */
  pair: Ty | undefined = undefined;
  /** In a program instruction (docs/alg2/3-39-policy.md), the resolvers of embedded literal pairs
   * and type items and the program's whole local namespace. Undefined elsewhere. */
  context: ProgramState | undefined = undefined;
  /** In a program rule (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the Set type of
   * each resolved exists or correlate operand in appearance order. Undefined elsewhere. */
  operands: readonly Ty[] | undefined = undefined;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  readonly decls: Declarations;
  /** The current record type. A match checks its right key after its left key under the same
   * allowances, with the right row type in place of the left. */
  row: Ty | undefined;
  constructor(b: Build, xm: ExpressionWork, row: Ty | undefined, decls: Declarations) {
    this.b = b;
    this.xm = xm;
    this.row = row;
    this.decls = decls;
  }

  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) {
      throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
    }
  }
}

function node(op: number, ty: Ty, kids: readonly Node[], at = 0, p: P = NONE, size = 0): Node {
  return Object.freeze({ op, ty, kids: Object.freeze(kids), at, p, size });
}

/** A constructor's type, with its expanded size and levels checked against the 3.1 limits. */
function constructed(c: Compile, ty: Ty, kids: readonly Node[], op = X_RECORD, at = 0): Node {
  const size = typeNodes(ty);
  ExpressionWork.inferred(c.xm, size);
  if (size > MAX_NODES) throw new ExecutionLimit(`an inferred type exceeds ${MAX_NODES} expanded nodes`);
  if (typeLevels(ty) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`an inferred type exceeds ${MAX_TYPE_LEVELS} levels`);
  return node(op, ty, kids, at, NONE, size);
}

function optionOf(of: Ty): Ty {
  return Object.freeze({ k: OPTION, of });
}

/** A variant code 0 through 9, spelled as a tuple position is. */
function variantCode(tag: unknown): number {
  if (!isPosition(tag) || tag >= TARGET) throw new Invalid();
  return tag;
}

/** A nonempty Text binder or local name. */
function localName(c: Compile, name: unknown): string {
  if (typeof name !== "string" || name === "") throw new Invalid();
  return c.b.text(name);
}

/** The depth of the active binder with this name, or -1. One name comparison per binder scanned,
 * innermost first. At most MAX_EXPRESSION_LEVELS - 1 binders are active. */
function findBinder(c: Compile, name: string): number {
  for (let i = c.binders.length - 1; i >= 0; i -= 1) {
    ExpressionWork.lookup(c.xm);
    if (compareText(c.b.m, name, c.binders[i]!) === 0) return i;
  }
  return -1;
}

/** Whether an option binder outside the current rule predicate has this name. One name
 * comparison per reserved binder scanned. Outside a predicate there are none. */
function isReserved(c: Compile, name: string): boolean {
  for (let i = c.reserved.length - 1; i >= 0; i -= 1) {
    ExpressionWork.lookup(c.xm);
    if (compareText(c.b.m, name, c.reserved[i]!) === 0) return true;
  }
  return false;
}

/** The four endpoint fields of 11 §4 in Text order, with weights 1, 2, 4 and 8. */
const ENDPOINTS: readonly string[] = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"]);

// A type a rule's resolution pass already read and checked, with its declaration nodes charged
// (docs/alg2/3-32-endpoints.md). Only that pass makes one, so ordinary syntax never holds one.
class CheckedTypeInput {
  readonly #ty: Ty;
  constructor(ty: Ty) {
    this.#ty = ty;
    Object.freeze(this);
  }
  /** The checked type, or undefined for anything else. A brand check calls no host code. */
  static of(x: unknown): Ty | undefined {
    return typeof x === "object" && x !== null && #ty in x ? x.#ty : undefined;
  }
}

function compile(c: Compile, syntax: unknown, level: number): Node {
  if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
  if (!Array.isArray(syntax)) throw new Invalid();
  if (c.path.has(syntax)) throw new Invalid(); // a cycle
  c.requireOccurrences(1);
  c.remaining--;
  ExpressionWork.checked(c.xm);
  c.path.add(syntax);
  const length: number = syntax.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  const tag: unknown = syntax[0];
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  let result: Node;
  switch (tag) {
    case "literal": {
      arity(2);
      let literal: unknown = syntax[1];
      // A program supplies the embedded [type, payload] item, decoded only when reached.
      if (c.context !== undefined && Array.isArray(literal)) literal = c.context.literal(literal);
      if (typeof literal !== "object" || literal === null) throw new Invalid();
      if (!isChecked(literal)) {
        if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
        throw new Invalid();
      }
      const { type, payload } = open(literal);
      result = node(X_LITERAL, type, [], 0, payload);
      break;
    }
    case "row": {
      arity(1);
      if (c.row === undefined) throw new Invalid();
      result = node(X_ROW, c.row, []);
      break;
    }
    case "param": {
      arity(2);
      const name: unknown = syntax[1];
      if (typeof name !== "string") throw new Invalid();
      const at = findName(c.b.m, c.decls.names, name, c.xm);
      if (at < 0 || c.decls.kinds[at] !== "value") throw new Invalid();
      result = node(X_PARAM, c.decls.types[at]!, [], at);
      break;
    }
    case "record": {
      arity(2);
      const fields: unknown = syntax[1];
      if (!Array.isArray(fields)) throw new Invalid();
      const count: number = fields.length;
      c.requireOccurrences(count);
      const names: string[] = [];
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) {
        const pair: unknown = fields[i];
        if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
        const name = c.b.text(pair[0]);
        if (i > 0) {
          ExpressionWork.lookup(c.xm);
          if (compareText(c.b.m, names[i - 1]!, name) >= 0) throw new Invalid();
        }
        names.push(name);
        kids.push(compile(c, pair[1], level + 1));
      }
      const ty: Ty = count === 0
        ? emptyRecord()
        : Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(kids.map((k) => k.ty)) });
      result = constructed(c, ty, kids);
      break;
    }
    case "tuple": {
      arity(2);
      const items: unknown = syntax[1];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      if (count === 0) throw new Invalid();
      c.requireOccurrences(count);
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) kids.push(compile(c, items[i], level + 1));
      result = constructed(c, Object.freeze({ k: TUPLE, types: Object.freeze(kids.map((k) => k.ty)) }), kids);
      break;
    }
    case "field": {
      arity(3);
      const of = compile(c, syntax[1], level + 1);
      const selector: unknown = syntax[2];
      // In a rule an endpoint selection on the pair was resolved before typing (11 §4).
      const ty = of.ty;
      let at: number;
      let fieldTy: Ty;
      let op = X_FIELD;
      if (ty.k === RECORD && typeof selector === "string") {
        const r = ty as Extract<Ty, { k: typeof RECORD }>;
        at = findName(c.b.m, r.names, selector, c.xm);
        if (at < 0) throw new Invalid();
        fieldTy = r.types[at]!;
      } else if (ty.k === TUPLE && isPosition(selector)) {
        const types = (ty as { types: readonly Ty[] }).types;
        if (selector >= types.length) throw new Invalid();
        at = selector;
        fieldTy = types[at]!;
      } else if (KINDS[ty.k] === "external" && typeof selector === "string" && EXTERNAL_COMPONENTS.includes(selector)) {
        // docs/alg2/3-56-reference-prefixes.md, item 1: the exact selector on an External operand
        // gives that Text component. A Target, an Option or any other type is not External.
        at = EXTERNAL_COMPONENTS.indexOf(selector);
        fieldTy = TEXT;
      } else if (ty.k === OCCURRENCE.k && typeof selector === "string" && OCCURRENCE_COMPONENTS.includes(selector)) {
        // docs/alg2/3-57-occurrences.md, item 2: ref gives the Ref and position the exact Number. A
        // Target or an Option is not an Occurrence, and the host spelling address is no selector.
        at = OCCURRENCE_COMPONENTS.indexOf(selector);
        fieldTy = at === 0 ? REF : NUMBER;
        op = X_ADDRESS;
      } else if (ty.k === BYTES.k && typeof selector === "string" && BYTES_COMPONENTS.includes(selector)) {
        // docs/alg2/3-58-bytes.md, item 1: a scalar tag check, no structural visit. media gives the
        // checked Text with no inferred node. octets gives List(Number): its two inferred type nodes
        // are counted here. A Target or an Option is not Bytes, and contents is no selector.
        result = selector === "media" ? node(X_MEDIA, TEXT, [of]) : constructed(c, OCTETS_TY, [of], X_OCTETS);
        break;
      } else {
        throw new Invalid();
      }
      result = node(op, fieldTy, [of], at);
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      result = node(X_COMPARE, BOOL, [left, right], COMPARISONS.indexOf(tag));
      break;
    }
    case "prefix": {
      // docs/alg2/3-56-reference-prefixes.md, item 2: arity, then E and F as for a comparison, then
      // both must be Text. A local stop inside either operand precedes this type check.
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== TEXT.k || right.ty.k !== TEXT.k) throw new Invalid();
      result = node(X_PREFIX, BOOL, [left, right]);
      break;
    }
    case "occurrence": {
      // docs/alg2/3-57-occurrences.md, item 1: arity, then E and F, then a Ref and a Number. A local
      // stop inside either operand precedes these tag checks, which visit no type structure. The
      // inferred Option(Occurrence) takes two nodes.
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== REF.k || right.ty.k !== NUMBER.k) throw new Invalid();
      result = constructed(c, optionOf(OCCURRENCE), [left, right], X_OCCURRENCE);
      break;
    }
    case "member": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (right.ty.k !== SET || !typeEqual(c.b.m, left.ty, (right.ty as { of: Ty }).of, c.visits)) throw new Invalid();
      result = node(X_MEMBER, BOOL, [left, right]);
      break;
    }
    case "not": {
      arity(2);
      const operand = compile(c, syntax[1], level + 1);
      if (operand.ty.k !== BOOL.k) throw new Invalid();
      result = node(X_NOT, BOOL, [operand]);
      break;
    }
    case "and":
    case "or": {
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (left.ty.k !== BOOL.k || right.ty.k !== BOOL.k) throw new Invalid();
      result = node(tag === "and" ? X_AND : X_OR, BOOL, [left, right]);
      break;
    }
    case "if": {
      arity(4);
      const condition = compile(c, syntax[1], level + 1);
      const then = compile(c, syntax[2], level + 1);
      const otherwise = compile(c, syntax[3], level + 1);
      if (condition.ty.k !== BOOL.k || !typeEqual(c.b.m, then.ty, otherwise.ty, c.visits)) throw new Invalid();
      result = node(X_IF, then.ty, [condition, then, otherwise]);
      break;
    }
    case "inject": {
      arity(3);
      const v = variantCode(syntax[1]);
      const payload = compile(c, syntax[2], level + 1);
      if (payload.ty.k !== v) throw new Invalid();
      result = constructed(c, SCALARS[TARGET]!, [payload], X_INJECT, v);
      break;
    }
    case "is":
    case "extract": {
      arity(3);
      const v = variantCode(syntax[1]);
      const of = compile(c, syntax[2], level + 1);
      if (of.ty.k !== TARGET) throw new Invalid();
      result = tag === "is" ? node(X_IS, BOOL, [of], v) : constructed(c, optionOf(SCALARS[v]!), [of], X_EXTRACT, v);
      break;
    }
    case "none": {
      arity(2);
      result = constructed(c, optionOf(suppliedType(c, syntax[1])), [], X_NONE);
      break;
    }
    case "some": {
      arity(2);
      const of = compile(c, syntax[1], level + 1);
      result = constructed(c, optionOf(of.ty), [of], X_SOME);
      break;
    }
    case "list":
    case "set": {
      // docs/alg2/3-52-collection-items.md, items 1 and 2: arity, then T as `none` reads its type,
      // then the items array. Room for its length comes before any entry is read. Each entry is
      // checked against T by full type equality as soon as it is checked, so the first fault wins.
      arity(3);
      const of = suppliedType(c, syntax[1]);
      const items: unknown = syntax[2];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      c.requireOccurrences(count);
      const kids: Node[] = [];
      for (let i = 0; i < count; i += 1) {
        const item = compile(c, items[i], level + 1);
        if (!typeEqual(c.b.m, item.ty, of, c.visits)) throw new Invalid();
        kids.push(item);
      }
      // The inferred collection type, its wrapper included, even with no items.
      const list = tag === "list";
      result = constructed(c, Object.freeze({ k: list ? LIST : SET, of }), kids, list ? X_LIST : X_SET);
      break;
    }
    case "case": {
      arity(5);
      const option = compile(c, syntax[1], level + 1);
      if (option.ty.k !== OPTION) throw new Invalid();
      const absent = compile(c, syntax[2], level + 1);
      const name = localName(c, syntax[3]);
      // A binder never shadows a parameter, used or not and of either kind, an active binder or,
      // inside a rule predicate, a binder outside it.
      if (findName(c.b.m, c.decls.names, name, c.xm) >= 0 || findBinder(c, name) >= 0 || isReserved(c, name)) {
        throw new Invalid();
      }
      // In a program a binder also avoids every parameter, slot, import and instruction name,
      // later ones included (11 §2).
      if (c.context !== undefined && findName(c.b.m, c.context.names, name, c.xm) >= 0) throw new Invalid();
      c.binders.push(name);
      c.binderTypes.push((option.ty as { of: Ty }).of);
      const present = compile(c, syntax[4], level + 1);
      c.binders.pop();
      c.binderTypes.pop();
      if (!typeEqual(c.b.m, absent.ty, present.ty, c.visits)) throw new Invalid();
      result = node(X_CASE, absent.ty, [option, absent, present]);
      break;
    }
    case "local": {
      arity(2);
      const at = findBinder(c, localName(c, syntax[1]));
      if (at < 0) throw new Invalid();
      result = node(X_LOCAL, c.binderTypes[at]!, [], at);
      break;
    }
    case "mul":
    case "add":
    case "sub":
    case "div": {
      // Only subtraction accepts two Times. Division wraps the result in Option(Number).
      arity(3);
      const left = compile(c, syntax[1], level + 1);
      const right = compile(c, syntax[2], level + 1);
      if (tag === "sub" && left.ty.k === TIME.k && right.ty.k === TIME.k) {
        result = node(X_ELAPSED, NUMBER, [left, right]);
        break;
      }
      if (left.ty.k !== NUMBER.k || right.ty.k !== NUMBER.k) throw new Invalid();
      // The Option result is a constructed value, counted as `some` and `extract` count theirs.
      if (tag === "div") {
        result = constructed(c, optionOf(NUMBER), [left, right], X_DIV);
      } else {
        const op = tag === "add" ? X_ADD : tag === "sub" ? X_SUB : X_MUL;
        result = node(op, NUMBER, [left, right]);
      }
      break;
    }
    case "matching":
    case "pointer": {
      // Only in a test of a rule, never inside a predicate (11 §4, docs/alg2/3-30-matching.md and
      // docs/alg2/3-35-source-pointers.md). Both see the same record {p Pointer, pair}.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(2);
      // The predicate sees the record {p, pair} and the value parameters. The outer binders stay
      // reserved but unreadable, so a local inside starts a fresh stack.
      const outer = { row: c.row, binders: c.binders, types: c.binderTypes };
      c.inPredicate = true;
      c.reserved = outer.binders;
      c.row = c.env;
      c.binders = [];
      c.binderTypes = [];
      const predicate = compile(c, syntax[1], level + 1);
      c.inPredicate = false;
      c.reserved = [];
      c.row = outer.row;
      c.binders = outer.binders;
      c.binderTypes = outer.types;
      if (predicate.ty.k !== BOOL.k) throw new Invalid();
      const kind = tag === "pointer" ? POINTER_SITE : MATCHING_SITE;
      result = node(X_RULE_SITE, BOOL, [], c.sites.length);
      c.sites.push(Object.freeze({ kind, predicate, relation: -1, left: null, right: null }));
      c.kinds.push(kind);
      break;
    }
    case "exists":
    case "correlate": {
      // Only in a test of a rule, never inside an argument of a correction form (11 §4,
      // docs/alg2/3-37-earlier-rows.md and docs/alg2/3-38-correlate.md). A is [name] for a declared
      // relation; a value parameter of the same type never supplies it. For exists E sees the pair,
      // for correlate the record {p, pair}. F sees one row of G. The predicate sees {g, pair} for
      // exists and {g, p, pair} for correlate. Each starts with the value parameters and a fresh
      // stack of locals. The outer binders stay reserved but unreadable inside all three.
      if (c.sites === undefined || c.inPredicate) throw new Invalid();
      arity(5);
      const correlate = tag === "correlate";
      let relation: number;
      let gRow: Ty;
      if (c.operands !== undefined) {
        // A program rule (docs/alg2/3-48-program-grants.md): the resolution pass resolved A and kept
        // its appearance number; it is bound after the declarations and has no name.
        const j = (syntax[1] as Snap)[0] as number;
        relation = c.decls.names.length + j;
        gRow = (c.operands[j] as { of: Ty }).of;
      } else {
        relation = relationOperand(c.b, c.xm, c.decls, syntax[1]);
        gRow = (c.decls.types[relation] as { of: Ty }).of;
      }
      const outer = { row: c.row, binders: c.binders, types: c.binderTypes };
      c.inPredicate = true;
      c.reserved = outer.binders;
      const argument = (row: Ty, x: unknown): Node => {
        c.row = row;
        c.binders = [];
        c.binderTypes = [];
        return compile(c, x, level + 1);
      };
      const left = argument(correlate ? c.env! : c.pair!, syntax[2]);
      const right = argument(gRow, syntax[3]);
      // The two keys have exactly the same type, under the rule's shared visit allowance.
      if (!typeEqual(c.b.m, left.ty, right.ty, c.visits)) throw new Invalid();
      const env = correlate ? recordTy(["g", "p", "pair"], [gRow, POINTER_TY, c.pair!]) : recordTy(["g", "pair"], [gRow, c.pair!]);
      const predicate = argument(env, syntax[4]);
      c.inPredicate = false;
      c.reserved = [];
      c.row = outer.row;
      c.binders = outer.binders;
      c.binderTypes = outer.types;
      if (predicate.ty.k !== BOOL.k) throw new Invalid();
      const kind = correlate ? CORRELATE_SITE : EXISTS_SITE;
      result = node(X_RULE_SITE, BOOL, [], c.sites.length);
      c.sites.push(Object.freeze({ kind, predicate, relation, left, right }));
      c.kinds.push(kind);
      break;
    }
    default:
      // Instruction tags and anything else are not row expressions.
      throw new Invalid();
  }
  c.path.delete(syntax);
  return result;
}

/**
 * The type supplied to `none`, `list` or `set`. It shares the allowance of the row type and the
 * declarations. A rule's resolution pass has already read, checked and charged it.
 */
function suppliedType(c: Compile, supplied: unknown): Ty {
  let input = supplied;
  let of = CheckedTypeInput.of(input);
  if (of !== undefined) return of;
  if (c.context !== undefined) {
    // A program supplies the type item itself, read under the strict wire rules when reached.
    input = c.context.type(input);
    if (input === null) throw new Invalid();
  }
  const before = c.b.remaining;
  of = checkType(c.b, input, 1);
  ExpressionWork.declarationNodes(c.xm, before - c.b.remaining);
  return of;
}

/** A nonnegative safe integer tuple position. Text "0" and negative zero are not positions. */
function isPosition(selector: unknown): selector is number {
  return typeof selector === "number" && Number.isSafeInteger(selector) && selector >= 0 && !Object.is(selector, -0);
}

/**
 * Runs a checked expression (docs/alg2/3-3-row-keys.md, "Check, then run"). Refuse an excessive
 * binding count before reading entries. A forged handle encountered during binding throws TypeError.
 * Check the current row and every binding against the whole declared type. A missing, extra, duplicate, malformed
 * or mistyped binding, or a missing or extra current row, gives invalid-binding before any
 * evaluation. Evaluation is left to right. `and`, `or` and `if` evaluate only what they need. A List
 * or Set constructor runs each reached item once, left to right, and a Set then merges the results
 * (docs/alg2/3-52-collection-items.md, "Local costs") under one MAX_SET_COMPONENTS allowance shared by
 * every Set of the call.
 * `add`, `sub`, `mul` and `div` evaluate both operands, left then right, a zero included, under one
 * fresh allowance of MAX_ARITHMETIC_UNITS for this call shared by all four tags. Only Set
 * construction has a component allowance here.
 * A local limit throws ExecutionLimit without a value. Host errors propagate.
 */
export function runExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunExpressionResult {
  return runProgramExpression(expression, row, bindings, meter, undefined);
}

function runProgramExpression(
  expression: CheckedExpression,
  row: Value | undefined,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunExpressionResult {
  const { root, row: rowTy, decls } = openExpression(expression);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const current = row === undefined ? undefined : open(row);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, decls);
  if (supplied === undefined) return refused;
  if ((rowTy === undefined) !== (current === undefined)) return refused;
  if (rowTy !== undefined && !typeEqual(vm, rowTy, current!.type)) return refused;
  const params = placeBindings(vm, meter, decls, supplied, undefined, sparse ? [root] : undefined);
  if (params === undefined) return refused;
  // A root expression has separate allowances for arithmetic and Set construction.
  const env: Env = {
    row: current?.payload, params, locals: [], xm: meter, budget: undefined, arithmetic: freshArithmetic(program),
    sets: { components: MAX_SET_COMPONENTS, sets: true },
  };
  return { ok: true, value: construct(root.ty, evaluate(env, root)) };
}

/** One supplied binding, opened: its name, the caller's immutable Value, its type and payload. */
interface Supplied { readonly name: string; readonly value: Value; readonly type: Ty; readonly payload: P }

/**
 * Read each binding entry once. More entries than declarations always holds an extra or a
 * duplicate binding, so that count refuses before any entry is read. A forged Value throws
 * TypeError. A malformed entry refuses once every entry has been read.
 */
function readBindings(bindings: unknown, decls: Declarations): readonly Supplied[] | undefined {
  if (!Array.isArray(bindings)) throw new TypeError("bindings must be a sequence of [name, Value]");
  const count: number = bindings.length;
  if (!Number.isSafeInteger(count) || count < 0 || count > decls.names.length) return undefined;
  let malformed = false;
  const supplied: Supplied[] = [];
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = bindings[i];
    if (!Array.isArray(entry) || entry.length !== 2) {
      malformed = true;
      continue;
    }
    const name: unknown = entry[0];
    const value: unknown = entry[1];
    const opened = open(value);
    if (typeof name !== "string") malformed = true;
    else supplied.push({ name, value: value as Value, ...opened });
  }
  return malformed ? undefined : supplied;
}

/** Each supplied binding by declaration position, every one checked against its whole declared
 * type, or undefined for an unknown, duplicate, mistyped or missing binding. With `reads` (only
 * the sparse root of a Basis calculation, docs/alg2/4-12-calculation.md) a declaration may stay
 * unbound, but only when no node of `reads` refers to it; its position then stays a hole. */
function placeBindings(
  vm: ValueWork,
  xm: ExpressionWork,
  decls: Declarations,
  supplied: readonly Supplied[],
  values?: Value[],
  reads?: readonly Node[],
): readonly P[] | undefined {
  const params: (P | undefined)[] = new Array(decls.names.length).fill(undefined);
  const placed = new Uint8Array(decls.names.length);
  for (const s of supplied) {
    const at = findName(vm, decls.names, s.name, xm);
    if (at < 0 || placed[at] === 1) return undefined;
    if (!typeEqual(vm, decls.types[at]!, s.type)) return undefined;
    params[at] = s.payload;
    placed[at] = 1;
    if (values !== undefined) values[at] = s.value;
  }
  if (supplied.length === decls.names.length) return params as readonly P[];
  if (reads === undefined) return undefined;
  // Every parameter reference of the item, wherever it sits, must be bound.
  const stack: Node[] = [...reads];
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(xm);
    if (n.op === X_PARAM && placed[n.at] !== 1) return undefined;
    for (const k of n.kids) stack.push(k);
  }
  return params as readonly P[];
}

/** The bound entries of a run in name order, skipping a declaration a sparse binding left unbound. */
function presentBindings(names: readonly string[], values: readonly Value[]): [string, Value][] {
  const out: [string, Value][] = [];
  for (let i = 0; i < names.length; i += 1) if (Object.hasOwn(values, i)) out.push([names[i]!, values[i]!]);
  return out;
}

/**
 * Arithmetic units per public run of an expression, operation, values item or summary, inclusive
 * (docs/alg2/3-12-product.md, "Local multiplication allowance", extended to all four arithmetic
 * tags by docs/alg2/3-13-sensors.md, "Local allowance"). Every `add`, `sub`, `mul` and `div` of the
 * call draws on it, across nested expressions, rows, both sides of a keyed operation and every
 * root of values. A separate call starts afresh, even on the same meter.
 */
export { MAX_ARITHMETIC_UNITS };
/** The same allowance under its 3.12 name. Products share it with the other three tags. */
export const MAX_PRODUCT_UNITS = MAX_ARITHMETIC_UNITS;

/**
 * A program owns these allowances separately from the meter, which can span nested runs: its
 * executed expression occurrences and, for expand, join, attach (docs/alg2/3-60-unique.md) and summarize together
 * (docs/alg2/3-44-threshold.md, "Work and storage"), the expanded result nodes of every completed
 * instruction across all instances.
 */
interface ProgramOccurrences {
  readonly limit: number;
  remaining: number;
  readonly nodeLimit: number;
  nodes: number;
  /** The conversion octets left in this run or calculation (MAX_CONVERSION_OCTETS). */
  octets: number;
}

/** Keep the shared step count private. No caller-supplied object is read while evaluating a node. */
export function programEvaluator(meter: ExpressionWork, limit: number, nodeLimit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid program occurrence limit");
  if (!Number.isSafeInteger(nodeLimit) || nodeLimit < 0) throw new TypeError("invalid program result node limit");
  const budget: ProgramOccurrences = { limit, remaining: limit, nodeLimit, nodes: nodeLimit, octets: MAX_CONVERSION_OCTETS };
  return {
    get remaining() { return budget.remaining; },
    /** The result nodes left for expand, join, attach and summarize in this run. */
    get nodes() { return budget.nodes; },
    argument: (x: CheckedExpression, bindings: readonly Binding[]) =>
      runProgramExpression(x, undefined, bindings, meter, budget),
    operation: (op: CheckedOperation, bindings: readonly Binding[]) =>
      runProgramOperation(op, bindings, meter, budget),
    values: (v: CheckedValues, bindings: readonly Binding[]) =>
      runProgramValues(v, bindings, meter, budget),
    summary: (s: CheckedSummary, bindings: readonly Binding[]) =>
      runProgramSummary(s, bindings, meter, budget),
    /**
     * The rule sessions of one run (docs/alg2/3-46-handoff.md, "Work"): one private allowance of rule
     * steps, comparison components and arithmetic units for every correction of the run, across
     * calls, as startSharedRules gives. Each executed rule step also spends one of the run's executed
     * expression occurrences, so the remaining run allowance is the ceiling of every judgment.
     */
    rules: (limits: unknown = RULE_LIMITS) => {
      const shared: RunBudget = { ...ruleBudget(limits), program: budget };
      return (rule: BoundRule) => endpointSession(openBound(rule), rule, shared);
    },
  };
}

/**
 * The evaluator of one Basis calculation (docs/alg2/4-12-calculation.md): programEvaluator's one
 * shared budget of executed occurrences and result nodes, plus `sparse` entries for the root of
 * a calculation, whose value parameters absent from the Basis stay unbound. A sparse entry checks
 * every supplied binding exactly as the ordinary one does (unknown, duplicate or mistyped entries
 * refuse invalid-binding) and refuses unless every parameter reference of the checked item, in
 * every arm, is bound: nothing is filled in, and a run's bindings() lists only what was bound.
 * Only the calculation holds the key.
 */
export function calculationEvaluator(key: unknown, meter: ExpressionWork, limit: number, nodeLimit: number) {
  requireCalculationKey(key);
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid program occurrence limit");
  if (!Number.isSafeInteger(nodeLimit) || nodeLimit < 0) throw new TypeError("invalid program result node limit");
  const budget: ProgramOccurrences = { limit, remaining: limit, nodeLimit, nodes: nodeLimit, octets: MAX_CONVERSION_OCTETS };
  return {
    get remaining() { return budget.remaining; },
    get nodes() { return budget.nodes; },
    argument: (x: CheckedExpression, bindings: readonly Binding[], sparse: boolean) =>
      runProgramExpression(x, undefined, bindings, meter, budget, sparse),
    operation: (op: CheckedOperation, bindings: readonly Binding[], sparse: boolean) =>
      runProgramOperation(op, bindings, meter, budget, sparse),
    values: (v: CheckedValues, bindings: readonly Binding[], sparse: boolean) =>
      runProgramValues(v, bindings, meter, budget, sparse),
    summary: (s: CheckedSummary, bindings: readonly Binding[], sparse: boolean) =>
      runProgramSummary(s, bindings, meter, budget, sparse),
    /**
     * The correction rules of the calculation (docs/alg2/4-13-incoming.md): one private allowance
     * of rule steps, comparison components and arithmetic units across every pair and correction,
     * each rule step also spending one of the calculation's executed occurrences. See
     * calculationRules. Call once per calculation.
     */
    rules: (limits: RuleLimits) => calculationRules(budget, limits),
  };
}

/**
 * The octets of the embedded [type, payload] pair of a checked value (05 §1), measured without
 * writing: the pair head, the type and the payload. Crossing `limit` throws ExecutionLimit as soon
 * as the running size passes it, before the rest of the value is walked. A forged value throws
 * TypeError.
 */
export function pairOctets(value: Value, limit: number): number {
  const { type, payload } = open(value);
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid octet limit");
  const sizer = new Sizer(0, limit, "a key pair");
  sizer.add(1);
  sizer.type(type);
  sizer.payload(type, payload);
  return sizer.total;
}

/**
 * The size ceiling of one expand, join, attach or summarize in a program: the smaller of the operation's
 * own 65,536 nodes and what the run has left. Elsewhere the operation's own ceiling alone.
 */
function nodeCeiling(program: ProgramOccurrences | undefined): number {
  return program === undefined ? MAX_NODES : Math.min(MAX_NODES, program.nodes);
}

/** Stop before any output exists when the total passes the ceiling. Distinct messages keep the two limits apart. */
function sizeLimit(total: number, ceiling: number, program: ProgramOccurrences | undefined): void {
  if (total <= ceiling) return;
  if (program !== undefined && ceiling < MAX_NODES) {
    throw new ExecutionLimit(`a run exceeds ${program.nodeLimit} result nodes of expand, join, attach and summarize`);
  }
  throw new ExecutionLimit(`a result set exceeds ${MAX_NODES} expanded nodes`);
}

/** The remaining arithmetic units of one public run. */
interface ArithmeticBudget {
  readonly program?: ProgramOccurrences | undefined;
  units: number;
  /** The conversion octets of this allowance outside a program. In a program the run's own count
   * is used instead. */
  octets: number;
}

function freshArithmetic(program?: ProgramOccurrences): ArithmeticBudget {
  return { program, units: MAX_ARITHMETIC_UNITS, octets: MAX_CONVERSION_OCTETS };
}

/** The remaining comparison components of one allowance. `sets` marks the allowance that Set
 * construction alone draws on where no other comparison allowance exists. */
interface Comparisons {
  components: number;
  readonly sets?: true;
}

/**
 * Comparison components for the Set constructors of one root expression evaluation, inclusive
 * (docs/alg2/3-52-collection-items.md, "Local costs"), where no operation or rule allowance exists:
 * one runExpression call or the evaluation of one value argument at a call site. Every Set
 * constructor of that evaluation shares it. Nothing else draws on it.
 */
export const MAX_SET_COMPONENTS = 1_048_576;

/** Shared by every row and comparison of one operation. Meters only accumulate work. */
interface RunBudget extends ArithmeticBudget, Comparisons {
  steps: number;
  /** The result size ceiling of an expand, join, attach or summarize: see nodeCeiling. */
  readonly ceiling: number;
}

function freshBudget(program?: ProgramOccurrences, ceiling = MAX_NODES): RunBudget {
  return {
    program, steps: MAX_OPERATION_STEPS, components: MAX_OPERATION_COMPONENTS, units: MAX_ARITHMETIC_UNITS, ceiling,
    octets: MAX_CONVERSION_OCTETS,
  };
}

interface Env {
  readonly row: P | undefined;
  readonly params: readonly P[];
  /** Payloads bound by the enclosing Some arms of this run, outermost first. */
  readonly locals: P[];
  readonly xm: ExpressionWork;
  readonly budget: RunBudget | undefined;
  /** The arithmetic allowance of this public run: the operation budget itself when there is one. */
  readonly arithmetic: ArithmeticBudget;
  /** In a test of a correction rule, whether each of its sites has a witness. */
  readonly matches?: readonly boolean[];
  /** Without an operation or rule budget: the Set allowance of this root evaluation. */
  readonly sets?: Comparisons;
  /** Only while inspecting items (docs/alg2/3-52-collection-items.md): each reached constructor's links. */
  readonly trace?: Map<Node, Traced>;
}

function checkedSize(total: number): number {
  if (total > MAX_NODES) throw new ExecutionLimit(`a constructed value exceeds ${MAX_NODES} expanded nodes`);
  return total;
}

/** Count a new wrapper's type and payload nodes before it exists. Its operand's count is known. */
function wrapped(env: Env, n: Node, operand: number): number {
  const total = checkedSize(n.size + 1 + operand);
  ExpressionWork.constructed(env.xm, total);
  return total;
}

/**
 * The octets of one reached Bytes appearance as a new List (docs/alg2/3-58-bytes.md, item 2 and
 * "Work and local limits"). After the operand, n + 3 is checked against MAX_NODES, then n is
 * reserved from the conversion allowance in one step; either excess throws before any element is
 * read or anything of size n is allocated, and charges nothing. Then one shared Number per octet in
 * order, repeats and zeros kept, and n + 3 constructed nodes. No reduction, comparison or arithmetic.
 * Storage: one new array of n references to the 256 shared immutable Numbers.
 */
function octetList(env: Env, n: Node, b: Byt): readonly P[] {
  const contents = b.contents;
  const count = contents.length;
  const total = checkedSize(n.size + 1 + count);
  const room = env.arithmetic.program ?? env.arithmetic;
  if (count > room.octets) throw new ExecutionLimit(`a run exceeds ${MAX_CONVERSION_OCTETS} octets of conversion`);
  room.octets -= count;
  const out: P[] = [];
  for (let i = 0; i < count; i += 1) out.push(OCTET_NUMBERS[contents[i]!]!);
  ExpressionWork.constructed(env.xm, total);
  const payload = Object.freeze(out);
  payloadCounts.set(payload, total - n.size);
  return payload;
}

function evaluate(env: Env, n: Node): P {
  const budget = env.budget;
  if (budget !== undefined) {
    if (budget.steps === 0) throw new ExecutionLimit(`an operation run exceeds ${MAX_OPERATION_STEPS} executed occurrences`);
    budget.steps--;
  }
  const program = env.arithmetic.program;
  if (program !== undefined) {
    if (program.remaining === 0) throw new ExecutionLimit(`a run exceeds ${program.limit} executed expression occurrences`);
    program.remaining--;
  }
  ExpressionWork.executed(env.xm);
  switch (n.op) {
    case X_LITERAL:
      return n.p;
    case X_ROW:
      return env.row!;
    case X_PARAM:
      return env.params[n.at]!;
    case X_FIELD:
      return (evaluate(env, n.kids[0]!) as readonly P[])[n.at]!;
    case X_ADDRESS: {
      // docs/alg2/3-57-occurrences.md, item 2: the stored Ref, or the stored integer as n/1 with its
      // stored magnitude width, one for zero. No measurement, reduction or copy of either.
      const o = evaluate(env, n.kids[0]!) as Occ;
      if (n.at === 0) return o.address;
      return Object.freeze({ n: o.position.z, d: 1n, wn: o.position.w, wd: 1 });
    }
    case X_MEDIA:
      // docs/alg2/3-58-bytes.md, item 2: the checked media itself, even with empty contents.
      return (evaluate(env, n.kids[0]!) as Byt).media;
    case X_OCTETS:
      return octetList(env, n, evaluate(env, n.kids[0]!) as Byt);
    case X_RECORD: {
      // Count the new type and payload before the result exists. Each operand's count is
      // already known, so a repeated subtree is counted per appearance without a walk.
      let total = n.size + 1;
      const out: P[] = [];
      for (const kid of n.kids) {
        const p = evaluate(env, kid);
        total += payloadNodes(kid.ty, p);
        if (total > MAX_NODES) throw new ExecutionLimit(`a constructed value exceeds ${MAX_NODES} expanded nodes`);
        out.push(p);
      }
      ExpressionWork.constructed(env.xm, total);
      const payload = Object.freeze(out);
      payloadCounts.set(payload, total - n.size);
      return payload;
    }
    case X_COMPARE: {
      const [left, right] = n.kids as [Node, Node];
      const a = evaluate(env, left);
      const b = evaluate(env, right);
      const c = element(ExpressionWork.valueMeter(env.xm), left.ty, a, b, budget);
      switch (n.at) {
        case 0: return c === 0;
        case 1: return c !== 0;
        case 2: return c < 0;
        case 3: return c <= 0;
        case 4: return c > 0;
        default: return c >= 0;
      }
    }
    case X_MEMBER: {
      const [left, right] = n.kids as [Node, Node];
      const x = evaluate(env, left);
      const items = evaluate(env, right) as readonly P[];
      return contains(ExpressionWork.valueMeter(env.xm), left.ty, x, items, budget);
    }
    case X_PREFIX: {
      // E then F, once each. The charges of one Text comparison: one comparison and one component,
      // the component spent from a shared allowance before either string is examined.
      const e = evaluate(env, n.kids[0]!) as string;
      const f = evaluate(env, n.kids[1]!) as string;
      const m = ExpressionWork.valueMeter(env.xm);
      ValueWork.comparison(m);
      spendComponent(m, budget);
      return hasPrefix(m, e, f);
    }
    case X_OCCURRENCE: {
      // docs/alg2/3-57-occurrences.md, item 1: E then F, once each. A checked Number is reduced, so
      // Some exactly for denominator one and a nonnegative numerator, keeping the stored integer and
      // its width; otherwise None. No lookup, range check or arithmetic. None takes three constructed
      // nodes and Some four, the two type nodes included.
      const r = evaluate(env, n.kids[0]!) as Uint8Array;
      const x = evaluate(env, n.kids[1]!) as Num;
      if (x.d !== 1n || x.n < 0n) {
        wrapped(env, n, 0);
        return NONE;
      }
      const total = wrapped(env, n, 1);
      const some: Some = Object.freeze({ some: Object.freeze({ address: r, position: Object.freeze({ z: x.n, w: x.wn }) }) });
      payloadCounts.set(some, total - n.size);
      return some;
    }
    case X_NOT:
      return !evaluate(env, n.kids[0]!);
    case X_AND:
      return evaluate(env, n.kids[0]!) === true && evaluate(env, n.kids[1]!) === true;
    case X_OR:
      return evaluate(env, n.kids[0]!) === true || evaluate(env, n.kids[1]!) === true;
    case X_IF:
      return evaluate(env, n.kids[0]!) === true ? evaluate(env, n.kids[1]!) : evaluate(env, n.kids[2]!);
    case X_INJECT: {
      // Reuse the checked scalar payload. Neither a copy nor a Number reduction is needed.
      const p = evaluate(env, n.kids[0]!);
      wrapped(env, n, 0);
      return Object.freeze({ v: n.at, p });
    }
    case X_IS:
      return (evaluate(env, n.kids[0]!) as Tgt).v === n.at;
    case X_EXTRACT: {
      const t = evaluate(env, n.kids[0]!) as Tgt;
      if (t.v !== n.at) {
        wrapped(env, n, 0);
        return NONE;
      }
      const total = wrapped(env, n, 1);
      const some: Some = Object.freeze({ some: t.p });
      payloadCounts.set(some, total - n.size);
      return some;
    }
    case X_NONE:
      wrapped(env, n, 0);
      return NONE;
    case X_SOME: {
      const kid = n.kids[0]!;
      const p = evaluate(env, kid);
      const total = wrapped(env, n, payloadNodes(kid.ty, p));
      const some: Some = Object.freeze({ some: p });
      payloadCounts.set(some, total - n.size);
      return some;
    }
    case X_CASE: {
      // Evaluate the option once. None is the one absent payload: Some(false) and Some("") are present.
      const option = evaluate(env, n.kids[0]!);
      if (option === NONE) return evaluate(env, n.kids[1]!);
      env.locals.push((option as Some).some);
      const out = evaluate(env, n.kids[2]!);
      env.locals.pop();
      return out;
    }
    case X_LOCAL:
      return env.locals[n.at]!;
    case X_MUL: {
      // Each operand exactly once, left then right, even when the left is zero.
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      return product(env, a, b);
    }
    case X_ADD:
    case X_SUB: {
      // Each operand exactly once, left then right. Subtract the right from the left.
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      return sum(env, a, b, n.op === X_SUB);
    }
    case X_DIV: {
      const a = evaluate(env, n.kids[0]!) as Num;
      const b = evaluate(env, n.kids[1]!) as Num;
      // The charge is reserved first. A stop throws, so it never yields None.
      const q = quotient(env, a, b);
      if (q === undefined) {
        wrapped(env, n, 0);
        return NONE;
      }
      const total = wrapped(env, n, 1);
      const some: Some = Object.freeze({ some: q });
      payloadCounts.set(some, total - n.size);
      return some;
    }
    case X_ELAPSED: {
      const a = evaluate(env, n.kids[0]!) as Int;
      const b = evaluate(env, n.kids[1]!) as Int;
      return elapsed(env, a, b);
    }
    case X_RULE_SITE:
      // One leaf. Its predicate already ran on every entry of its input before this test.
      return env.matches![n.at]!;
    case X_LIST: {
      // Each item once, left to right. Its payload counts at once, every copy included, and an
      // excess stops before the next item runs.
      const of = (n.ty as { of: Ty }).of;
      let total = checkedSize(n.size + 1);
      const out: P[] = [];
      for (const kid of n.kids) {
        const p = evaluate(env, kid);
        total = checkedSize(total + payloadNodes(of, p));
        out.push(p);
      }
      ExpressionWork.constructed(env.xm, total);
      const payload = Object.freeze(out);
      payloadCounts.set(payload, total - n.size);
      if (env.trace !== undefined) env.trace.set(n, listLinks(payload, out.length));
      return payload;
    }
    case X_SET: {
      // Each item once, left to right, then one merge of the results with equal heads combined.
      // Only distinct elements count toward the result.
      const of = (n.ty as { of: Ty }).of;
      const items: P[] = [];
      for (const kid of n.kids) items.push(evaluate(env, kid));
      const merged = mergeItems(ExpressionWork.valueMeter(env.xm), of, items, (env.budget ?? env.sets)!);
      let total = checkedSize(n.size + 1);
      for (const e of merged.elements) {
        total = checkedSize(total + payloadNodes(of, e));
      }
      ExpressionWork.constructed(env.xm, total);
      const payload = Object.freeze(merged.elements);
      payloadCounts.set(payload, total - n.size);
      if (env.trace !== undefined) env.trace.set(n, setLinks(payload, merged));
      return payload;
    }
    default:
      throw new Error("unreachable expression code");
  }
}

/** One group of equal Set items during a merge: its element and a chain of item positions. */
interface ItemGroup {
  readonly p: P;
  readonly head: number;
  tail: number;
}

/** A merged Set: distinct elements in order, and the item positions of each as a chain. */
interface MergedItems {
  readonly elements: P[];
  readonly groups: readonly ItemGroup[];
  /** The next item position in a chain, or -1. */
  readonly next: Int32Array;
}

/**
 * docs/alg2/3-52-collection-items.md, "Local costs": a top-down merge of contiguous halves of
 * sizes ⌊n/2⌋ and ⌈n/2⌉. Equal heads combine in the merge, the left group's positions before the
 * right's, so every group keeps its item positions in written order. Each comparison advances at
 * least one head, so for n > 0 and h = ⌈log₂ n⌉ there are at most n×h − 2ʰ + 1 comparisons, and
 * none for zero or one item. No separate equality pass. Chains join in constant work.
 */
function mergeItems(m: ValueWork, of: Ty, items: readonly P[], budget: Comparisons): MergedItems {
  const next = new Int32Array(items.length).fill(-1);
  const merge = (lo: number, hi: number): ItemGroup[] => {
    if (hi - lo === 0) return [];
    if (hi - lo === 1) return [{ p: items[lo]!, head: lo, tail: lo }];
    const mid = lo + Math.floor((hi - lo) / 2);
    const left = merge(lo, mid);
    const right = merge(mid, hi);
    const out: ItemGroup[] = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      const x = left[i]!;
      const y = right[j]!;
      const c = element(m, of, x.p, y.p, budget);
      if (c < 0) {
        out.push(x);
        i += 1;
      } else if (c > 0) {
        out.push(y);
        j += 1;
      } else {
        next[x.tail] = y.head;
        x.tail = y.tail;
        out.push(x);
        i += 1;
        j += 1;
      }
    }
    while (i < left.length) out.push(left[i++]!);
    while (j < right.length) out.push(right[j++]!);
    return out;
  };
  const groups = merge(0, items.length);
  return { elements: groups.map((g) => g.p), groups, next };
}

/** The local links of one reached constructor (docs/alg2/3-52-collection-items.md, "Follow the
 * item"): its payload, the result element of each written item and, for each element, its item
 * positions in ascending order, flattened with n + 1 starts. */
interface Traced {
  readonly payload: readonly P[];
  readonly elementOf: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

function listLinks(payload: readonly P[], n: number): Traced {
  const elementOf = new Int32Array(n);
  const starts = new Int32Array(n + 1);
  const positions = new Int32Array(n);
  for (let i = 0; i < n; i += 1) {
    elementOf[i] = i;
    starts[i + 1] = i + 1;
    positions[i] = i;
  }
  return { payload, elementOf, starts, positions };
}

function setLinks(payload: readonly P[], merged: MergedItems): Traced {
  const n = merged.next.length;
  const elementOf = new Int32Array(n);
  const starts = new Int32Array(merged.groups.length + 1);
  const positions = new Int32Array(n);
  let k = 0;
  for (let e = 0; e < merged.groups.length; e += 1) {
    starts[e] = k;
    for (let i = merged.groups[e]!.head; i >= 0; i = merged.next[i]!) {
      elementOf[i] = e;
      positions[k++] = i;
    }
  }
  starts[merged.groups.length] = k;
  return { payload, elementOf, starts, positions };
}

/**
 * Reserve an arithmetic charge from the run's allowance, or stop with nothing spent on this
 * operation. Earlier charges stay. Every width of a checked Number is at most 2^20, since an input
 * passed the fraction budget and a computed result only exists after a charge that bounds its
 * widths fit. Each formula is then exact in binary64. A charge that is not a safe integer can only
 * come from a true charge above 2^53, far above the allowance, so the comparison is exact.
 */
function reserve(env: Env, charge: number): void {
  const allowance = env.arithmetic;
  if (!Number.isSafeInteger(charge) || charge > allowance.units) {
    throw new ExecutionLimit(`a run exceeds ${MAX_ARITHMETIC_UNITS} arithmetic units`);
  }
  allowance.units -= charge;
  ExpressionWork.arithmeticUnits(env.xm, charge);
}

/** n/d reduced, with d positive and nonzero on entry: zero becomes 0/1. Stores actual widths. */
function reduced(n: bigint, d: bigint): Num {
  let g = n < 0n ? -n : n;
  let h = d;
  while (h !== 0n) [g, h] = [h, g % h];
  // g > 0, since d is positive. For a zero numerator g is d: 0/1.
  n /= g;
  d /= g;
  return Object.freeze({ n, d, wn: width(n), wd: width(d) });
}

/**
 * The exact reduced product of two checked Numbers (docs/alg2/3-12-product.md). Reserve
 * a·c + b·d + (a + c)·(b + d) units from the stored widths a, b of n/m and c, d of p/q before
 * either integer product, any cancellation or the reduction. If the charge does not fit, spend
 * nothing on this product and stop. Earlier charges stay. The result needs no input validation:
 * it is reduced here with a positive denominator, zero as 0/1, and carries its actual widths.
 */
function product(env: Env, x: Num, y: Num): Num {
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  const charge = a * c + b * d + (a + c) * (b + d);
  reserve(env, charge);
  ExpressionWork.productUnits(env.xm, charge);
  return reduced(x.n * y.n, x.d * y.d);
}

/**
 * The exact reduced sum or difference n/m ± p/q of two checked Numbers, the right subtracted from
 * the left (docs/alg2/3-13-sensors.md). With stored widths a, b, c, d and W = max(a + d, b + c) + 1,
 * reserve a·d + b·c + b·d + W + W·(b + d) before forming n·q ± p·m over m·q: three products, one
 * carry beyond the longer cross product, and the reduction of that pair. The charge is the same
 * for equal denominators and for terms that cancel.
 */
function sum(env: Env, x: Num, y: Num, subtract: boolean): Num {
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  const w = Math.max(a + d, b + c) + 1;
  reserve(env, a * d + b * c + b * d + w + w * (b + d));
  const left = x.n * y.d;
  const right = y.n * x.d;
  return reduced(subtract ? left - right : left + right, x.d * y.d);
}

/**
 * The exact quotient (n/m)/(p/q), or undefined for None exactly when p is zero
 * (docs/alg2/3-13-sensors.md). A zero divisor reserves one unit. Otherwise reserve
 * a·d + b·c + (a + d)·(b + c) using the input widths before cancellation.
 * Then form n·q over m·p, move the sign to the numerator and reduce.
 */
function quotient(env: Env, x: Num, y: Num): Num | undefined {
  if (y.n === 0n) {
    reserve(env, 1);
    return undefined;
  }
  const a = x.wn;
  const b = x.wd;
  const c = y.wn;
  const d = y.wd;
  reserve(env, a * d + b * c + (a + d) * (b + c));
  let n = x.n * y.d;
  let m = x.d * y.n;
  if (m < 0n) {
    n = -n;
    m = -m;
  }
  return reduced(n, m);
}

/**
 * Time minus Time: the exact Number of microseconds, left minus right (spec/alg2/01-values.md §1).
 * Reserve max(i, j) + 1 from the stored unsigned magnitude widths, zero taking one: one possible
 * carry and no reduction. A Time has no fraction check, so its widths are bounded only by the
 * stored value. The charge is linear in them, below 2^53, and compared exactly.
 */
function elapsed(env: Env, x: Int, y: Int): Num {
  reserve(env, Math.max(x.w, y.w) + 1);
  const n = x.z - y.z;
  return Object.freeze({ n, d: 1n, wn: width(n), wd: 1 });
}

// ---------------------------------------------------------------------------------------------
// Filter and project a supplied relation: spec/alg2/07-relations.md §§1–2 and 6, 09 §§1–2 and
// 11 §§1–3 under docs/alg2/3-5-filter-project.md. Match two supplied relations: 07 §§1, 3 and 6
// under docs/alg2/3-6-match.md. Join them: the same sections under docs/alg2/3-7-join.md. Attach
// a unique match: the same sections, 09 §4 and 10 §§1–2 under docs/alg2/3-8-attach.md. Expand an
// Option, Set or List per row: 07 §§1–2 and 6, 01 §1, 09 §§1–2 and 4 and 11 §§1–3 under
// docs/alg2/3-10-expand.md.
//
// checkOperation checks one `where`, `project`, `match`, `join`, `attach` or `expand` operation item against parameter
// declarations, before any argument exists. Each relation operand names a relation parameter of
// type Set(R). Each expression is checked once with its own current row, borrowed from that
// declaration. runOperation binds every parameter once, then evaluates each expression once per
// distinct row of its operand in the value order. The run keeps the checked operation, the bound
// inputs, the result and the immediate row links together: each where decision, true or false,
// every project contributor grouped by result row, for match each left key, its complete group
// of right rows and its decision, for join the same keys and groups with both input positions
// of every pair, and for attach the same keys and groups with the left position and the right
// position or explicit miss of every result row, and for expand what the expression returned for
// each input row, its range of result rows and the input and list position of every result row.
// Positions are zero-based in the retained ordered sets.
//
// Slice 3.59 (docs/alg2/3-59-union.md) adds `["union", [A], [B]]` to the same interface: arity three,
// A then B as relation operands, then exact equality of the two row types by a full structural walk
// under the check's visit allowance, names included, even when one declaration fills both roles. It
// keeps A's Set type and has no expression, so it reads no value parameter and checks or executes no
// occurrence. The run merges the two checked inputs in chapter 01 order: one whole-row comparison
// of the two current rows, the earlier emitted, both advanced on equality, then the remaining tail
// with no comparison; at most max(0, m + n − 1) comparisons under the run's component allowance.
// Each distinct row is sized as it is admitted, tail included, against the union's own 65,536
// nodes (type, Set payload and each emitted row's full payload), before the next comparison; a stop
// throws ExecutionLimit with no partial run. Rows are shared, never copied or re-encoded. The run
// keeps both bound inputs (input, rightInput, inputRow, rightRow) and, per result position, its left
// and right input position or none: m + n links in two arrays of the result's length.
// OperationRun.unionSources reads one position's two links in constant work; links() gives every
// position under the bulk convention. A union has no expression root, so every item inspection and
// every key, group, pair, attachment or expansion accessor refuses it with TypeError. In a program
// it shares the operand rules of join (docs/alg2/3-7-join.md): both operands charged before the
// merge, one operand in both roles bound once.
//
// Slice 3.61 (docs/alg2/3-61-reach.md) adds `["walk", [K], [A]]` (07 §5): arity three, K then A as
// relation operands. K's row is exactly the record {vertex T} and A's exactly {from T, to T}, names
// compared as Text, then both endpoint types compared with T by a full structural walk under one
// allowance of the check's visits, each endpoint walked even when it shares T's checked tree. T can
// be any legal field type. The result keeps K's Set type. A walk has no expression, so it reads no
// value parameter and checks or executes no occurrence; a self walk fails the schema check. The run
// takes the m seed rows and n edge rows and indexes their N = m + 2n vertex positions once: a stable
// merge sort of the positions by whole vertex comparison (01 §1), then one comparison of each
// adjacent pair to group equal vertices, ids assigned in typed order: at most N⌈log2 N⌉ + N − 1
// comparisons, every component under the run's fresh 1,048,576 component allowance. Outgoing ranges
// by source id are filled in edge order. The traversal marks on enqueue, starts from the seeds in
// seed order and uses an iterative queue: one vertex visit per reached vertex and one edge visit per
// edge from a reached source (ExpressionWork.vertexVisits and edgeVisits), with no recursion, path
// enumeration or pair matrix. Only once the traversal completes is the output sized from stored
// sizes: the result type, the Set payload node and per reached vertex its record and full vertex
// payload, against the walk's own 65,536 nodes (no shared result allowance). A stop throws
// ExecutionLimit with every visit already counted and no partial run or links. The result rows
// follow id order, which is typed order: a seed's own row, or a fresh record sharing the vertex
// payload of the first position in its group. Links: each seed's result position; per result
// position its seed position or none and every incoming edge whose source was reached, in
// increasing edge position (a compact incoming table filled in edge order); per edge position its
// source and destination result positions when its source was reached, otherwise no contribution.
// OperationRun.walkSeed, walkSources and walkEdge read one position in constant work plus what they
// return; links() gives the bulk convention. Storage outside the meters: N positions and ids, the
// outgoing and incoming tables, one mark and one queue entry per vertex and one result position per
// vertex, all typed integer arrays (OperationRun.walkStorage). Inside a program a walk shares the
// operand rules of union: both operands charged before the operation, even with no seeds.

/** Executed expression occurrences across all rows of one operation run, inclusive. */
export { MAX_OPERATION_STEPS };
/** Value components visited in comparisons across one operation run, inclusive. */
export { MAX_OPERATION_COMPONENTS };

export type OperationKind = "where" | "project" | "match" | "join" | "attach" | "expand" | "union" | "walk";
/** One immediate contributor of a union row: the operand role and the zero-based position in that
 * role's own bound input (docs/alg2/3-59-union.md, "Follow each role"). */
export type UnionSource = [role: "left" | "right", position: number];
/** What one reached vertex of a walk rests on (docs/alg2/3-61-reach.md, "What a reader can follow"):
 * its seed position or null, and every supplied edge into it whose source was reached, in
 * increasing edge position. Positions are local to the seed and edge relations. */
export interface WalkSources { readonly seed: number | null; readonly edges: number[] }
/** The storage a walk keeps beside its result, outside the meters. `reads` counts every read of the
 * per-edge endpoint id table, while the walk ran and by later queries on this run. */
export interface WalkStorage {
  /** Indexed vertex positions: m + 2n. */
  readonly positions: number;
  /** Distinct vertices among them. */
  readonly vertices: number;
  /** Reached vertices: the result size. */
  readonly reached: number;
  /** Stored incoming links: the edges whose source was reached. */
  readonly incoming: number;
  /** Reads of an edge's source or destination id. */
  readonly reads: number;
}
/** What one expand opens: the constructor of the type its expression returns. */
export type ExpansionKind = "option" | "set" | "list";
/** Keep a left row with at least one matching right row, or with none. */
export type MatchMode = "present" | "absent";

export type CheckOperationResult =
  | { readonly ok: true; readonly operation: CheckedOperation }
  | { readonly ok: false; readonly reason: "invalid-program" };
/** `ambiguous` comes only from attach. It carries no run, rows, key or links: in a program the
 * enclosing instruction supplies the site and every call prefix (docs/alg2/3-60-unique.md), and a
 * Basis calculation that meets it is negative. */
export type RunOperationResult =
  | { readonly ok: true; readonly run: OperationRun }
  | { readonly ok: false; readonly reason: "invalid-binding" }
  | { readonly ok: false; readonly reason: "ambiguous" };

/**
 * The immediate row links of one run, fresh on every call. For where, `decisions[i]` is the
 * outcome at input position i and `kept[j]` the input position of result position j. For
 * project, `contributors[j]` lists the input positions that produced result position j in
 * ascending order. For match, `groups[i]` names the group of right rows that left position i
 * requested, or is null when no right row has its key. A group is shared by every left row with
 * the same key: read its right positions with `OperationRun.group`. `decisions` and `kept` are
 * as for where, so a left row's decision is false whenever the mode drops it. For join, `groups`
 * is as for match and `pairs[j]` holds the left and right input positions of result position j.
 * For attach, `groups` is as for match and `attached[j]` holds the left input position of result
 * position j, which is j, and the right input position of its single matching row, or null for
 * a miss. A right position is a position of the bound right operand, never a group id.
 * For expand, `ranges[i]` holds the start and end of the result positions that input position i
 * produced, empty for None or an empty collection, and `sources[j]` holds the input position of
 * result position j and its zero-based position in that input's list, or null when the
 * expression returned an Option or a Set. Read each selection with `OperationRun.selection`.
 * For union, `sources[j]` lists the immediate contributors of result position j, left before
 * right: one entry for a row of one side, two for a row both sides supplied, even when one
 * operand fills both roles. m + n entries in all.
 * For walk, `seeds[i]` is the result position of seed position i, `sources[j]` the seed position
 * of result position j or null and every incoming edge whose source was reached, in increasing
 * edge position, and `edges[e]` the source and destination result positions of edge position e,
 * or null when its source was not reached, even if its destination was.
 */
export type OperationLinks =
  | { readonly kind: "where"; readonly decisions: boolean[]; readonly kept: number[] }
  | { readonly kind: "project"; readonly contributors: number[][] }
  | {
    readonly kind: "match";
    readonly mode: MatchMode;
    readonly decisions: boolean[];
    readonly kept: number[];
    readonly groups: (number | null)[];
  }
  | {
    readonly kind: "join";
    readonly groups: (number | null)[];
    readonly pairs: [left: number, right: number][];
  }
  | {
    readonly kind: "attach";
    readonly groups: (number | null)[];
    readonly attached: [left: number, right: number | null][];
  }
  | {
    readonly kind: "expand";
    readonly opens: ExpansionKind;
    readonly ranges: [start: number, end: number][];
    readonly sources: [input: number, position: number | null][];
  }
  | { readonly kind: "union"; readonly sources: UnionSource[][] }
  | {
    readonly kind: "walk";
    readonly seeds: number[];
    readonly sources: { seed: number | null; edges: number[] }[];
    readonly edges: ([source: number, destination: number] | null)[];
  };

/** The retained key index and requests for match, join or attach. Pair links are counted
 * separately. */
export interface MatchStorage {
  /** Left rows, one request each, hit or miss. */
  readonly requests: number;
  /** Requests that name a group: the left rows with at least one matching right row. */
  readonly references: number;
  /** Distinct right keys, requested or not. */
  readonly groups: number;
  /** Right positions stored across every group, requested or not: one per right row. */
  readonly positions: number;
}

/** Other instruction tags of 11 §3. Their checks are outside this interface. */
const OTHER_INSTRUCTIONS = [
  "values",
  "summarize",
  "read",
  "probe",
  "discover",
  "correct",
  "call",
] as const;

/** Every instruction tag of 11 §3, including those handled by a separate checker. */
const INSTRUCTIONS: readonly string[] = ["where", "project", "match", "join", "attach", "expand", "union", "walk", ...OTHER_INSTRUCTIONS];

const checkedOperation = Symbol("checked operation");
/** The right side of a match, join or attach: the mode of a match, the relation operand and its
 * key expression. Both keys have the type of root. */
interface Right {
  readonly mode: MatchMode | undefined;
  /** Declaration position of the right relation operand. */
  readonly at: number;
  readonly input: Ty;
  readonly root: Node;
}
interface Op {
  readonly kind: OperationKind;
  /** Declaration position of the (left) relation operand. */
  readonly at: number;
  readonly input: Ty;
  /** The where predicate, the project row, the left key of a match, join or attach, or the
   * expression whose Option, Set or List an expand opens. Neither union nor walk has an expression root. */
  readonly root: Node | null;
  readonly decls: Declarations;
  readonly result: Ty;
  readonly right: Right | undefined;
  /** The right operand of a union, or the edge operand A of a walk: its declaration position and
   * Set type. Neither has an expression. */
  readonly second: { readonly at: number; readonly input: Ty } | undefined;
}
/** The expression of an operation kind that has one. */
function rootOf(op: Op): Node {
  if (op.root === null) throw new Error("a union or walk has no expression");
  return op.root;
}
let makeOperation: (op: Op) => CheckedOperation;
let openOperation: (value: unknown) => Op;

/** One checked where, project, match, join, attach, expand or union operation with its declarations.
 * Immutable. */
export class CheckedOperation {
  readonly #op: Op;
  private constructor(token: typeof checkedOperation, op: Op) {
    if (token !== checkedOperation) throw new TypeError("use checkOperation to construct a CheckedOperation");
    this.#op = op;
    Object.freeze(this);
  }
  static {
    makeOperation = (op) => new CheckedOperation(checkedOperation, op);
    openOperation = (value) => {
      if (typeof value !== "object" || value === null || !(#op in value)) {
        throw new TypeError("expected a CheckedOperation from checkOperation");
      }
      return (value as CheckedOperation).#op;
    };
  }
  get kind(): OperationKind { return this.#op.kind; }
  /** The relation parameter the operation reads: the left operand of a match, join or attach. */
  get operand(): string { return this.#op.decls.names[this.#op.at]!; }
  /** The right relation parameter of a match, join, attach or union, or a walk's edges. It can be
   * the left one. */
  get rightOperand(): string | undefined {
    const right = this.#op.right ?? this.#op.second;
    return right === undefined ? undefined : this.#op.decls.names[right.at]!;
  }
  get mode(): MatchMode | undefined { return this.#op.right?.mode; }
  /** What an expand opens: an Option, a Set or a List. */
  get opens(): ExpansionKind | undefined { return opens(this.#op); }
}

function opens(op: Op): ExpansionKind | undefined {
  if (op.kind !== "expand") return undefined;
  const k = rootOf(op).ty.k;
  return k === OPTION ? "option" : k === SET ? "set" : "list";
}

/** A fresh copy of the inferred result type: the input Set type for where, match, union and walk, Set(S) for
 * project, Set({left R, right S}) for join, Set({left R, right Option(S)}) for attach, and for
 * expand Set({left R, value T}) or, for a List, Set({left R, position Number, value T}). */
export function operationType(operation: CheckedOperation): ValueType {
  return showType(openOperation(operation).result);
}

/**
 * Checks `["where", [name], E]`, `["project", [name], E]` (docs/alg2/3-5-filter-project.md,
 * "Check and run one operation") or `["match", [A], [B], E, F, mode]`
 * (docs/alg2/3-6-match.md, "Check and run"). Every declaration is checked first, under the
 * shared allowance of expanded type nodes, each counted once. Then the item: its tag and exact
 * arity, the mode of a match, each relation operand in order and each expression in order.
 * where requires Bool and keeps the input Set type. project requires a record or tuple S and
 * infers Set(S), checked against 128 levels and 65,536 type nodes even when no row will ever
 * exist. match checks E with current row R of A, then F with current row S of B, under one
 * allowance of occurrences, supplied type nodes and structural visits, and requires exactly
 * the same key type. It keeps the type Set(R) of A. `["join", [A], [B], E, F]`
 * (docs/alg2/3-7-join.md, "Check and run") checks as match does without a mode and infers
 * Set({left R, right S}), whose row type counts R and S per appearance, so a self join includes
 * the row type twice; the declaration still counts once. `["attach", [A], [B], E, F]`
 * (docs/alg2/3-8-attach.md, "Check one operation") checks as join does and infers
 * Set({left R, right Option(S)}); the extra Option counts in depth and expanded size even when
 * no row will ever exist. `["expand", [A], E]` (docs/alg2/3-10-expand.md, "Check and run one
 * expansion") checks E once with current row R of A and requires Option(T), Set(T) or List(T). It
 * infers Set({left R, value T}) for the first two and Set({left R, position Number, value T}) for
 * a List, checked against 128 levels and 65,536 type nodes even when no row will ever exist, R and
 * T counted on each appearance. `["union", [A], [B]]` (docs/alg2/3-59-union.md) checks arity
 * three, A then B, then exact row type equality by a full structural walk, and keeps A's Set type.
 * `["walk", [K], [A]]` (docs/alg2/3-61-reach.md) checks arity three, K then A, K's row exactly
 * {vertex T}, A's exactly {from T, to T} with both endpoints walked against T, and keeps K's Set type.
 * A fault gives invalid-program with no plan.
 * Another instruction tag or an earlier-instruction operand throws Unimplemented. No expression
 * form is deferred (docs/alg2/3-58-bytes.md). Local limits throw ExecutionLimit. Host errors propagate.
 */
export function checkOperation(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckOperationResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkOperationIn(item, parameters, meter, undefined);
}

// ---------------------------------------------------------------------------------------------
// The program hook (docs/alg2/3-39-policy.md). Only ./internal/program.ts uses it.

/** The state of one program check: resolvers for embedded items and the sorted local namespace. */
interface ProgramState {
  /** A checked Value for one embedded [type, payload] array of the decoded tree, or null. */
  readonly literal: (pair: readonly unknown[]) => Value | null;
  /** A ValueType for one type item of the decoded tree, or null. */
  readonly type: (item: unknown) => ValueType | null;
  /** Every parameter, slot, import and instruction name, later ones included, in Text order. */
  readonly names: readonly string[];
}

const programContext = Symbol("program context");
let openContext: (value: unknown) => ProgramState;
let makeContext: (state: ProgramState) => ProgramContext;

/** The program state that checkProgramOperation passes to the shared expression compiler. */
export class ProgramContext {
  readonly #state: ProgramState;
  private constructor(token: typeof programContext, state: ProgramState) {
    if (token !== programContext) throw new TypeError("use makeProgramContext");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    openContext = (value) => {
      if (typeof value !== "object" || value === null || !(#state in value)) throw new TypeError("expected a ProgramContext");
      return (value as ProgramContext).#state;
    };
    makeContext = (state) => new ProgramContext(programContext, state);
  }
}

/**
 * The resolvers and namespace of one program check. The names are sorted once in chapter 01 Text
 * order; each comparison is a lookup on the meter. The resolvers run only when the compiler
 * reaches the embedded item, so the first fault in tree order still decides.
 */
export function makeProgramContext(
  names: readonly string[],
  literal: (pair: readonly unknown[]) => Value | null,
  type: (item: unknown) => ValueType | null,
  meter: ExpressionWork,
): ProgramContext {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const sorted = names.slice().sort((x, y) => {
    ExpressionWork.lookup(meter);
    return compareText(vm, x, y);
  });
  return makeContext(Object.freeze({ literal, type, names: Object.freeze(sorted) }));
}

// A projection can double the expanded size of a type with just two row expressions.
// Keep the checked tree shared between instructions. Only inspection expands an inferred
// result into a caller-owned ValueType. Ordinary operation inputs still go through checkType.
const programTypeToken = Symbol("ProgramType");
let openProgramType: (value: unknown) => Ty;

export class ProgramType {
  readonly #type: Ty;

  private constructor(token: typeof programTypeToken, type: Ty) {
    if (token !== programTypeToken) throw new TypeError("expected a checked program type");
    this.#type = type;
    Object.freeze(this);
  }

  static {
    openProgramType = (value) => {
      if (typeof value !== "object" || value === null || !(#type in value)) throw new TypeError("expected a ProgramType");
      return value.#type;
    };
  }

  static fromType(type: ValueType, meter: ValueWork): ProgramType {
    const checked = expectedType(meter, type);
    if (checked === undefined) throw new TypeError("expected a ValueType");
    return new ProgramType(programTypeToken, checked);
  }

  static ofValue(value: Value): ProgramType {
    return new ProgramType(programTypeToken, open(value).type);
  }

  static ofValues(values: CheckedValues): ProgramType {
    // As in 3.9, room for the result and its Set payload node is checked when the item runs.
    return new ProgramType(programTypeToken, openValues(values).result);
  }

  static ofSummary(summary: CheckedSummary): ProgramType {
    const type = openSummary(summary).result;
    resultLimit(typeNodes(type) + 1); // Even the empty result needs its Set node.
    return new ProgramType(programTypeToken, type);
  }

  static ofOperation(operation: CheckedOperation): ProgramType {
    const type = openOperation(operation).result;
    resultLimit(typeNodes(type) + 1); // Even the empty result needs its Set node.
    return new ProgramType(programTypeToken, type);
  }

  matches(value: Value, meter: ValueWork): boolean {
    return typeEqual(meter, this.#type, open(value).type);
  }

  /**
   * The empty Set of this checked Set type, sharing the checked tree: no expansion, whatever the
   * size of the type. A key schema test on it compares against the bounded index schemas only
   * (docs/alg2/3-40-computed-reads.md). Null for a type other than Set.
   */
  emptySet(): Value | null {
    if (this.#type.k !== SET) return null;
    resultLimit(typeNodes(this.#type) + 1); // Include the payload even for a zero-row values item.
    return construct(this.#type, EMPTY_SET);
  }

  inspect(): ValueType { return showType(this.#type); }
}

export type ProgramDeclaration = readonly [name: string, kind: ParameterKind, type: ProgramType];

/**
 * checkOperation for one where, project or match instruction of a program. The caller has
 * already replaced each relation operand by a declared relation of its own, so earlier results
 * arrive as ordinary relation declarations. Embedded literals and type items stay in the
 * decoded tree until the compiler reaches them. A binder must also avoid the whole namespace.
 */
export function checkProgramOperation(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckOperationResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkOperationIn(item, parameters, meter, openContext(context));
}

/**
 * Exactly one type item of a framed slice under the strict wire rules of 05 §2: codes, arities,
 * strictly increasing record names and nonempty tuples. A fresh ValueType, or null for an invalid
 * item. Local limits throw ExecutionLimit. The slice must be one framed item.
 */
export function readTypeItem(bytes: Uint8Array, meter: ValueWork): ValueType | null {
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  const b = new Build(meter);
  const c = new Cursor(bytes);
  try {
    const ty = readType(b, c, 1);
    return c.at === bytes.length ? showType(ty) : null;
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}

/** The distinct value parameter names a checked operation reads, in Text order. */
export function operationParameters(operation: CheckedOperation, meter: ExpressionWork): string[] {
  const op = openOperation(operation);
  const seen = new Uint8Array(op.decls.names.length);
  const stack: Node[] = op.root === null ? [] : [op.root];
  if (op.right !== undefined) stack.push(op.right.root);
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(op.decls.names[i]!);
  return out;
}

/**
 * checkExpression for one value argument of a call in a program (docs/alg2/3-41-calls.md): no
 * current row, only the caller's value parameters declared, the program's resolvers and whole local
 * namespace, under the landed standalone allowances of one expression check. Invalid-program, or a
 * checked expression whose type the caller compares with the formal's.
 */
export function checkProgramExpression(
  syntax: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckExpressionResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const state = openContext(context);
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, true);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    const c = new Compile(b, meter, undefined, decls);
    c.context = state;
    const root = compile(c, syntax, 1);
    return { ok: true, expression: makeExpression(root, undefined, decls) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** Whether a checked expression has exactly a checked program type, sharing both trees. */
export function expressionHasType(expression: CheckedExpression, type: ProgramType, meter: ValueWork): boolean {
  return typeEqual(meter, openExpression(expression).root.ty, openProgramType(type));
}

/** The distinct value parameter names a checked expression reads, in Text order. */
export function expressionParameters(expression: CheckedExpression, meter: ExpressionWork): string[] {
  const x = openExpression(expression);
  const seen = new Uint8Array(x.decls.names.length);
  const stack: Node[] = [x.root];
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(x.decls.names[i]!);
  return out;
}

/** The distinct value parameter names a checked values item reads, in Text order. */
export function valuesParameters(values: CheckedValues, meter: ExpressionWork): string[] {
  const vals = openValues(values);
  const seen = new Uint8Array(vals.decls.names.length);
  const stack: Node[] = [...vals.roots];
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(vals.decls.names[i]!);
  return out;
}

function checkOperationIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckOperationResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
    if (tag === "union") {
      if (length !== 3) throw new Invalid();
      return { ok: true, operation: checkUnion(b, meter, decls, item) };
    }
    if (tag === "walk") {
      if (length !== 3) throw new Invalid();
      return { ok: true, operation: checkWalk(b, meter, decls, item) };
    }
    if (tag !== "where" && tag !== "project" && tag !== "match" && tag !== "join" && tag !== "attach" && tag !== "expand") {
      if (tag === "values") throw new Unimplemented("checkOperation does not take values: use checkValues");
      if (tag === "summarize") throw new Unimplemented("checkOperation does not take summarize: use checkSummary");
      if (typeof tag === "string" && (OTHER_INSTRUCTIONS as readonly string[]).includes(tag)) {
        throw new Unimplemented(`the ${tag} instruction is not implemented`);
      }
      throw new Invalid();
    }
    const paired = tag === "match" || tag === "join" || tag === "attach";
    if (length !== (tag === "match" ? 6 : paired ? 5 : 3)) throw new Invalid();
    let mode: MatchMode | undefined;
    if (tag === "match") {
      const supplied: unknown = item[5];
      if (supplied !== "present" && supplied !== "absent") throw new Invalid();
      mode = supplied;
    }
    const at = relationOperand(b, meter, decls, item[1]);
    const rightAt = paired ? relationOperand(b, meter, decls, item[2]) : -1;
    const input = decls.types[at]!;
    const c = new Compile(b, meter, (input as { of: Ty }).of, decls);
    c.context = context;
    const root = compile(c, item[paired ? 3 : 2], 1);
    let result: Ty;
    let right: Right | undefined;
    if (paired) {
      // The right key sees only its own row and the value parameters, under the same allowances.
      const rightInput = decls.types[rightAt]!;
      c.row = (rightInput as { of: Ty }).of;
      const rightRoot = compile(c, item[4], 1);
      if (!typeEqual(b.m, root.ty, rightRoot.ty, c.visits)) throw new Invalid();
      right = Object.freeze({ mode, at: rightAt, input: rightInput, root: rightRoot });
      // "left" precedes "right" in name order. Both row types are the declared ones, shared.
      // attach wraps the right row type in Option.
      const rightRow = (rightInput as { of: Ty }).of;
      result = tag === "match" ? input : Object.freeze({
        k: SET,
        of: Object.freeze({
          k: RECORD,
          names: Object.freeze(["left", "right"]),
          types: Object.freeze([(input as { of: Ty }).of, tag === "attach" ? optionOf(rightRow) : rightRow]),
        }),
      });
    } else if (tag === "where") {
      if (root.ty.k !== BOOL.k) throw new Invalid();
      result = input;
    } else if (tag === "expand") {
      result = expandedType((input as { of: Ty }).of, root.ty);
    } else {
      if (!isRowType(root.ty)) throw new Invalid();
      result = Object.freeze({ k: SET, of: root.ty });
    }
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    return { ok: true, operation: makeOperation(Object.freeze({ kind: tag, at, input, root, decls, result, right, second: undefined })) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/**
 * `["union", [A], [B]]` (docs/alg2/3-59-union.md, "Combine two relations"), after the declarations:
 * exact arity three, A then B resolved as relation operands, then exact equality of the two row
 * types under one allowance of MAX_CHECK_VISITS structural visits. The walk compares the full
 * structure, names included, even when both operands share one declaration or one checked tree. The
 * result keeps A's Set type. No expression, key, binder or mode exists, so a union checks no
 * occurrence and reads no value parameter.
 */
function checkUnion(b: Build, xm: ExpressionWork, decls: Declarations, item: unknown[]): CheckedOperation {
  const at = relationOperand(b, xm, decls, item[1]);
  const secondAt = relationOperand(b, xm, decls, item[2]);
  const input = decls.types[at]!;
  const other = decls.types[secondAt]!;
  const visits: Visits = { left: MAX_CHECK_VISITS };
  if (!walkEqual(b.m, (input as { of: Ty }).of, (other as { of: Ty }).of, visits)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "union", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: secondAt, input: other }),
  }));
}

/**
 * `["walk", [K], [A]]` (docs/alg2/3-61-reach.md, "Follow supplied edges", item 1), after the
 * declarations: exact arity three, K then A resolved as relation operands. Then K's row must be a
 * record whose only name is vertex, and A's a record whose only names are from and to, each name
 * compared as Text; then from and to are each compared with vertex's type T by a full structural
 * walk under one allowance of MAX_CHECK_VISITS, even when they share one checked tree. A tuple, an
 * extra or renamed field, or any type difference is invalid-program. The result keeps K's Set type.
 */
function checkWalk(b: Build, xm: ExpressionWork, decls: Declarations, item: unknown[]): CheckedOperation {
  const at = relationOperand(b, xm, decls, item[1]);
  const edgesAt = relationOperand(b, xm, decls, item[2]);
  const input = decls.types[at]!;
  const edges = decls.types[edgesAt]!;
  const seedRow = (input as { of: Ty }).of;
  const edgeRow = (edges as { of: Ty }).of;
  const named = (row: Ty, names: readonly string[]): readonly Ty[] => {
    if (row.k !== RECORD) throw new Invalid();
    const r = row as Extract<Ty, { k: typeof RECORD }>;
    if (r.names.length !== names.length) throw new Invalid();
    for (let i = 0; i < names.length; i += 1) if (compareText(b.m, r.names[i]!, names[i]!) !== 0) throw new Invalid();
    return r.types;
  };
  const vertex = named(seedRow, WALK_SEED_NAMES)[0]!;
  const ends = named(edgeRow, WALK_EDGE_NAMES);
  const visits: Visits = { left: MAX_CHECK_VISITS };
  if (!walkEqual(b.m, vertex, ends[0]!, visits)) throw new Invalid();
  if (!walkEqual(b.m, vertex, ends[1]!, visits)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "walk", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: edgesAt, input: edges }),
  }));
}
const WALK_SEED_NAMES: readonly string[] = Object.freeze(["vertex"]);
const WALK_EDGE_NAMES: readonly string[] = Object.freeze(["from", "to"]);

/**
 * Exact type equality without the identity shortcut of typeEqual: every node of the shorter
 * common structure is visited and charged as one type check, names compared, even when a and b
 * are one tree. Under a check's allowance, stop before the visit that would exceed it.
 */
function walkEqual(m: ValueWork, a: Ty, b: Ty, visits: Visits): boolean {
  if (visits.left === 0) throw new ExecutionLimit(`a check exceeds ${MAX_CHECK_VISITS} type-node visits`);
  visits.left--;
  ValueWork.typeCheck(m);
  if (a.k !== b.k) return false;
  switch (a.k) {
    case OPTION:
    case LIST:
    case SET:
      return walkEqual(m, (a as { of: Ty }).of, (b as { of: Ty }).of, visits);
    case RECORD: {
      const x = a as Extract<Ty, { k: typeof RECORD }>;
      const y = b as Extract<Ty, { k: typeof RECORD }>;
      if (x.names.length !== y.names.length) return false;
      for (let i = 0; i < x.names.length; i += 1) {
        if (compareText(m, x.names[i]!, y.names[i]!) !== 0) return false;
        if (!walkEqual(m, x.types[i]!, y.types[i]!, visits)) return false;
      }
      return true;
    }
    case TUPLE: {
      const x = (a as { types: readonly Ty[] }).types;
      const y = (b as { types: readonly Ty[] }).types;
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!walkEqual(m, x[i]!, y[i]!, visits)) return false;
      return true;
    }
    default:
      return true; // equal scalar or Target codes
  }
}

/**
 * The result type of expand for row type R and the type of its expression: Set({left R, value T})
 * for Option(T) or Set(T), and Set({left R, position Number, value T}) for List(T). The names are
 * in name order. R and T are shared, so a part they have in common counts on each appearance.
 * Any other expression type is invalid.
 */
function expandedType(row: Ty, selection: Ty): Ty {
  const k = selection.k;
  if (k !== OPTION && k !== SET && k !== LIST) throw new Invalid();
  const of = (selection as { of: Ty }).of;
  const names = k === LIST ? ["left", "position", "value"] : ["left", "value"];
  const types = k === LIST ? [row, NUMBER, of] : [row, of];
  return Object.freeze({ k: SET, of: Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) }) });
}

/** `[parameterName]` naming a relation parameter. `[instructionName, resultLabel]` is deferred. */
function relationOperand(b: Build, xm: ExpressionWork, decls: Declarations, operand: unknown): number {
  if (!Array.isArray(operand)) throw new Invalid();
  const length: number = operand.length;
  if (length === 2) {
    if (b.text(operand[0]) === "" || b.text(operand[1]) === "") throw new Invalid();
    throw new Unimplemented("an earlier-instruction operand is not implemented");
  }
  if (length !== 1) throw new Invalid();
  const name = b.text(operand[0]);
  if (name === "") throw new Invalid();
  const at = findName(b.m, decls.names, name, xm);
  // A value parameter never supplies a relation operand, even when its type is Set(R).
  if (at < 0 || decls.kinds[at] !== "relation") throw new Invalid();
  return at;
}

const operationRun = Symbol("operation run");
let makeRun: (ran: Ran) => OperationRun;
let openRun: (value: unknown) => Ran;
interface Ran {
  readonly op: Op;
  readonly operation: CheckedOperation;
  /** The caller's immutable Values in name order. */
  readonly values: readonly Value[];
  readonly input: readonly P[];
  readonly result: Value;
  readonly output: readonly P[];
  /** where and match: one outcome per (left) input position. */
  readonly decisions: readonly boolean[];
  /** where and match: the (left) input position of each result position. */
  readonly kept: readonly number[];
  /** project: the ascending input positions behind each result position. */
  readonly contributors: readonly (readonly number[])[];
  readonly resultNodes: number;
  /** match, join, attach, union and walk: the right input rows. */
  readonly right: readonly P[];
  /** match, join and attach: the key of each left position. */
  readonly leftKeys: readonly P[];
  /** match, join and attach: the key of each group, ascending. */
  readonly groupKeys: readonly P[];
  /** match, join and attach: every right position, ordered by key, then by position. Group g is
   * the slice from starts[g] to starts[g + 1]. */
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** match, join and attach: the group each left position requested, or -1 for a miss. For
   * a successful attach each hit names a group with exactly one right position. */
  readonly requests: readonly number[];
  /** join: the left and right input positions of each result position. */
  readonly pairLeft: readonly number[];
  readonly pairRight: readonly number[];
  /** expand: what the expression returned for each input position, None and empty included. */
  readonly selected: readonly P[];
  /** expand: m + 1 nondecreasing boundaries. Input position i produced the result positions from
   * bounds[i] up to but excluding bounds[i + 1]. */
  readonly bounds: readonly number[];
  /** expand: the input position of each result position. */
  readonly origins: readonly number[];
  /** union: the left and right input position behind each result position, or -1 for a side
   * that did not supply it. */
  readonly fromLeft: readonly number[];
  readonly fromRight: readonly number[];
  /** walk: its index and link tables. */
  readonly walk?: WalkTables;
}

/** The retained tables of one walk (docs/alg2/3-61-reach.md). Ids number the distinct vertices in
 * typed order. Position p < m is seed p's vertex; m + 2e and m + 2e + 1 are edge e's from and to. */
interface WalkTables {
  readonly m: number;
  readonly n: number;
  /** The id of each of the m + 2n vertex positions. */
  readonly ids: Int32Array;
  /** Per id its result position, or -1 when not reached. */
  readonly results: Int32Array;
  /** Per result position its seed position, or -1. */
  readonly seeds: Int32Array;
  /** Per result position j, its incoming edges are edges[starts[j]] up to edges[starts[j + 1]]. */
  readonly starts: Int32Array;
  readonly incoming: Int32Array;
  readonly vertices: number;
  /** Reads of the edge endpoint ids, by the run and by every later query. */
  readonly reads: { n: number };
}

/** One successful run: the checked operation, its bound inputs, its result and its row links. */
export class OperationRun {
  readonly #ran: Ran;
  private constructor(token: typeof operationRun, ran: Ran) {
    if (token !== operationRun) throw new TypeError("use runOperation to construct an OperationRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeRun = (ran) => new OperationRun(operationRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected an OperationRun from runOperation");
      }
      return (value as OperationRun).#ran;
    };
  }
  get operation(): CheckedOperation { return this.#ran.operation; }
  get kind(): OperationKind { return this.#ran.op.kind; }
  get mode(): MatchMode | undefined { return this.#ran.op.right?.mode; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The bound relation operand: the left operand of a match, join, attach or union. */
  get input(): Value { return this.#ran.values[this.#ran.op.at]!; }
  /** The bound right operand of a match, join, attach or union. On a self operation it is the left operand. */
  get rightInput(): Value | undefined {
    const right = this.#ran.op.right ?? this.#ran.op.second;
    return right === undefined ? undefined : this.#ran.values[right.at]!;
  }
  get inputSize(): number { return this.#ran.input.length; }
  /** Rows of the right operand of a match, join, attach or union, and zero otherwise. */
  get rightSize(): number { return this.#ran.right.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each distinct row's contents per appearance. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { op, values } = this.#ran;
    return presentBindings(op.decls.names, values);
  }
  /** The input row at a zero-based position of the bound (left) operand. */
  inputRow(position: number): Value {
    const { op, input } = this.#ran;
    return construct((op.input as { of: Ty }).of, at(input, position));
  }
  /** The right row of a match, join, attach or union at a zero-based position of the bound right operand. */
  rightRow(position: number): Value {
    const r = this.#ran;
    const right = r.op.right ?? r.op.second;
    if (right === undefined) throw new TypeError("not a match, join, attach or union run");
    return construct((right.input as { of: Ty }).of, at(r.right, position));
  }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { op, output } = this.#ran;
    return construct((op.result as { of: Ty }).of, at(output, position));
  }
  /** The typed key of the left row of a match, join or attach at a zero-based position, hit or miss. */
  leftKey(position: number): Value {
    const r = this.#matched();
    return construct(r.op.right!.root.ty, at(r.leftKeys, position));
  }
  /** The typed key that every right row of a group shares. */
  groupKey(id: number): Value {
    const r = this.#matched();
    return construct(r.op.right!.root.ty, at(r.groupKeys, id));
  }
  /** The right positions of one group, ascending, in a fresh array. Requested or not. */
  group(id: number): number[] {
    const r = this.#matched();
    at(r.groupKeys, id);
    return r.sorted.slice(r.starts[id]!, r.starts[id + 1]!);
  }
  /** The left and right input positions of one joined pair, without reading any other pair. */
  pairSources(position: number): [left: number, right: number] {
    const r = this.#ran;
    if (r.op.kind !== "join") throw new TypeError("not a join run");
    return [at(r.pairLeft, position), r.pairRight[position]!];
  }
  /** The left input position of one attached row, which is its own position, and the right input
   * position of its single match or null for a miss, without reading any other row. */
  attachmentSources(position: number): [left: number, right: number | null] {
    const r = this.#ran;
    if (r.op.kind !== "attach") throw new TypeError("not an attach run");
    at(r.output, position);
    return [position, attachedRight(r, r.requests[position]!)];
  }
  /** What an expand opens: an Option, a Set or a List. */
  get opens(): ExpansionKind | undefined { return opens(this.#ran.op); }
  /** The typed value the expand expression returned for one input position: an Option, a Set or
   * a List, None and empty collections included. The retained value, not a copy of its parts. */
  selection(position: number): Value {
    const r = this.#expanded();
    return construct(rootOf(r.op).ty, at(r.selected, position));
  }
  /** The half-open range [start, end) of result positions produced by this input. Empty for
   * None or an empty collection. Reads no other input's range. */
  expansionRange(position: number): [start: number, end: number] {
    const r = this.#expanded();
    at(r.selected, position);
    return [r.bounds[position]!, r.bounds[position + 1]!];
  }
  /** The input position of one result row and its zero-based position in that input's list, or
   * null for an Option or a Set. Reads no other row's link. */
  expansionSource(position: number): [input: number, position: number | null] {
    const r = this.#expanded();
    const input = at(r.origins, position);
    return [input, rootOf(r.op).ty.k === LIST ? position - r.bounds[input]! : null];
  }
  /**
   * The immediate contributors of one union row, left before right, each with its role and its
   * position in that role's own input: one or two entries, both even when one operand fills both
   * roles. Reads no other row's link and scans neither input. A fresh array.
   */
  unionSources(position: number): UnionSource[] {
    const r = this.#ran;
    if (r.op.kind !== "union") throw new TypeError("not a union run");
    at(r.output, position);
    return unionSourcesAt(r, position);
  }
  /** The result position of one seed position: a seed is always reached. Constant work. */
  walkSeed(position: number): number {
    const w = this.#walked();
    if (!Number.isSafeInteger(position) || position < 0 || position >= w.m) throw new RangeError("no such position");
    return w.results[w.ids[position]!]!;
  }
  /**
   * The seed position of one result position, or null, and every supplied edge into it whose
   * source was reached, in increasing edge position. Constant work plus the incoming count, read
   * from the stored incoming table: no edge is scanned. Fresh arrays.
   */
  walkSources(position: number): WalkSources {
    const w = this.#walked();
    at(this.#ran.output, position);
    return walkSourcesAt(w, position);
  }
  /** The source and destination result positions of one edge position when its source was
   * reached, or null otherwise, even when its destination was reached. Constant work. */
  walkEdge(position: number): [source: number, destination: number] | null {
    const w = this.#walked();
    if (!Number.isSafeInteger(position) || position < 0 || position >= w.n) throw new RangeError("no such position");
    return walkEdgeAt(w, position);
  }
  /** Counts of the storage a walk keeps beside its result. */
  walkStorage(): WalkStorage {
    const w = this.#walked();
    return {
      positions: w.ids.length, vertices: w.vertices, reached: this.#ran.output.length, incoming: w.incoming.length, reads: w.reads.n,
    };
  }
  /** Counts of the retained match, join or attach storage. */
  storage(): MatchStorage {
    const r = this.#matched();
    let references = 0;
    for (const g of r.requests) if (g >= 0) references += 1;
    return { requests: r.requests.length, references, groups: r.groupKeys.length, positions: r.sorted.length };
  }
  links(): OperationLinks {
    const r = this.#ran;
    if (r.op.kind === "where") return { kind: "where", decisions: [...r.decisions], kept: [...r.kept] };
    if (r.op.kind === "project") return { kind: "project", contributors: r.contributors.map((group) => [...group]) };
    if (r.op.kind === "expand") {
      const list = rootOf(r.op).ty.k === LIST;
      return {
        kind: "expand",
        opens: opens(r.op)!,
        ranges: r.selected.map((_, i) => [r.bounds[i]!, r.bounds[i + 1]!]),
        sources: r.origins.map((i, j) => [i, list ? j - r.bounds[i]! : null]),
      };
    }
    if (r.op.kind === "union") return { kind: "union", sources: r.output.map((_, j) => unionSourcesAt(r, j)) };
    if (r.op.kind === "walk") {
      const w = r.walk!;
      const seeds: number[] = [];
      for (let i = 0; i < w.m; i += 1) seeds.push(w.results[w.ids[i]!]!);
      const sources: { seed: number | null; edges: number[] }[] = [];
      for (let j = 0; j < r.output.length; j += 1) sources.push(walkSourcesAt(w, j));
      const edges: ([number, number] | null)[] = [];
      for (let e = 0; e < w.n; e += 1) edges.push(walkEdgeAt(w, e));
      return { kind: "walk", seeds, sources, edges };
    }
    const groups = r.requests.map((g) => (g < 0 ? null : g));
    if (r.op.kind === "join") {
      return { kind: "join", groups, pairs: r.pairLeft.map((i, j) => [i, r.pairRight[j]!] as [number, number]) };
    }
    if (r.op.kind === "attach") {
      return { kind: "attach", groups, attached: r.requests.map((g, j) => [j, attachedRight(r, g)]) };
    }
    return {
      kind: "match",
      mode: r.op.right!.mode!,
      decisions: [...r.decisions],
      kept: [...r.kept],
      groups,
    };
  }
  #matched(): Ran {
    if (this.#ran.op.right === undefined) throw new TypeError("not a match, join or attach run");
    return this.#ran;
  }
  #expanded(): Ran {
    if (this.#ran.op.kind !== "expand") throw new TypeError("not an expand run");
    return this.#ran;
  }
  #walked(): WalkTables {
    if (this.#ran.op.kind !== "walk") throw new TypeError("not a walk run");
    return this.#ran.walk!;
  }
}

/** Result position j's seed and incoming edges, read from the stored tables. */
function walkSourcesAt(w: WalkTables, j: number): WalkSources {
  const s = w.seeds[j]!;
  const edges: number[] = [];
  for (let k = w.starts[j]!; k < w.starts[j + 1]!; k += 1) edges.push(w.incoming[k]!);
  return { seed: s < 0 ? null : s, edges };
}

/** Edge e's two result positions when its source was reached: two reads of the endpoint ids. */
function walkEdgeAt(w: WalkTables, e: number): [number, number] | null {
  w.reads.n += 2;
  const source = w.results[w.ids[w.m + 2 * e]!]!;
  const destination = w.results[w.ids[w.m + 2 * e + 1]!]!;
  return source < 0 ? null : [source, destination];
}

/** The one or two contributors of union row j from its two stored links: constant work. */
function unionSourcesAt(r: Ran, j: number): UnionSource[] {
  const out: UnionSource[] = [];
  const left = r.fromLeft[j]!;
  const right = r.fromRight[j]!;
  if (left >= 0) out.push(["left", left]);
  if (right >= 0) out.push(["right", right]);
  return out;
}
// ---------------------------------------------------------------------------------------------
// Follow the item: docs/alg2/3-52-collection-items.md, "Follow the item", extended to every root of
// one operation by docs/alg2/3-53-panel-items.md, "One expression on one input".
//
// inspectItems takes one successful project or expand run, landed in a program or a Basis
// calculation or run alone, and one input position. It derives the local links of every List and
// Set constructor that the run's checked expression reached on that input: one bounded evaluation
// of that input alone, under fresh step, component and arithmetic allowances and the caller's meter
// or a fresh one, with the run's own bound arguments. It reads no table, store, original syntax or
// other input, and never reruns the relation or a program. A constructor in an unchosen arm stays
// listed but unreached; an evaluated empty one is reached with no elements. Each site is named by
// its array path from the expression root (11 §2), so equal siblings and nested sites stay apart,
// and its jth item sits at [...path, 2, j]. Positions are zero-based. A List links each item to its
// own position. A Set links each written item to its result element, and each element to its item
// positions in ascending order. Once prepared, each accessor works in constant time plus what it
// returns, in fresh arrays and Values.
//
// Slice 3.53 opens the other roots the same way, each with its own typed accessor, and leaves
// inspectItems as it was, refusal of every other operation kind included:
//
//   inspectValues      a values run, one written expression position, with no current row;
//   inspectPredicate   a where run, one input position, rejected rows included;
//   inspectKey         a match, join or attach run, the left or right role and a position in that
//                      role's own input, misses and right rows nobody looked up included;
//   inspectGrouping    a summarize run, one position in A, unrequested keys included;
//   inspectReducer     a summarize run, a position in A and a reducer ordinal in declaration order:
//                      the value of a collect, list, sum or mean;
//   inspectOrder       the same and an order term position: a written term of a list or first.
//
// Each preparation evaluates the selected expression once on the selected row (or on none for
// values) with that run's own bound arguments, holes of a sparse calculation left as holes, under
// fresh 3.52 allowances: MAX_OPERATION_STEPS occurrences, MAX_OPERATION_COMPONENTS comparison
// components and MAX_ARITHMETIC_UNITS arithmetic units, whatever the meter has counted. The
// meter, fresh or the caller's own ExpressionWork, accumulates the executed occurrences,
// constructed nodes, comparisons and arithmetic of that one evaluation, repeated items included.
// No sibling expression runs, no other row is read and no run or calculation charge changes.
//
// A reducer sees only the rows of a requested group (07 §4). Every coordinate is validated first:
// the position in A, then the reducer ordinal, then its kind, then the order term position. A
// valid value or order coordinate on a row whose key no request names returns null with no
// evaluation and no charge. A summary with reducers other than count marks the input positions
// of each requested group while forming the result, at most |A| visits outside the meters
// (see SummaryRun.inspectionStorage). Even the first query decides membership with one read.
// No query scans a group, sorts, searches by value or forms a matrix of positions by requests,
// reducers or terms.
//
// Storage outside the counters: per preparation the trace of each reached constructor (its
// payload, already counted as constructed nodes, and three Int32Arrays of at most its written
// items plus one), one frozen site record per constructor of the selected tree with its path
// step, which shares the parent's prefix, and a parameter array of one entry per declaration;
// per summary with non-count reducers, one byte per position of A plus the visit count.
//
// Slice 3.54 (docs/alg2/3-54-call-items.md) opens one value argument of one entered call in its
// caller: runArgumentItems of ./program.ts on a run and calculationArgumentItems of
// ./calculation.ts on a calculation, both through prepareArgumentItems below. The inspection names
// the operation "call", the root "argument", the argument's position in the imported parameter
// sequence (relation arguments counted), its formal name, and the parent instance and call
// instruction in the numbering of that run or calculation. The written expression at [2, j, 2] of
// the call operation is evaluated once with no current row on the caller's own bound value
// parameters, under the call argument rules rather than an operation's: no step or comparison
// allowance of an operation, fresh arithmetic and one MAX_SET_COMPONENTS allowance shared by
// all Sets in that argument. Ordinary comparisons draw on no allowance and are reported on
// ExpressionWork.values, exactly as when the call ran; the checked tree (at most 65,536 nodes, no
// loop) bounds the executed occurrences. Nothing else is read: no relation argument, row, sibling
// argument, child, other instance, host or route. A copy (a parameter reference) has no
// constructor site; follow it with the existing instance, port, expression and operand links.
// Storage outside the counters: the 3.53 trace and site records of the argument's own tree, the
// parameter array and one Map entry per value declaration of the caller (its name to its bound
// Value), built per preparation.
//
// Slice 3.55 (docs/alg2/3-55-rule-items.md) opens the evaluations inside a correction rule through
// the same sealed ItemInspection, operation "rule": judgmentTestItems and judgmentSiteItems below
// on a RuleJudgment, calculationTestItems and calculationSiteItems of ./calculation.ts on a
// calculated pair. See "Which check failed?" after judgmentRule for roots, coordinates, errors,
// work and storage.

/** One constructor site of the checked expression, in preorder. */
export interface ItemSiteFields {
  /** The array path from the expression root, a fresh array. */
  readonly path: number[];
  readonly kind: "list" | "set";
  /** Written items. */
  readonly items: number;
  /** Whether the inspected evaluation ran this constructor. */
  readonly reached: boolean;
  /** Result elements, or null when unreached. A List has one per item. */
  readonly elements: number | null;
}

/** One step of a site's path: the steps from its parent's node, and that parent. */
interface PathStep {
  readonly up: PathStep | null;
  readonly steps: readonly number[];
}
interface ItemSite {
  readonly node: Node;
  readonly at: PathStep;
  readonly traced: Traced | undefined;
}
/** The root of an inspection: the selected expression of its operation, or for a correction rule of
 * slice 3.55 its outer "test" or a site's key "E", key "F" or "predicate". */
export type ItemRoot =
  | "expression" | "values" | "predicate" | "left" | "right" | "grouping" | "value" | "order" | "argument" | "test" | "E" | "F";
/** The run kinds an inspection names: an operation, a call of slice 3.54 or a correction rule of slice 3.55. */
export type InspectedKind = "project" | "expand" | "values" | "where" | "match" | "join" | "attach" | "summarize" | "call" | "rule";
/** Where a rule inspection was opened (docs/alg2/3-55-rule-items.md). */
interface RulePlace {
  readonly test: number;
  /** The site among all four kinds of the test in tree order and its kind, or null for the outer test. */
  readonly site: number | null;
  readonly form: SiteKind | null;
  /** The row coordinates in the order of the brief's table: [m], [i], [], [j] or [i, j]. */
  readonly coordinates: readonly number[];
  /** On a calculation, the correction and pair in the numbering of calculationPair; null on a judgment. */
  readonly correction: number | null;
  readonly pair: number | null;
}
interface Inspected<K extends InspectedKind> {
  readonly kind: K;
  readonly root: ItemRoot;
  readonly position: number;
  readonly reducer: number | null;
  readonly term: number | null;
  /** A call argument's parent instance, call instruction and formal name; otherwise null. A rule
   * inspection of a calculation names its correction's instance and instruction here. */
  readonly instance: number | null;
  readonly instruction: number | null;
  readonly name: string | null;
  readonly rule: RulePlace | null;
  readonly sites: readonly ItemSite[];
}

const itemInspection = Symbol("item inspection");
let makeInspection: <K extends InspectedKind>(state: Inspected<K>) => ItemInspection<K>;

/** The local item links of one selected expression at one position. Sealed and immutable. */
export class ItemInspection<K extends InspectedKind = InspectedKind> {
  readonly #state: Inspected<K>;
  private constructor(token: typeof itemInspection, state: Inspected<K>) {
    if (token !== itemInspection) throw new TypeError("use an item inspection function to construct an ItemInspection");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    makeInspection = (state) => new ItemInspection(itemInspection, state);
  }
  /** The kind of the inspected run. */
  get operation(): K { return this.#state.kind; }
  /** The selected root: "expression" for the project or expand of inspectItems, "values" for one
   * written expression, "predicate" for a where, "left" or "right" for a key, and "grouping",
   * "value" or "order" for a summary, "argument" for a call, or "test", "E", "F" or "predicate" for a rule. */
  get root(): ItemRoot { return this.#state.root; }
  /** The inspected position: the input position, the position in that role's input for a key, the
   * written expression position for values, the position in A for a summary, the formal parameter
   * position for a call or the test position for a rule. */
  get position(): number { return this.#state.position; }
  /** The reducer ordinal in declaration order of a value or order root, otherwise null. */
  get reducer(): number | null { return this.#state.reducer; }
  /** The written order term position of an order root, otherwise null. */
  get term(): number | null { return this.#state.term; }
  /** The caller of an argument or the instance of a calculated correction, otherwise null. */
  get instance(): number | null { return this.#state.instance; }
  /** The call or calculated correction instruction within that instance, otherwise null. */
  get instruction(): number | null { return this.#state.instruction; }
  /** The formal parameter name of an argument root; otherwise null. */
  get name(): string | null { return this.#state.name; }
  /** The test of a rule inspection (docs/alg2/3-55-rule-items.md); otherwise null. */
  get test(): number | null { return this.#state.rule === null ? null : this.#state.rule.test; }
  /** The site of a rule inspection among all four kinds of its test in tree order; null for the outer
   * test and outside a rule. */
  get ruleSite(): number | null { return this.#state.rule === null ? null : this.#state.rule.site; }
  /** The kind of that site; null for the outer test and outside a rule. */
  get form(): SiteKind | null { return this.#state.rule === null ? null : this.#state.rule.form; }
  /** The row coordinates of a rule inspection, a fresh array: [m] for a matching predicate, [i] for
   * a pointer predicate or a correlate E, [] for the outer test or an exists E, [j] for a key F or an
   * exists predicate and [i, j] for a correlate predicate. Empty outside a rule. */
  coordinates(): number[] { return this.#state.rule === null ? [] : [...this.#state.rule.coordinates]; }
  /** The correction and pair of a rule inspection of a calculation; null on a judgment and outside a rule. */
  get correction(): number | null { return this.#state.rule === null ? null : this.#state.rule.correction; }
  get pair(): number | null { return this.#state.rule === null ? null : this.#state.rule.pair; }
  /** Constructor sites of the checked expression, reached or not. */
  get count(): number { return this.#state.sites.length; }
  site(i: number): ItemSiteFields {
    const s = at(this.#state.sites, i);
    const path: number[] = [];
    for (let p: PathStep | null = s.at; p !== null; p = p.up) for (let k = p.steps.length - 1; k >= 0; k -= 1) path.push(p.steps[k]!);
    path.reverse();
    return {
      path, kind: s.node.op === X_LIST ? "list" : "set", items: s.node.kids.length, reached: s.traced !== undefined,
      elements: s.traced === undefined ? null : s.traced.payload.length,
    };
  }
  /** The collection a reached site constructed, or null when unreached. */
  collection(i: number): Value | null {
    const s = at(this.#state.sites, i);
    return s.traced === undefined ? null : construct(s.node.ty, s.traced.payload);
  }
  /** The result element position of one written item of a reached site. */
  element(i: number, item: number): number {
    const { elementOf } = this.#traced(i);
    return elementOf[position(item, elementOf.length)]!;
  }
  /** The result element position of each written item in written order, a fresh array. */
  elements(i: number): number[] {
    return Array.from(this.#traced(i).elementOf);
  }
  /** The ascending written item positions of one result element of a reached site, a fresh array. */
  items(i: number, element: number): number[] {
    const t = this.#traced(i);
    const e = position(element, t.payload.length);
    return Array.from(t.positions.subarray(t.starts[e]!, t.starts[e + 1]!));
  }
  #traced(i: number): Traced {
    const t = at(this.#state.sites, i).traced;
    if (t === undefined) throw new RangeError("that constructor was not reached");
    return t;
  }
}

function position(x: unknown, length: number): number {
  if (!isPosition(x) || x >= length) throw new RangeError("no item or element at that position");
  return x;
}

/** The array steps from a node to each of its operands (11 §2), in operand order. */
function operandSteps(n: Node): readonly (readonly number[])[] {
  const k = n.kids.length;
  switch (n.op) {
    case X_RECORD:
      return n.kids.map((_, i) => (n.ty.k === RECORD ? [1, i, 1] : [1, i]));
    case X_LIST:
    case X_SET:
      return n.kids.map((_, j) => [2, j]);
    case X_INJECT:
    case X_IS:
    case X_EXTRACT:
      return [[2]];
    case X_CASE:
      return [[1], [2], [4]];
    default:
      // field, not and some take [1]; comparisons, member, and, or, arithmetic and elapsed [1], [2];
      // if [1], [2], [3]. Leaves have none.
      return Array.from({ length: k }, (_, i) => [i + 1]);
  }
}

/**
 * The item links of one input position of a project or expand run (see above). A forged or
 * proxied run, another operation kind or a meter that is not an ExpressionWork throws TypeError;
 * a position outside the run's input throws RangeError. A local limit throws ExecutionLimit.
 */
export function inspectItems(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"project" | "expand"> {
  const r = openRun(run);
  const op = r.op;
  if (op.kind !== "project" && op.kind !== "expand") throw new TypeError("item inspection needs a project or expand run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems(op.kind, "expression", input, null, null, rootOf(op), row, r.values, meter);
}

/** The meter of an inspection: a TypeError for anything but an ExpressionWork. */
function inspectionMeter(meter: ExpressionWork): void {
  // Check the private field even on a miss, where no evaluation will touch the meter.
  ExpressionWork.valueMeter(meter);
}

/**
 * One preparation (see the comment above ItemSiteFields): one evaluation of root on row, or with
 * no current row for values, under fresh allowances and the given meter, with the run's own
 * bound arguments. A sparse calculation's unbound declaration stays a hole: evaluation never
 * reads it. Then one preorder walk of root's own tree lists its constructor sites.
 */
function prepareItems<K extends InspectedKind>(
  kind: K, rootKind: ItemRoot, position: number, reducer: number | null, term: number | null,
  root: Node, row: P | undefined, values: readonly Value[], meter: ExpressionWork,
): ItemInspection<K> {
  const params: P[] = new Array(values.length);
  for (let i = 0; i < params.length; i += 1) params[i] = Object.hasOwn(values, i) ? open(values[i]).payload : NONE;
  const budget = freshBudget();
  const trace = new Map<Node, Traced>();
  evaluate({ row, params, locals: [], xm: meter, budget, arithmetic: budget, trace }, root);
  return inspectionOf(kind, rootKind, position, reducer, term, null, root, trace);
}

/** One preorder walk of root's own tree: its constructor sites, reached or not, sealed. */
function inspectionOf<K extends InspectedKind>(
  kind: K, rootKind: ItemRoot, position: number, reducer: number | null, term: number | null,
  call: { readonly instance: number; readonly instruction: number; readonly name: string | null } | null,
  root: Node, trace: ReadonlyMap<Node, Traced>, rule: RulePlace | null = null,
): ItemInspection<K> {
  const sites: ItemSite[] = [];
  const stack: { node: Node; at: PathStep }[] = [{ node: root, at: { up: null, steps: [] } }];
  while (stack.length > 0) {
    const { node, at: step } = stack.pop()!;
    if (node.op === X_LIST || node.op === X_SET) sites.push(Object.freeze({ node, at: step, traced: trace.get(node) }));
    const steps = operandSteps(node);
    for (let i = node.kids.length - 1; i >= 0; i -= 1) stack.push({ node: node.kids[i]!, at: { up: step, steps: steps[i]! } });
  }
  return makeInspection(Object.freeze({
    kind, root: rootKind, position, reducer, term,
    instance: call === null ? null : call.instance, instruction: call === null ? null : call.instruction, name: call === null ? null : call.name,
    rule, sites: Object.freeze(sites),
  }));
}

/**
 * One value argument of one entered call (docs/alg2/3-54-call-items.md, "One argument in its
 * caller"), for ./internal/program.ts and ./internal/calculation.ts alone: its checked expression,
 * evaluated once with no current row on the caller's own bound value parameters, by name, under the
 * call argument rules: no operation allowance, fresh arithmetic and one fresh allowance of
 * MAX_SET_COMPONENTS comparison components shared by every Set constructor of this argument.
 * Ordinary comparisons draw on no allowance, as in the call itself. A parameter the caller left
 * unbound (a sparse calculation root) stays a hole: the checked argument never reads it. The meter
 * counts the evaluation; nothing else changes. `bound` gives the caller's Value of a parameter name,
 * or undefined for a hole.
 */
export function prepareArgumentItems(
  key: unknown, expression: CheckedExpression, bound: (name: string) => Value | undefined, meter: ExpressionWork,
  call: { readonly instance: number; readonly instruction: number; readonly argument: number; readonly name: string },
): ItemInspection<"call"> {
  if (!isProgramArgumentKey(key)) requireCalculationKey(key);
  const { root, decls } = openExpression(expression);
  // The checked declarations are the caller's value parameters in name order.
  const params: P[] = new Array(decls.names.length);
  for (let i = 0; i < params.length; i += 1) {
    const v = bound(decls.names[i]!);
    params[i] = v === undefined ? NONE : open(v).payload;
  }
  const trace = new Map<Node, Traced>();
  evaluate({
    row: undefined, params, locals: [], xm: meter, budget: undefined, arithmetic: freshArithmetic(),
    sets: { components: MAX_SET_COMPONENTS, sets: true }, trace,
  }, root);
  return inspectionOf("call", "argument", call.argument, null, null, call, root, trace);
}

/**
 * The item links of one written expression of a values run (docs/alg2/3-53-panel-items.md), by
 * its zero-based position in the sequence: each copy behind a coalesced row is its own
 * expression. No current row. A forged or proxied run, another run or a meter that is not an
 * ExpressionWork throws TypeError; a position outside the sequence throws RangeError. A local
 * limit throws ExecutionLimit.
 */
export function inspectValues(run: ValuesRun, expression: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"values"> {
  const r = openValuesRun(run);
  inspectionMeter(meter);
  const root = at(r.vals.roots, expression);
  return prepareItems("values", "values", expression, null, null, root, undefined, r.bound, meter);
}

/**
 * The item links of the predicate of a where run on one input position, a rejected row included
 * (docs/alg2/3-53-panel-items.md). A forged or proxied run, another operation kind or a bad meter
 * throws TypeError; a position outside the input throws RangeError.
 */
export function inspectPredicate(run: OperationRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"where"> {
  const r = openRun(run);
  if (r.op.kind !== "where") throw new TypeError("predicate inspection needs a where run");
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("where", "predicate", input, null, null, rootOf(r.op), row, r.values, meter);
}

/**
 * The item links of one key of a match, join or attach run (docs/alg2/3-53-panel-items.md): the
 * left key E on a position of the left input, or the right key F on a position of the right
 * input, hit, miss or a right row nobody looked up. On a self operation both roles read the same
 * relation; the role still selects the expression. A forged or proxied run, another operation
 * kind, a role other than "left" or "right" or a bad meter throws TypeError, in that order; a
 * position outside that role's input throws RangeError.
 */
export function inspectKey(run: OperationRun, role: "left" | "right", position: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"match" | "join" | "attach"> {
  const r = openRun(run);
  const right = r.op.right;
  if (right === undefined || (r.op.kind !== "match" && r.op.kind !== "join" && r.op.kind !== "attach")) {
    throw new TypeError("key inspection needs a match, join or attach run");
  }
  if (role !== "left" && role !== "right") throw new TypeError("the role must be left or right");
  inspectionMeter(meter);
  const row = at(role === "left" ? r.input : r.right, position);
  return prepareItems(r.op.kind, role, position, null, null, role === "left" ? rootOf(r.op) : right.root, row, r.values, meter);
}

/**
 * The item links of the grouping expression of a summarize run on one position in A, requested
 * or not (docs/alg2/3-53-panel-items.md). A forged or proxied run or a bad meter throws TypeError;
 * a position outside A throws RangeError.
 */
export function inspectGrouping(run: SummaryRun, input: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"summarize"> {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  return prepareItems("summarize", "grouping", input, null, null, r.summ.root, row, r.bound, meter);
}

/**
 * The item links of the value V of one collect, list, sum or mean on one position in A
 * (docs/alg2/3-53-panel-items.md). Checked in order: the run and the meter (TypeError), the
 * position in A (RangeError), the reducer ordinal in declaration order (RangeError), its kind
 * (TypeError for count or first). On a row of A whose key no request names, null, with no
 * evaluation: no reducer saw that row.
 */
export function inspectReducer(run: SummaryRun, input: number, reducer: number, meter: ExpressionWork = new ExpressionWork()): ItemInspection<"summarize"> | null {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  const tags = r.summ.tags;
  if (!isPosition(reducer) || reducer >= tags.length) throw new RangeError("no reducer at that position");
  const term = r.summ.terms[reducer];
  if (term === undefined) throw new TypeError(`a ${tags[reducer]} reducer has no value expression`);
  if (r.membership[input] !== 1) return null;
  return prepareItems("summarize", "value", input, reducer, null, term, row, r.bound, meter);
}

/**
 * The item links of one written order term of a list or first on one position in A
 * (docs/alg2/3-53-panel-items.md). Checked in order: the run and the meter (TypeError), the
 * position in A (RangeError), the reducer ordinal (RangeError), its kind (TypeError for count,
 * sum, mean or collect), the term position in written order (RangeError, every term of an empty
 * order included). Then, on a row of A whose key no request names, null with no evaluation.
 */
export function inspectOrder(
  run: SummaryRun, input: number, reducer: number, term: number, meter: ExpressionWork = new ExpressionWork(),
): ItemInspection<"summarize"> | null {
  const r = openSummaryRun(run);
  inspectionMeter(meter);
  const row = at(r.input, input);
  const tags = r.summ.tags;
  if (!isPosition(reducer) || reducer >= tags.length) throw new RangeError("no reducer at that position");
  const order = r.summ.orders[reducer];
  if (order === undefined) throw new TypeError(`a ${tags[reducer]} reducer has no order`);
  if (!isPosition(term) || term >= order.length) throw new RangeError("no order term at that position");
  if (r.membership[input] !== 1) return null;
  return prepareItems("summarize", "order", input, reducer, term, order[term]!.node, row, r.bound, meter);
}

/** Resolve a checked singleton group to its original right position, or a miss to null. */
function attachedRight(index: Keyed, group: number): number | null {
  return group < 0 ? null : index.sorted[index.starts[group]!]!;
}
function at<T>(rows: readonly T[], position: unknown): T {
  if (!isPosition(position) || position >= rows.length) throw new RangeError("no row at that position");
  return rows[position]!;
}

/**
 * Runs a checked where, project, match, join, attach, expand or union operation
 * (docs/alg2/3-5-filter-project.md, 3-6-match.md, 3-7-join.md, 3-8-attach.md and 3-10-expand.md). Every
 * binding is read once and checked against its whole declared type before any row is
 * evaluated, exactly as for runExpression with no current row: a fault gives invalid-binding.
 * Each expression runs once per distinct row of its operand in the value order. where keeps
 * each true row. project orders the results by the entire record with a stable merge sort and
 * coalesces equal rows, keeping every contributor. match evaluates E on every left row, then F on
 * every right row, even when the other side is empty. It sorts the right positions by key with
 * the same merge sort, groups equal keys and finds each left key's group by binary search. It
 * keeps a left row when its group is nonempty for present, or empty for absent. join groups and
 * finds each group as match does, bounds the size of the whole result from the stored sizes of
 * the left rows and groups before it forms any pair, then emits every pair once. attach looks up
 * each left key in left order and refuses `ambiguous` at the first requested group of two or more
 * right rows; only after every request has passed does it size the whole result and form one row
 * per left position, Some of the single right row or None. expand evaluates E once per input row,
 * retains each selection and adds its contribution to the result size before the next row runs;
 * only once the whole result fits does it form one row per Some, Set element or list position, in
 * input order and then Set order or ascending position. union merges its two inputs as the module
 * comment above checkOperation describes (docs/alg2/3-59-union.md). The run has three
 * fresh allowances, MAX_OPERATION_STEPS executed occurrences, MAX_OPERATION_COMPONENTS
 * comparison components and MAX_ARITHMETIC_UNITS arithmetic units, whatever the meter has
 * already counted, shared by both sides, every row and all grouping and lookup. Each constructed
 * row and the result Set keep the combined 65,536-node limit. A stop throws ExecutionLimit with
 * no partial answer or links. Host errors propagate.
 */
export function runOperation(
  operation: CheckedOperation,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunOperationResult {
  return runProgramOperation(operation, bindings, meter, undefined);
}

function runProgramOperation(
  operation: CheckedOperation,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunOperationResult {
  const op = openOperation(operation);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, op.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(op.decls.names.length);
  // Union and walk have no expression roots and read no value parameters.
  const reads = !sparse ? undefined : op.root === null ? [] : op.right === undefined ? [op.root] : [op.root, op.right.root];
  const params = placeBindings(vm, meter, op.decls, supplied, values, reads);
  if (params === undefined) return refused;
  const input = params[op.at] as readonly P[];
  // Only join, attach and expand of a program draw on the run's shared result allowance
  // (docs/alg2/3-60-unique.md, "Work and stops").
  const shared = program !== undefined && (op.kind === "join" || op.kind === "attach" || op.kind === "expand") ? program : undefined;
  const ceiling = nodeCeiling(shared);
  // The Set itself needs a payload node, even when there are no rows to add.
  sizeLimit(typeNodes(op.result) + 1, ceiling, shared);
  const budget = freshBudget(program, ceiling);
  let ran: Produced;
  if (op.kind === "walk") {
    ran = walk(op, input, params[op.second!.at] as readonly P[], meter, budget);
  } else if (op.second !== undefined) {
    ran = union(op, input, params[op.second.at] as readonly P[], meter, budget);
  } else if (op.right !== undefined) {
    const execute = op.kind === "join" ? join : op.kind === "attach" ? attach : match;
    const right = params[op.right.at] as readonly P[];
    const result = execute(op, op.right, params, input, right, meter, budget);
    if (result === AMBIGUOUS) return { ok: false, reason: "ambiguous" };
    ran = result;
  } else {
    const execute = op.kind === "where" ? where : op.kind === "expand" ? expand : project;
    ran = execute(op, params, input, meter, budget);
  }
  // Charged only once the instruction completes; a stop above leaves the allowance unchanged.
  if (shared !== undefined) shared.nodes -= ran.resultNodes;
  return {
    ok: true,
    run: makeRun(Object.freeze({ ...ran, op, operation, values: Object.freeze(values), input })),
  };
}

type Produced = Omit<Ran, "op" | "operation" | "values" | "input">;
type Links = Omit<Produced, "result" | "output" | "resultNodes">;
const NO_MATCH = Object.freeze({
  right: Object.freeze([]),
  leftKeys: Object.freeze([]),
  groupKeys: Object.freeze([]),
  sorted: Object.freeze([]),
  starts: Object.freeze([]),
  requests: Object.freeze([]),
  pairLeft: Object.freeze([]),
  pairRight: Object.freeze([]),
});
const NO_PAIRS = Object.freeze({ pairLeft: Object.freeze([]), pairRight: Object.freeze([]) });
const NO_EXPANSION = Object.freeze({ selected: Object.freeze([]), bounds: Object.freeze([]), origins: Object.freeze([]) });
const NO_UNION = Object.freeze({ fromLeft: Object.freeze([]), fromRight: Object.freeze([]) });

function rowEnv(params: readonly P[], row: P, xm: ExpressionWork, budget: RunBudget): Env {
  return { row, params, locals: [], xm, budget, arithmetic: budget };
}

function resultLimit(total: number): void {
  if (total > MAX_NODES) throw new ExecutionLimit(`a result set exceeds ${MAX_NODES} expanded nodes`);
}

function where(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rowTy = (op.input as { of: Ty }).of;
  const decisions: boolean[] = [];
  const kept: number[] = [];
  const output: P[] = [];
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < input.length; i += 1) {
    const keep = evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op)) === true;
    decisions.push(keep);
    if (!keep) continue;
    total += payloadNodes(rowTy, input[i]!);
    resultLimit(total);
    kept.push(i);
    output.push(input[i]!);
  }
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    ...NO_UNION,
    decisions: Object.freeze(decisions),
    kept: Object.freeze(kept),
    contributors: [],
  });
}

function project(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rows: P[] = [];
  for (let i = 0; i < input.length; i += 1) rows.push(evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op)));
  const { output, contributors, total } = coalesce(rootOf(op).ty, op.result, rows, xm, budget);
  return finish(op, output, total, { ...NO_MATCH, ...NO_EXPANSION,
    ...NO_UNION, decisions: [], kept: [], contributors });
}

/**
 * Order evaluated rows by the whole row with a stable merge sort and coalesce equal rows, keeping
 * every contributing position in ascending order: at most m⌈log2 m⌉ comparisons to sort and
 * m − 1 to coalesce. The result total counts the result type, one Set node and each distinct row
 * once per appearance in the Set. A row equal to an earlier one adds a contributor and no nodes.
 * project and values share it.
 */
function coalesce(
  rowTy: Ty,
  result: Ty,
  rows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): { output: P[]; contributors: readonly (readonly number[])[]; total: number } {
  const vm = ExpressionWork.valueMeter(xm);
  const order = mergeSort(rows.map((_, i) => i), (i, j) => element(vm, rowTy, rows[i]!, rows[j]!, budget));
  const output: P[] = [];
  const contributors: number[][] = [];
  let total = typeNodes(result) + 1;
  for (const i of order) {
    const last = output.length - 1;
    if (last >= 0 && element(vm, rowTy, output[last]!, rows[i]!, budget) === 0) {
      contributors[last]!.push(i);
      continue;
    }
    total += payloadNodes(rowTy, rows[i]!);
    resultLimit(total);
    output.push(rows[i]!);
    contributors.push([i]);
  }
  return { output, contributors: Object.freeze(contributors.map((group) => Object.freeze(group))), total };
}

/** Groups of equal keys for match, join, attach and summarize. */
interface KeyGroups {
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
}

interface Keyed extends KeyGroups {
  readonly leftKeys: readonly P[];
}

/**
 * docs/alg2/3-6-match.md, "Check and run". With m left and n right rows: m + n key evaluations,
 * every left key before any right key; at most n⌈log2 n⌉ comparisons to sort the right keys and
 * n − 1 to group them. Then the caller finds each left key's group, at most ⌈log2(g + 1)⌉
 * comparisons among g. One reference per left row and one stored position per right row.
 */
function keyed(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Keyed {
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const leftKeys: P[] = [];
  for (let i = 0; i < left.length; i += 1) leftKeys.push(evaluate(rowEnv(params, left[i]!, xm, budget), rootOf(op)));
  const rightKeys: P[] = [];
  for (let j = 0; j < rightRows.length; j += 1) {
    rightKeys.push(evaluate(rowEnv(params, rightRows[j]!, xm, budget), right.root));
  }
  return { leftKeys: Object.freeze(leftKeys), ...groupPositions(vm, keyTy, rightKeys, budget) };
}

/** One index for keyed operations and summaries. Group g occupies sorted[starts[g]..starts[g+1]). */
function groupPositions(vm: ValueWork, keyTy: Ty, keys: readonly P[], budget: RunBudget, count?: () => void): KeyGroups {
  // Stable, so each group lists its input positions in ascending order.
  const sorted = mergeSort(keys.map((_, j) => j), (i, j) => {
    count?.();
    return element(vm, keyTy, keys[i]!, keys[j]!, budget);
  });
  const groupKeys: P[] = [];
  const starts: number[] = [];
  for (let s = 0; s < sorted.length; s += 1) {
    const k = keys[sorted[s]!]!;
    const last = groupKeys.length - 1;
    if (last >= 0) count?.();
    if (last >= 0 && element(vm, keyTy, groupKeys[last]!, k, budget) === 0) continue;
    groupKeys.push(k);
    starts.push(s);
  }
  starts.push(sorted.length);
  return {
    groupKeys: Object.freeze(groupKeys),
    sorted: Object.freeze(sorted),
    starts: Object.freeze(starts),
  };
}

/** docs/alg2/3-6-match.md: keep each left row by its group and the mode. */
function match(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const present = right.mode === "present";
  const rowTy = (op.input as { of: Ty }).of;
  const requests: number[] = [];
  const decisions: boolean[] = [];
  const kept: number[] = [];
  const output: P[] = [];
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < left.length; i += 1) {
    const g = findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget);
    requests.push(g);
    const keep = (g >= 0) === present;
    decisions.push(keep);
    if (!keep) continue;
    total += payloadNodes(rowTy, left[i]!);
    resultLimit(total);
    kept.push(i);
    output.push(left[i]!);
  }
  return finish(op, output, total, {
    ...k,
    ...NO_PAIRS,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: Object.freeze(decisions),
    kept: Object.freeze(kept),
    contributors: [],
    right: rightRows,
  });
}

/**
 * docs/alg2/3-7-join.md. Keys, groups and requests as for match. Then the size of the whole
 * result, from stored sizes only: the result type, one Set node, and for a left row of a payload
 * nodes requesting a group of g rows whose payloads sum to w, g × (1 + a) + w. Each group's g and
 * w are derived once, so sizing is O(m + n) after indexing. A shared row counts on every
 * appearance. The run stops as soon as the total exceeds MAX_NODES, before allocating pairs
 * or their links. Only then are the p pairs formed, in ascending left order and, within a
 * group, in right input order: the order of the result Set, since a pair compares by left, then
 * right. Distinct position pairs differ in a whole field, so no sort or coalescing pass follows.
 * O(p) work and space for the output and its links.
 */
function join(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const requests: number[] = [];
  for (let i = 0; i < left.length; i += 1) requests.push(findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget));
  const leftTy = (op.input as { of: Ty }).of;
  const rightTy = (right.input as { of: Ty }).of;
  // The payload nodes of each group, summed over every row of the group.
  const weights: number[] = [];
  for (let g = 0; g + 1 < k.starts.length; g += 1) {
    let w = 0;
    for (let s = k.starts[g]!; s < k.starts[g + 1]!; s += 1) w += payloadNodes(rightTy, rightRows[k.sorted[s]!]!);
    weights.push(w);
  }
  let total = typeNodes(op.result) + 1;
  let count = 0;
  // Remember one position per hit so the output pass skips misses even for a sparse join.
  const hits: number[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const g = requests[i]!;
    if (g < 0) continue;
    const size = k.starts[g + 1]! - k.starts[g]!;
    total += size * (1 + payloadNodes(leftTy, left[i]!)) + weights[g]!;
    sizeLimit(total, budget.ceiling, budget.program);
    count += size;
    hits.push(i);
  }
  const output: P[] = new Array(count);
  const pairLeft: number[] = new Array(count);
  const pairRight: number[] = new Array(count);
  let j = 0;
  for (const i of hits) {
    const g = requests[i]!;
    const a = payloadNodes(leftTy, left[i]!);
    for (let s = k.starts[g]!; s < k.starts[g + 1]!; s += 1) {
      const r = k.sorted[s]!;
      const pair: readonly P[] = Object.freeze([left[i]!, rightRows[r]!]);
      payloadCounts.set(pair, 1 + a + payloadNodes(rightTy, rightRows[r]!));
      ExpressionWork.pair(xm);
      output[j] = pair;
      pairLeft[j] = i;
      pairRight[j] = r;
      j += 1;
    }
  }
  return finish(op, output, total, {
    ...k,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: [],
    kept: [],
    contributors: [],
    right: rightRows,
    pairLeft: Object.freeze(pairLeft),
    pairRight: Object.freeze(pairRight),
  });
}

const AMBIGUOUS = Symbol("ambiguous");

/**
 * docs/alg2/3-8-attach.md, "Decide uniqueness, then form rows". Keys and groups as for match.
 * Then each left key in left order finds its group and, before the next lookup, the group is
 * checked: two or more right rows refuse the whole operation `ambiguous`, with nothing formed.
 * Right rows are distinct, since the input is a Set, so a group's position count is its count of
 * distinct rows. Unrequested groups are never checked. Only after the last request has passed is
 * the result sized, from stored sizes only: the result type, one Set node, and for a left row of
 * a payload nodes 2 + a for a miss or 2 + a + b for a hit on a right row of b. The run stops as
 * soon as the total exceeds MAX_NODES, or in a program the smaller remaining shared result
 * allowance of the run (docs/alg2/3-60-unique.md), before forming any row. Then one row per left position in
 * left order, which is the order of the result Set since the left rows are distinct and ascending.
 * No join is formed. After lookup the work is linear in the left row count.
 */
function attach(
  op: Op,
  right: Right,
  params: readonly P[],
  left: readonly P[],
  rightRows: readonly P[],
  xm: ExpressionWork,
  budget: RunBudget,
): Produced | typeof AMBIGUOUS {
  const k = keyed(op, right, params, left, rightRows, xm, budget);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = right.root.ty;
  const requests: number[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const g = findGroup(vm, keyTy, k.groupKeys, k.leftKeys[i]!, budget);
    if (g >= 0 && k.starts[g + 1]! - k.starts[g]! > 1) return AMBIGUOUS;
    requests.push(g);
  }
  const leftTy = (op.input as { of: Ty }).of;
  const rightTy = (right.input as { of: Ty }).of;
  let total = typeNodes(op.result) + 1;
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    total += 2 + payloadNodes(leftTy, left[i]!);
    if (position !== null) total += payloadNodes(rightTy, rightRows[position]!);
    // In a program the smaller of 65,536 and the run's remaining shared result nodes.
    sizeLimit(total, budget.ceiling, budget.program);
  }
  const output: P[] = new Array(left.length);
  for (let i = 0; i < left.length; i += 1) {
    const position = attachedRight(k, requests[i]!);
    const a = payloadNodes(leftTy, left[i]!);
    let attached: P = NONE;
    let size = 2 + a;
    if (position !== null) {
      const b = rightRows[position]!;
      const some: Some = Object.freeze({ some: b });
      const optionSize = 1 + payloadNodes(rightTy, b);
      payloadCounts.set(some, optionSize);
      attached = some;
      size = 1 + a + optionSize;
    }
    const row: readonly P[] = Object.freeze([left[i]!, attached]);
    payloadCounts.set(row, size);
    ExpressionWork.attachment(xm);
    output[i] = row;
  }
  return finish(op, output, total, {
    ...k,
    ...NO_PAIRS,
    ...NO_EXPANSION,
    ...NO_UNION,
    requests: Object.freeze(requests),
    decisions: [],
    kept: [],
    contributors: [],
    right: rightRows,
  });
}

/**
 * docs/alg2/3-10-expand.md, "Check and run one expansion". The expression runs once per input
 * row in input order, and each selection is retained before the next row runs. A row of a
 * payload nodes that selects c elements adds c × (1 + a + d) + (s − 1) nodes to the result,
 * where s is the stored count of the selection with its outer Option, Set or List node and d is
 * one for a List: each emitted row is one record node, the whole input row, a position node for a
 * List and its element. None and an empty collection add nothing. The total starts at the result
 * type and one Set node, and the run stops at the first input that takes it past MAX_NODES,
 * before the next row runs and before any row exists. Only then does it allocate for the output
 * count and form the rows: in input order, then in Set order or ascending list position. That is
 * the order of the result Set, since a row compares by left first, the input rows are distinct
 * and ascending, and within one input the positions, or the Set elements, ascend and differ.
 * No comparison, sort or coalescing follows. Elements and input rows are reused, not copied.
 * One position Number per list position is built once per run and shared across inputs.
 * O(m) sizing work beyond the expression and O(m + p) rows, links and work to emit.
 */
function expand(op: Op, params: readonly P[], input: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const rowTy = (op.input as { of: Ty }).of;
  const selection = rootOf(op).ty;
  const k = selection.k;
  const of = (selection as { of: Ty }).of;
  const d = k === LIST ? 1 : 0;
  const selected: P[] = [];
  let total = typeNodes(op.result) + 1;
  let count = 0;
  let longest = 0;
  for (let i = 0; i < input.length; i += 1) {
    const s = evaluate(rowEnv(params, input[i]!, xm, budget), rootOf(op));
    selected.push(s);
    const c = k === OPTION ? (s === NONE ? 0 : 1) : (s as readonly P[]).length;
    if (c === 0) continue;
    total += c * (1 + payloadNodes(rowTy, input[i]!) + d) + (payloadNodes(selection, s) - 1);
    sizeLimit(total, budget.ceiling, budget.program);
    count += c;
    if (c > longest) longest = c;
  }
  // The positions of the longest list, each an exact integer with denominator one.
  const positions: P[] = [];
  if (d === 1) {
    for (let j = 0; j < longest; j += 1) {
      const n = BigInt(j);
      positions.push(Object.freeze({ n, d: 1n, wn: width(n), wd: 1 }));
    }
  }
  const output: P[] = new Array(count);
  const origins: number[] = new Array(count);
  const bounds: number[] = [0];
  let j = 0;
  for (let i = 0; i < input.length; i += 1) {
    const left = input[i]!;
    const s = selected[i]!;
    const head = 1 + payloadNodes(rowTy, left) + d;
    const elements: readonly P[] = k === OPTION ? (s === NONE ? [] : [(s as Some).some]) : (s as readonly P[]);
    for (let e = 0; e < elements.length; e += 1) {
      const element = elements[e]!;
      const row: readonly P[] = Object.freeze(d === 1 ? [left, positions[e]!, element] : [left, element]);
      payloadCounts.set(row, head + payloadNodes(of, element));
      ExpressionWork.expansion(xm);
      output[j] = row;
      origins[j] = i;
      j += 1;
    }
    bounds.push(j);
  }
  return finish(op, output, total, {
    ...NO_MATCH,
    decisions: [],
    kept: [],
    contributors: [],
    selected: Object.freeze(selected),
    bounds: Object.freeze(bounds),
    origins: Object.freeze(origins),
    ...NO_UNION,
  });
}

/**
 * docs/alg2/3-59-union.md, "Combine two relations": one merge of the two checked inputs, each
 * already in chapter 01 order. Compare the two current whole rows once, emit the earlier and
 * advance that side; on equality emit the row once and advance both. Then append the remaining
 * tail with no comparison. The same rule holds when one operand fills both roles. Each comparison
 * is one whole-row comparison under the run's component allowance. Each distinct row is sized as
 * it is admitted, tail included, before the next comparison, so an excess stops with no partial
 * result: at most max(0, m + n − 1) comparisons and exactly m + n links. Rows are shared as they
 * are, never copied or re-encoded.
 */
function union(op: Op, left: readonly P[], right: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const vm = ExpressionWork.valueMeter(xm);
  const rowTy = (op.input as { of: Ty }).of;
  const output: P[] = [];
  const fromLeft: number[] = [];
  const fromRight: number[] = [];
  let total = typeNodes(op.result) + 1;
  const admit = (row: P, l: number, r: number): void => {
    total += payloadNodes(rowTy, row);
    resultLimit(total);
    output.push(row);
    fromLeft.push(l);
    fromRight.push(r);
  };
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const c = element(vm, rowTy, left[i]!, right[j]!, budget);
    if (c < 0) {
      admit(left[i]!, i, -1);
      i += 1;
    } else if (c > 0) {
      admit(right[j]!, -1, j);
      j += 1;
    } else {
      admit(left[i]!, i, j);
      i += 1;
      j += 1;
    }
  }
  for (; i < left.length; i += 1) admit(left[i]!, i, -1);
  for (; j < right.length; j += 1) admit(right[j]!, -1, j);
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    decisions: [],
    kept: [],
    contributors: [],
    right,
    fromLeft: Object.freeze(fromLeft),
    fromRight: Object.freeze(fromRight),
  });
}

/**
 * docs/alg2/3-61-reach.md, "Work and limits": the walk of 07 §5 over the checked seed and edge
 * rows, each already a Set. See the module comment above checkOperation for the phases and bounds.
 * Every typed comparison goes through element() under the run's component allowance; nothing
 * compares encoded bytes or object identity. Every loop below is linear in N = m + 2n or in the
 * vertices, except the merge sort.
 */
function walk(op: Op, seeds: readonly P[], edges: readonly P[], xm: ExpressionWork, budget: RunBudget): Produced {
  const vm = ExpressionWork.valueMeter(xm);
  const rowTy = (op.input as { of: Ty }).of;
  const T = (rowTy as { types: readonly Ty[] }).types[0]!;
  const m = seeds.length;
  const n = edges.length;
  const N = m + 2 * n;
  const reads = { n: 0 };
  const vertexAt = (p: number): P =>
    p < m ? (seeds[p] as readonly P[])[0]! : (edges[(p - m) >> 1] as readonly P[])[(p - m) & 1]!;
  // 1. Index: sort the positions by whole vertex, then group adjacent equal vertices.
  const sorted: number[] = new Array<number>(N);
  for (let p = 0; p < N; p += 1) sorted[p] = p;
  mergeSort(sorted, (a, b) => element(vm, T, vertexAt(a), vertexAt(b), budget));
  const ids = new Int32Array(N);
  /** The first position of each id in sorted order: a seed whenever the vertex is one. */
  const firsts: number[] = [];
  for (let k = 0; k < N; k += 1) {
    const p = sorted[k]!;
    if (k === 0 || element(vm, T, vertexAt(sorted[k - 1]!), vertexAt(p), budget) !== 0) firsts.push(p);
    ids[p] = firsts.length - 1;
  }
  const V = firsts.length;
  const sourceId = (e: number): number => {
    reads.n += 1;
    return ids[m + 2 * e]!;
  };
  const destinationId = (e: number): number => {
    reads.n += 1;
    return ids[m + 2 * e + 1]!;
  };
  // 2. Outgoing ranges by source id, each filled in edge order.
  const outStarts = new Int32Array(V + 1);
  for (let e = 0; e < n; e += 1) outStarts[sourceId(e) + 1]! += 1;
  for (let v = 0; v < V; v += 1) outStarts[v + 1]! += outStarts[v]!;
  const outgoing = new Int32Array(n);
  const fill = outStarts.slice(0, V);
  for (let e = 0; e < n; e += 1) outgoing[fill[sourceId(e)]!++] = e;
  // 3. Traverse: mark on enqueue, seeds in seed order, one iterative queue.
  const marked = new Uint8Array(V);
  const queue = new Int32Array(V);
  let tail = 0;
  for (let p = 0; p < m; p += 1) {
    const v = ids[p]!;
    if (marked[v] === 0) {
      marked[v] = 1;
      queue[tail++] = v;
    }
  }
  for (let head = 0; head < tail; head += 1) {
    const v = queue[head]!;
    ExpressionWork.vertexVisit(xm);
    for (let k = outStarts[v]!; k < outStarts[v + 1]!; k += 1) {
      ExpressionWork.edgeVisit(xm);
      const w = destinationId(outgoing[k]!);
      if (marked[w] === 0) {
        marked[w] = 1;
        queue[tail++] = w;
      }
    }
  }
  // 4. Size the whole output from stored sizes before any row exists: the type, the Set payload
  // node and per reached vertex its record and full vertex payload.
  let total = typeNodes(op.result) + 1;
  for (let v = 0; v < V; v += 1) {
    if (marked[v] === 0) continue;
    total += 1 + payloadNodes(T, vertexAt(firsts[v]!));
    resultLimit(total);
  }
  // 5. Rows in id order, which is typed order, and the links.
  const results = new Int32Array(V).fill(-1);
  const seedOf = new Int32Array(tail);
  const output: P[] = [];
  for (let v = 0; v < V; v += 1) {
    if (marked[v] === 0) continue;
    const first = firsts[v]!;
    results[v] = output.length;
    seedOf[output.length] = first < m ? first : -1;
    output.push(first < m ? seeds[first]! : Object.freeze([vertexAt(first)]) as readonly P[]);
  }
  const starts = new Int32Array(tail + 1);
  for (let e = 0; e < n; e += 1) if (marked[sourceId(e)] === 1) starts[results[destinationId(e)]! + 1]! += 1;
  for (let j = 0; j < tail; j += 1) starts[j + 1]! += starts[j]!;
  const incoming = new Int32Array(starts[tail]!);
  const next = starts.slice(0, tail);
  for (let e = 0; e < n; e += 1) if (marked[sourceId(e)] === 1) incoming[next[results[destinationId(e)]!]!++] = e;
  return finish(op, output, total, {
    ...NO_MATCH,
    ...NO_EXPANSION,
    ...NO_UNION,
    decisions: [],
    kept: [],
    contributors: [],
    right: edges,
    walk: Object.freeze({ m, n, ids, results, seeds: seedOf, starts, incoming, vertices: V, reads }),
  });
}

/** The index of the group whose key equals the needle, or -1. Binary search of ascending keys. */
function findGroup(m: ValueWork, of: Ty, keys: readonly P[], needle: P, budget: RunBudget, count?: () => void): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    count?.();
    const c = element(m, of, needle, keys[mid]!, budget);
    if (c === 0) return mid;
    if (c < 0) hi = mid;
    else lo = mid + 1;
  }
  return -1;
}

function finish(op: Op, output: P[], total: number, links: Links): Produced {
  const { payload, result } = resultSet(op.result, output, total);
  return { ...links, output: payload, result, resultNodes: total };
}

/** The checked result Set. Its payload count is the counted total less the result type. */
function resultSet(ty: Ty, output: P[], total: number): { payload: readonly P[]; result: Value } {
  const payload = Object.freeze(output);
  payloadCounts.set(payload, total - typeNodes(ty));
  return { payload, result: construct(ty, payload) };
}

/**
 * A stable top-down merge sort of positions: at most n⌈log2 n⌉ − 2^⌈log2 n⌉ + 1 comparisons.
 * Equal elements keep their input order, so each coalesced group lists its contributors in
 * ascending input position.
 */
function mergeSort(items: number[], compare: (a: number, b: number) => number): number[] {
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) scratch[k++] = compare(items[i]!, items[j]!) <= 0 ? items[i++]! : items[j++]!;
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
}

// ---------------------------------------------------------------------------------------------
// Construct a relation from row expressions: spec/alg2/07-relations.md §§1–2 and 6, 01 §1, 09
// §§1–2 and 4 and 11 §§1–3 under docs/alg2/3-9-values.md.
//
// checkValues checks one `["values", R, rows]` item against parameter declarations, before any
// argument exists. R is a named record or tuple type, the empty record included. Each row
// expression is checked with no current row and must have type R exactly. runValues binds every
// parameter once, evaluates each expression once in sequence order, orders the results by the
// whole row and coalesces equal rows. The run keeps the checked item, the bound arguments, the
// result, the expression count and, for each result row, every contributing zero-based position
// in the expression sequence. A position names an expression of this item. There is no input
// relation, operand or input row, so the handle and the run are separate from CheckedOperation
// and OperationRun.

const checkedValues = Symbol("checked values");

interface Vals {
  readonly decls: Declarations;
  /** The declared row type R. */
  readonly row: Ty;
  /** Set(R). */
  readonly result: Ty;
  /** The checked row expressions in sequence order. A repeated syntax array is checked, and
   * later evaluated, once per position. */
  readonly roots: readonly Node[];
}
let makeValues: (vals: Vals) => CheckedValues;
let openValues: (value: unknown) => Vals;

export type CheckValuesResult =
  | { readonly ok: true; readonly values: CheckedValues }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunValuesResult =
  | { readonly ok: true; readonly run: ValuesRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/**
 * The links of one values run, fresh on every call. `contributors[j]` lists, in ascending order,
 * the zero-based expression positions whose results equal result row j. Every position from 0 to
 * `expressions − 1` appears in exactly one group.
 */
export interface ValuesLinks {
  readonly kind: "values";
  readonly expressions: number;
  readonly contributors: number[][];
}

/** One checked values item with its declarations. Immutable and reusable across runs. */
export class CheckedValues {
  readonly #vals: Vals;
  private constructor(token: typeof checkedValues, vals: Vals) {
    if (token !== checkedValues) throw new TypeError("use checkValues to construct a CheckedValues");
    this.#vals = vals;
    Object.freeze(this);
  }
  static {
    makeValues = (vals) => new CheckedValues(checkedValues, vals);
    openValues = (value) => {
      if (typeof value !== "object" || value === null || !(#vals in value)) {
        throw new TypeError("expected a CheckedValues from checkValues");
      }
      return (value as CheckedValues).#vals;
    };
  }
  get kind(): "values" { return "values"; }
  /** The number of row expressions, repeated syntax counted per position. */
  get expressions(): number { return this.#vals.roots.length; }
}

/** A fresh copy of the inferred result type Set(R), even with no expressions. */
export function valuesType(values: CheckedValues): ValueType {
  return showType(openValues(values).result);
}

/**
 * Checks `["values", R, rows]` (docs/alg2/3-9-values.md, "Check, bind and run"). Every
 * declaration is checked first, then the tag and exact arity, then R, all under one shared
 * allowance of MAX_DECLARATION_NODES expanded type nodes that each type supplied to `none` in any
 * row also draws on. R counts once. R must be a named record or a tuple, the empty record
 * included. Set(R) is checked against MAX_TYPE_LEVELS and MAX_NODES before any row expression is
 * read. Then the row count is checked against the occurrences left, before any entry is read,
 * and each expression in sequence order with no current row: occurrences and structural type
 * visits are shared across all expressions, and each comparison of an expression type with R
 * draws on the same visits. A binder ends with its own Some arm, so no binder reaches another
 * expression. A fault gives invalid-program with no plan. Another instruction tag throws
 * Unimplemented. No expression form is deferred (docs/alg2/3-58-bytes.md). Local limits throw
 * ExecutionLimit. Host errors propagate.
 */
export function checkValues(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckValuesResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkValuesIn(item, parameters, meter, undefined);
}

/**
 * checkValues for one values instruction of a program (docs/alg2/3-40-computed-reads.md). Only
 * value parameters are declared: no relation operand supplies a row. The row type R and every
 * embedded literal and type item stay in the decoded tree until the checker reaches them, and
 * a binder must also avoid the whole local namespace, as for checkProgramOperation.
 */
export function checkProgramValues(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckValuesResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkValuesIn(item, parameters, meter, openContext(context));
}

function checkValuesIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckValuesResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
    if (tag !== "values") {
      if (typeof tag === "string" && INSTRUCTIONS.includes(tag)) {
        throw new Unimplemented(`checkValues does not take ${tag}`);
      }
      throw new Invalid();
    }
    if (length !== 3) throw new Invalid();
    let rowInput: unknown = item[1];
    if (context !== undefined) {
      // A program supplies the type item itself, read under the strict wire rules.
      rowInput = context.type(rowInput);
      if (rowInput === null) throw new Invalid();
    }
    const row = checkType(b, rowInput, 1);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!isRowType(row)) throw new Invalid();
    const result: Ty = Object.freeze({ k: SET, of: row });
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    const rows: unknown = item[2];
    if (!Array.isArray(rows)) throw new Invalid();
    const count: number = rows.length;
    // One allowance of occurrences, visits and supplied type nodes for the whole sequence.
    const c = new Compile(b, meter, undefined, decls);
    c.context = context;
    c.requireOccurrences(count);
    const roots: Node[] = [];
    for (let i = 0; i < count; i += 1) {
      const root = compile(c, rows[i], 1);
      if (!typeEqual(b.m, row, root.ty, c.visits)) throw new Invalid();
      roots.push(root);
    }
    return { ok: true, values: makeValues(Object.freeze({ decls, row, result, roots: Object.freeze(roots) })) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

const valuesRun = Symbol("values run");
interface ValuesRan {
  readonly vals: Vals;
  readonly values: CheckedValues;
  /** The caller's immutable Values in name order. */
  readonly bound: readonly Value[];
  readonly result: Value;
  readonly output: readonly P[];
  /** The ascending expression positions behind each result position. */
  readonly contributors: readonly (readonly number[])[];
  readonly resultNodes: number;
}
let makeValuesRun: (ran: ValuesRan) => ValuesRun;
let openValuesRun: (value: unknown) => ValuesRan;

/** One successful values run: the checked item, its bound arguments, its result and, for each
 * result row, the expression positions that produced it. */
export class ValuesRun {
  readonly #ran: ValuesRan;
  private constructor(token: typeof valuesRun, ran: ValuesRan) {
    if (token !== valuesRun) throw new TypeError("use runValues to construct a ValuesRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeValuesRun = (ran) => new ValuesRun(valuesRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openValuesRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected a ValuesRun from runValues");
      }
      return (value as ValuesRun).#ran;
    };
  }
  get operation(): CheckedValues { return this.#ran.values; }
  get kind(): "values" { return "values"; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The number of row expressions evaluated: one per position of the sequence. */
  get expressions(): number { return this.#ran.vals.roots.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each distinct row's contents per appearance. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { vals, bound } = this.#ran;
    return presentBindings(vals.decls.names, bound);
  }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { vals, output } = this.#ran;
    return construct(vals.row, at(output, position));
  }
  /** The ascending expression positions behind one result row, in a fresh array. */
  contributors(position: number): number[] {
    return [...at(this.#ran.contributors, position)];
  }
  links(): ValuesLinks {
    const r = this.#ran;
    return { kind: "values", expressions: r.vals.roots.length, contributors: r.contributors.map((group) => [...group]) };
  }
}

/**
 * Runs a checked values item (docs/alg2/3-9-values.md, "Check, bind and run"). Every binding is
 * read once and checked against its whole declared type, unused relations included, before any
 * expression runs: a fault gives invalid-binding. Then room for the result type and the Set
 * payload node is checked. Each expression runs once, in sequence order, with no current row,
 * under three fresh run allowances shared by every expression and by ordering and coalescing:
 * MAX_OPERATION_STEPS executed occurrences, MAX_OPERATION_COMPONENTS comparison components and
 * MAX_ARITHMETIC_UNITS arithmetic units.
 * Each constructed value keeps the combined MAX_NODES limit, and so does the Set of distinct
 * results, which counts each distinct row once. A stop throws ExecutionLimit with no partial
 * answer or links. Host errors propagate.
 */
export function runValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunValuesResult {
  return runProgramValues(values, bindings, meter, undefined);
}

function runProgramValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunValuesResult {
  const vals = openValues(values);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, vals.decls);
  if (supplied === undefined) return refused;
  const bound: Value[] = new Array(vals.decls.names.length);
  const params = placeBindings(vm, meter, vals.decls, supplied, bound, sparse ? vals.roots : undefined);
  if (params === undefined) return refused;
  resultLimit(typeNodes(vals.result) + 1);
  const budget = freshBudget(program);
  // No current row. Each Some arm pops its own binding, so one environment serves every expression.
  const env: Env = { row: undefined, params, locals: [], xm: meter, budget, arithmetic: budget };
  const rows: P[] = [];
  for (const root of vals.roots) rows.push(evaluate(env, root));
  const { output, contributors, total } = coalesce(vals.row, vals.result, rows, meter, budget);
  const { payload, result } = resultSet(vals.result, output, total);
  return {
    ok: true,
    run: makeValuesRun(Object.freeze({
      vals,
      values,
      bound: Object.freeze(bound),
      result,
      output: payload,
      contributors,
      resultNodes: total,
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Count, sum, mean, collect, list and first over requested groups (spec/alg2/07-relations.md §§1, 4
// and 6, docs/alg2/3-11-count.md, 3-14-means.md, 3-15-collect.md and 3-50-ordered-choices.md).
//
// K supplies the requested keys. Only A supplies the current row for the grouping expression
// and reducer operands. The run retains the checked item, bindings, K, A and the result.
// After ordering the result by whole row, each row still points back to its request in K
// and the complete group of positions in A, including an empty group. For each collect field
// of a nonempty request it also retains, per distinct element in Set order, the ascending
// positions in A of every group row whose term produced that element (07 §6, 10 §2). For each list
// or first field of a nonempty request with a written order it retains the ordered A positions; an
// empty order already has the group's own order, ascending A position, which is whole-row order.

const checkedSummary = Symbol("checked summary");

/** The reducer tags a summary checks and runs. */
export type ReducerTag = "count" | "sum" | "mean" | "collect" | "list" | "first";
/** The direction of one written order term (11 §3). */
export type OrderDirection = "asc" | "desc";

/** One checked order term: its expression on A's row and its direction. */
interface OrderTerm {
  readonly node: Node;
  readonly desc: boolean;
}

interface Summ {
  readonly decls: Declarations;
  /** Declaration positions of the domain K and of the grouped relation A. */
  readonly domainAt: number;
  readonly inputAt: number;
  /** The key type T, borrowed from K's declaration. */
  readonly key: Ty;
  /** The grouping expression, with A's row as the current row. */
  readonly root: Node;
  /** Reducer names in declaration order. */
  readonly reducers: readonly string[];
  /** Reducer tags in declaration order. */
  readonly tags: readonly ReducerTag[];
  /** The checked V of each sum, mean, collect or list in declaration order, A's row current.
   * Undefined for count and first. */
  readonly terms: readonly (Node | undefined)[];
  /** The written order of each list or first in declaration order, possibly empty. Undefined for
   * the other reducers. */
  readonly orders: readonly (readonly OrderTerm[] | undefined)[];
  /** The number o of list and first reducers. */
  readonly ordered: number;
  /** For each reducer in declaration order, its position among the list and first reducers, or -1. */
  readonly orderOrdinals: readonly number[];
  /** The payload position in the result row of each reducer in declaration order. */
  readonly slots: readonly number[];
  /** The number q of sum and mean reducers. */
  readonly numeric: number;
  /** The number c of collect reducers. */
  readonly collects: number;
  /** For each reducer in declaration order, its position among the collect reducers, or -1. */
  readonly ordinals: readonly number[];
  /** The payload position of key in the result row: the number of reducer names before "key". */
  readonly keyAt: number;
  /** Set of the result row: key T, a Number per count, an Option(Number) per sum or mean, a Set(U)
   * per collect of a U, a List(U) per list of a U and an Option(R) per first over rows of R, fields
   * in name order. */
  readonly result: Ty;
}
let makeSummary: (summ: Summ) => CheckedSummary;
let openSummary: (value: unknown) => Summ;

export type CheckSummaryResult =
  | { readonly ok: true; readonly summary: CheckedSummary }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunSummaryResult =
  | { readonly ok: true; readonly run: SummaryRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/**
 * The links of one summarize run, fresh on every call, indexed by result position.
 * `requests[j]` is the position in K of the request behind result row j. `groups[j]` lists, in
 * ascending order, the positions in A of every row whose key equals that request, empty when none
 * does. One group serves every reducer of its row. `reducers` holds the names in declaration order.
 */
export interface SummaryLinks {
  readonly kind: "summarize";
  readonly reducers: string[];
  readonly requests: number[];
  readonly groups: number[][];
}

/** The retained element links of the collect fields of one summarize run (docs/alg2/3-15-collect.md,
 * "Work and local limits"). */
export interface ElementStorage {
  /** Producer positions in A: one per participating row per collect reducer, c × s for c collect
   * reducers and s rows in requested groups, however few elements survive. */
  readonly producers: number;
  /** Element boundaries: one per distinct element plus one per collect field of a nonempty request. */
  readonly boundaries: number;
  /** Entries of the index into each field: one per request per collect reducer, m × c. */
  readonly fields: number;
}

/** The retained requests and grouping index of one summarize run. */
export interface SummaryStorage {
  /** Requested keys: one per row of K and per result row. */
  readonly requests: number;
  /** Requests whose group is nonempty. */
  readonly references: number;
  /** Distinct keys among the rows of A, requested or not. */
  readonly groups: number;
  /** A positions stored across every group, requested or not: one per row of A. */
  readonly positions: number;
}

/** The retained order links and order work of the list and first fields of one summarize run
 * (docs/alg2/3-50-ordered-choices.md, "Work and stops"). */
export interface OrderStorage {
  /** Descriptors: one per request per list or first reducer, m × o. */
  readonly descriptors: number;
  /** Ordered A positions retained: one per participating row per list or first field with a written
   * nonempty order. An empty order retains none, since the group already has its order. */
  readonly positions: number;
  /** Group rows visited to evaluate a list value or written order terms, once per row and field. */
  readonly rowVisits: number;
  /** Comparisons of decorated rows across all ordered fields of the run: at most g⌈log₂ g⌉ for each
   * nonempty written order over a group of g rows, none for an empty order or a singleton. */
  readonly comparisons: number;
}

/** One checked summarize item with its declarations. Immutable and reusable across runs. */
export class CheckedSummary {
  readonly #summ: Summ;
  private constructor(token: typeof checkedSummary, summ: Summ) {
    if (token !== checkedSummary) throw new TypeError("use checkSummary to construct a CheckedSummary");
    this.#summ = summ;
    Object.freeze(this);
  }
  static {
    makeSummary = (summ) => new CheckedSummary(checkedSummary, summ);
    openSummary = (value) => {
      if (typeof value !== "object" || value === null || !(#summ in value)) {
        throw new TypeError("expected a CheckedSummary from checkSummary");
      }
      return (value as CheckedSummary).#summ;
    };
  }
  get kind(): "summarize" { return "summarize"; }
  /** The relation parameter that supplies the requested keys. */
  get domain(): string { return this.#summ.decls.names[this.#summ.domainAt]!; }
  /** The relation parameter whose rows are grouped. It can be the domain. */
  get operand(): string { return this.#summ.decls.names[this.#summ.inputAt]!; }
  /** The reducer names in declaration order, in a fresh array. Field order is in summaryType. */
  reducers(): string[] { return [...this.#summ.reducers]; }
  /** The reducer tags in declaration order, in a fresh array: one per name of reducers(). */
  reducerTags(): ReducerTag[] { return [...this.#summ.tags]; }
  /** The written directions of each list or first in declaration order, null for another reducer,
   * in fresh arrays. No implicit term appears: an empty order gives an empty array. */
  reducerDirections(): (OrderDirection[] | null)[] {
    return this.#summ.orders.map((o) => (o === undefined ? null : o.map((t): OrderDirection => (t.desc ? "desc" : "asc"))));
  }
}

/** A fresh copy of the inferred result type: Set of key T, a Number per count, an Option(Number)
 * per sum or mean, a Set(U) per collect and a List(U) per list of a U, and an Option(R) per first
 * over rows of R, fields in name order. */
export function summaryType(summary: CheckedSummary): ValueType {
  return showType(openSummary(summary).result);
}

/**
 * Checks `["summarize", [K], [A], E, reducers]` (docs/alg2/3-11-count.md, "Check one summary").
 * Every declaration is checked first, under the shared allowance of expanded type nodes. Then the
 * tag and exact arity, K and A in order, each a relation parameter, then K's row: a named record
 * of exactly one field, key, compared by charged Text comparison. E is checked once with A's
 * declared row, under the allowances of checkOperation, and its type is compared with T under the
 * same structural visits. For r reducers the result type costs at least K's type plus r nodes,
 * checked against MAX_NODES before any entry is read or any array of that length exists. Each
 * entry is `[name, ["count"]]`, `[name, ["sum", V]]`, `[name, ["mean", V]]` or
 * `[name, ["collect", V]]`, name any Text, empty included, read in declaration order: its shape,
 * name, tag and arity first, then for sum or mean one more type node for the Option, checked
 * against MAX_NODES, and only then V, checked with A's row current under the same compiler, so the
 * occurrences, supplied type nodes and structural visits of E and every V share one allowance each
 * (docs/alg2/3-14-means.md, "Extend the checked summary"). A sum or mean V must have type Number:
 * its tag alone decides, with no structural visit. A collect V may have any type U; its node
 * reserved with the others is the Set, and once V is checked the full type of U is added, per
 * appearance, and the result type checked against MAX_NODES and MAX_TYPE_LEVELS, including the
 * outer Set and record, before the next entry is read (docs/alg2/3-15-collect.md, "Check one
 * summary"). `[name, ["list", V, order]]` and `[name, ["first", order]]` reserve the List or Option
 * the same way: list checks V after its arity, then the full type of U, or for first of A's row R,
 * is added per appearance and both limits checked before the order, an array of [E, "asc" or
 * "desc"] pairs, is read (docs/alg2/3-50-ordered-choices.md). The names are then sorted with a stable merge sort of charged Text comparisons, at
 * most r⌈log2 r⌉, a repeat is found among r − 1 neighbours and "key" by binary search, so
 * O(r log(r + 1)) comparisons, never a hash of caller Text. A fault gives invalid-program with no
 * plan. Another instruction tag or an earlier-instruction operand throws Unimplemented, at the
 * first one read. No expression form is deferred (docs/alg2/3-58-bytes.md). Local limits throw ExecutionLimit.
 * Host errors propagate.
 */
export function checkSummary(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckSummaryResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkSummaryIn(item, parameters, meter, undefined);
}

/**
 * checkSummary for one summarize instruction of a program (docs/alg2/3-44-threshold.md, "Check the
 * whole program"). As for checkProgramOperation, the caller has replaced K and A by declared
 * relations of its own, the program's resolvers and whole namespace apply, and a binder must avoid
 * every local name. All six reducers run here: count, collect (docs/alg2/3-47-two-tools.md), list
 * and first (docs/alg2/3-50-ordered-choices.md), sum and mean (docs/alg2/3-51-program-means.md).
 * Each V and order term is checked with A's row current in program context, under the same literal
 * and type resolvers and namespace, in declaration order. A sum or mean checks its tag and arity,
 * then room for the Option node, then V, which must have type Number exactly.
 */
export function checkProgramSummary(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckSummaryResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkSummaryIn(item, parameters, meter, openContext(context));
}

/** A checked summary's result type as a shared program type: the result Set needs its payload node even when empty. */
export function summaryProgramType(summary: CheckedSummary): ProgramType {
  return ProgramType.ofSummary(summary);
}

/** The distinct value parameter names a checked summary reads, in Text order: E's, each term's and
 * each order term's, even one in a later term that may never break a tie. */
export function summaryParameters(summary: CheckedSummary, meter: ExpressionWork): string[] {
  const summ = openSummary(summary);
  const seen = new Uint8Array(summ.decls.names.length);
  const stack: Node[] = [summ.root];
  for (const t of summ.terms) if (t !== undefined) stack.push(t);
  for (const o of summ.orders) if (o !== undefined) for (const t of o) stack.push(t.node);
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(summ.decls.names[i]!);
  return out;
}

function checkSummaryIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckSummaryResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
    if (tag !== "summarize") {
      if (typeof tag === "string" && INSTRUCTIONS.includes(tag)) {
        throw new Unimplemented(`checkSummary does not take ${tag}`);
      }
      throw new Invalid();
    }
    if (length !== 5) throw new Invalid();
    const domainAt = relationOperand(b, meter, decls, item[1]);
    const inputAt = relationOperand(b, meter, decls, item[2]);
    // K: named records with exactly the field key. A tuple, a missing or an extra field is invalid.
    const domainRow = (decls.types[domainAt] as { of: Ty }).of;
    if (domainRow.k !== RECORD) throw new Invalid();
    const kr = domainRow as Extract<Ty, { k: typeof RECORD }>;
    if (kr.names.length !== 1) throw new Invalid();
    ExpressionWork.lookup(meter);
    if (compareText(b.m, kr.names[0]!, "key") !== 0) throw new Invalid();
    const key = kr.types[0]!;
    const c = new Compile(b, meter, (decls.types[inputAt] as { of: Ty }).of, decls);
    c.context = context;
    const root = compile(c, item[3], 1);
    if (!typeEqual(b.m, root.ty, key, c.visits)) throw new Invalid();
    const { names: reducers, tags, terms, orders, numeric, collects, ordinals, ordered, orderOrdinals } =
      reducerEntries(c, typeNodes(decls.types[domainAt]!), item[4]);
    const inputRow = (decls.types[inputAt] as { of: Ty }).of;
    const { names, keyAt, slots } = resultNames(c, reducers);
    const types: Ty[] = new Array(names.length);
    types[keyAt] = key;
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      types[slots[i]!] = tag === "count"
        ? NUMBER
        : tag === "collect"
          ? Object.freeze({ k: SET, of: terms[i]!.ty })
          : tag === "list"
            ? Object.freeze({ k: LIST, of: terms[i]!.ty })
            : tag === "first"
              ? optionOf(inputRow)
              : OPTION_NUMBER;
    }
    const result: Ty = Object.freeze({
      k: SET,
      of: Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) }),
    });
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    return {
      ok: true,
      summary: makeSummary(Object.freeze({
        decls, domainAt, inputAt, key, root, reducers, tags, terms, orders, ordered, orderOrdinals, slots, numeric, collects, ordinals,
        keyAt, result,
      })),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** The type of a sum or mean field. */
const OPTION_NUMBER: Ty = optionOf(NUMBER);

/**
 * Read the reducer sequence: its length first, against the room left in the result type, then
 * each entry once in declaration order (docs/alg2/3-14-means.md, "Execution and local cost", and
 * docs/alg2/3-15-collect.md, "Check one summary"). The result type costs K's type plus r + q
 * nodes, one per reducer and one more for the Option of each sum or mean, plus the full type of
 * each collect's V. Room for r is checked before any entry is read. Each entry's shape, name, tag
 * and arity come first; for sum or mean the Option node is then added and checked against
 * MAX_NODES before V is read. For collect, V is checked after its arity, then its type is added
 * and the result type checked against MAX_NODES and MAX_TYPE_LEVELS before the next entry. The
 * result's levels are the outer Set and record, the field's Set and U's own levels; the key and
 * the Option(Number) fields always fit, since K's type holds the key at the same depth. V gets a
 * fresh local scope: no binder of E or of an earlier V is active. Returns the names, tags and
 * checked terms in declaration order, the counts q and c, and each reducer's collect ordinal.
 *
 * list and first (docs/alg2/3-50-ordered-choices.md, "Two ordered reducers"): after shape, name,
 * tag and exact arity, list checks V; then the full type of U (list) or of A's row R (first) is
 * added per appearance, the wrapper node being the List or Option already reserved, and the result
 * type is checked against MAX_NODES and MAX_TYPE_LEVELS, including the outer Set and record, before
 * the order is read. The order is then read by orderTerms. Each order term, like V, gets its own
 * fresh local scope.
 */
function reducerEntries(
  c: Compile,
  domainNodes: number,
  input: unknown,
): {
  names: readonly string[];
  tags: readonly ReducerTag[];
  terms: readonly (Node | undefined)[];
  orders: readonly (readonly OrderTerm[] | undefined)[];
  numeric: number;
  collects: number;
  ordinals: readonly number[];
  ordered: number;
  orderOrdinals: readonly number[];
} {
  if (!Array.isArray(input)) throw new Invalid();
  const count: number = input.length;
  if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
  // The result type is K's type with at least one node per reducer.
  let nodes = domainNodes + count;
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
  const names: string[] = new Array(count);
  const tags: ReducerTag[] = new Array(count);
  const terms: (Node | undefined)[] = new Array(count);
  const orders: (readonly OrderTerm[] | undefined)[] = new Array(count);
  const ordinals: number[] = new Array(count);
  const orderOrdinals: number[] = new Array(count);
  let numeric = 0;
  let collects = 0;
  let ordered = 0;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = input[i];
    if (!Array.isArray(entry) || entry.length !== 2) throw new Invalid();
    const name = c.b.text(entry[0]);
    const reducer: unknown = entry[1];
    if (!Array.isArray(reducer)) throw new Invalid();
    const length: number = reducer.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = reducer[0];
    ordinals[i] = -1;
    orderOrdinals[i] = -1;
    orders[i] = undefined;
    // A program runs all six reducers (docs/alg2/3-44-threshold.md, 3-47-two-tools.md,
    // 3-50-ordered-choices.md and 3-51-program-means.md) under the same checks as a standalone summary.
    if (tag === "count") {
      if (length !== 1) throw new Invalid();
      terms[i] = undefined;
    } else if (tag === "collect") {
      if (length !== 2) throw new Invalid();
      // The Set node is already reserved. Then the full type of V, per appearance.
      const term = compile(c, reducer[1], 1);
      nodes += typeNodes(term.ty);
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      // The outer Set, the record and this field's Set above U.
      if (3 + typeLevels(term.ty) > MAX_TYPE_LEVELS) {
        throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
      }
      terms[i] = term;
      ordinals[i] = collects;
      collects += 1;
    } else if (tag === "sum" || tag === "mean") {
      if (length !== 2) throw new Invalid();
      // The Option around the Number, before V is read.
      nodes += 1;
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      const term = compile(c, reducer[1], 1);
      if (term.ty.k !== NUMBER.k) throw new Invalid();
      terms[i] = term;
      numeric += 1;
    } else if (tag === "list" || tag === "first") {
      if (length !== (tag === "list" ? 3 : 2)) throw new Invalid();
      // list: V first. The List or Option node is already reserved; then the full type of U or R,
      // per appearance, and both limits before the order is read.
      const term = tag === "list" ? compile(c, reducer[1], 1) : undefined;
      const of = term === undefined ? c.row! : term.ty;
      nodes += typeNodes(of);
      if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
      // The outer Set, the record and this field's List or Option above U or R.
      if (3 + typeLevels(of) > MAX_TYPE_LEVELS) {
        throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
      }
      orders[i] = orderTerms(c, reducer[tag === "list" ? 2 : 1]);
      terms[i] = term;
      orderOrdinals[i] = ordered;
      ordered += 1;
    } else {
      throw new Invalid();
    }
    names[i] = name;
    tags[i] = tag;
  }
  return {
    names: Object.freeze(names),
    tags: Object.freeze(tags),
    terms: Object.freeze(terms),
    orders: Object.freeze(orders),
    numeric,
    collects,
    ordinals: Object.freeze(ordinals),
    ordered,
    orderOrdinals: Object.freeze(orderOrdinals),
  };
}

/**
 * One written order (11 §3, docs/alg2/3-50-ordered-choices.md, "Two ordered reducers", step 3): an
 * array of zero or more [E, direction] pairs. Room for one occurrence per pair is checked against the
 * remaining occurrences before anything is allocated by the length or any entry is read. Each pair
 * then in order: its shape, exactly two items; E, checked with A's row current in a fresh local
 * scope under the shared allowances; then the direction, exactly the Text "asc" or "desc". E may have
 * any supported type. No implicit term is added: chapter 07's whole-row comparison happens only
 * during evaluation.
 */
function orderTerms(c: Compile, input: unknown): readonly OrderTerm[] {
  if (!Array.isArray(input)) throw new Invalid();
  const count: number = input.length;
  c.requireOccurrences(count);
  const out: OrderTerm[] = [];
  for (let j = 0; j < count; j += 1) {
    const pair: unknown = input[j];
    if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
    const node = compile(c, pair[0], 1);
    const direction: unknown = pair[1];
    if (direction !== "asc" && direction !== "desc") throw new Invalid();
    out.push(Object.freeze({ node, desc: direction === "desc" }));
  }
  return Object.freeze(out);
}

/** The result field names in name order, "key" included, the position of "key" among them and the
 * payload position of each reducer in declaration order. A repeated name or a reducer called "key"
 * is invalid. */
function resultNames(c: Compile, reducers: readonly string[]): { names: string[]; keyAt: number; slots: readonly number[] } {
  const compare = (x: string, y: string): number => {
    ExpressionWork.lookup(c.xm);
    return compareText(c.b.m, x, y);
  };
  const order = mergeSort(reducers.map((_, i) => i), (i, j) => compare(reducers[i]!, reducers[j]!));
  for (let s = 1; s < order.length; s += 1) {
    if (compare(reducers[order[s - 1]!]!, reducers[order[s]!]!) === 0) throw new Invalid();
  }
  // The insertion point of "key", by binary search.
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    const k = compare("key", reducers[order[mid]!]!);
    if (k === 0) throw new Invalid();
    if (k < 0) hi = mid;
    else lo = mid + 1;
  }
  const names: string[] = new Array(order.length + 1);
  const slots: number[] = new Array(order.length);
  for (let s = 0; s < order.length; s += 1) {
    const at = s < lo ? s : s + 1;
    names[at] = reducers[order[s]!]!;
    slots[order[s]!] = at;
  }
  names[lo] = "key";
  return { names, keyAt: lo, slots: Object.freeze(slots) };
}

const summaryRun = Symbol("summary run");
interface SummRan {
  readonly summ: Summ;
  readonly summary: CheckedSummary;
  /** The caller's immutable Values in name order. */
  readonly bound: readonly Value[];
  /** The rows of K and of A, in their own order. */
  readonly domain: readonly P[];
  readonly input: readonly P[];
  readonly result: Value;
  readonly output: readonly P[];
  readonly resultNodes: number;
  /** The grouping key of each A position. */
  readonly inputKeys: readonly P[];
  /** Every A position, ordered by key, then by position. Group g is the slice from starts[g] to
   * starts[g + 1]. */
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** The group each K position requested, or -1 for an empty group. */
  readonly requested: readonly number[];
  /** Input positions that belong to a requested group, indexed by A position. */
  readonly membership: Uint8Array;
  readonly membershipVisits: number;
  /** The K position behind each result position. */
  readonly requests: readonly number[];
  /** The element links of each collect field, at K position i and collect ordinal o in entry
   * i × c + o. Undefined for an empty group, whose Set has no elements. */
  readonly fields: readonly (ElementLinks | undefined)[];
  /** The order descriptor of each list or first field, at K position i and order ordinal o in entry
   * i × o_count + o. Undefined for an empty group. */
  readonly orderings: readonly (OrderLinks | undefined)[];
  readonly rowVisits: number;
  /** Comparisons of decorated rows across every ordered field of the run. */
  readonly comparisons: number;
  /** Group rows visited by the sum and mean fields after grouping (docs/alg2/3-51-program-means.md). */
  readonly numericVisits: number;
}
let makeSummaryRun: (ran: SummRan) => SummaryRun;
let openSummaryRun: (value: unknown) => SummRan;

/** The order of one list or first field of a nonempty group: the group's A positions in written
 * order, ties broken by whole row. Null for an empty written order, whose order is the group's own. */
interface OrderLinks {
  readonly positions: readonly number[] | null;
}

/** The producers of one collect field: the group's A positions ordered by the element each
 * produced, then by position. Element e occupies producers[starts[e]..starts[e + 1]). */
interface ElementLinks {
  readonly producers: readonly number[];
  readonly starts: readonly number[];
}

/** One successful summarize run: the checked item, its bound arguments, K, A, its result and, for
 * each result row, its request in K and its complete group in A. */
export class SummaryRun {
  readonly #ran: SummRan;
  private constructor(token: typeof summaryRun, ran: SummRan) {
    if (token !== summaryRun) throw new TypeError("use runSummary to construct a SummaryRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeSummaryRun = (ran) => new SummaryRun(summaryRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openSummaryRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected a SummaryRun from runSummary");
      }
      return (value as SummaryRun).#ran;
    };
  }
  get operation(): CheckedSummary { return this.#ran.summary; }
  get kind(): "summarize" { return "summarize"; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The bound domain K. */
  get domain(): Value { return this.#ran.bound[this.#ran.summ.domainAt]!; }
  /** The bound grouped relation A. On a self summary it is K. */
  get input(): Value { return this.#ran.bound[this.#ran.summ.inputAt]!; }
  get domainSize(): number { return this.#ran.domain.length; }
  get inputSize(): number { return this.#ran.input.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each count field per appearance and each
   * Some with its Number. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { summ, bound } = this.#ran;
    return presentBindings(summ.decls.names, bound);
  }
  /** The reducer names in declaration order, in a fresh array. */
  reducers(): string[] { return [...this.#ran.summ.reducers]; }
  /** The reducer tags in declaration order, in a fresh array: one per name of reducers(). */
  reducerTags(): ReducerTag[] { return [...this.#ran.summ.tags]; }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { summ, output } = this.#ran;
    return construct((summ.result as { of: Ty }).of, at(output, position));
  }
  /** The row of K at a zero-based position of K. */
  domainRow(position: number): Value {
    const { summ, domain } = this.#ran;
    return construct((summ.decls.types[summ.domainAt] as { of: Ty }).of, at(domain, position));
  }
  /** The row of A at a zero-based position of A. */
  inputRow(position: number): Value {
    const { summ, input } = this.#ran;
    return construct((summ.decls.types[summ.inputAt] as { of: Ty }).of, at(input, position));
  }
  /** The typed key of one result row: its request, the key field of K. */
  key(position: number): Value {
    const r = this.#ran;
    return construct(r.summ.key, (r.domain[at(r.requests, position)] as readonly P[])[0]!);
  }
  /** The typed key that E gave one row of A, requested or not. */
  inputKey(position: number): Value {
    const r = this.#ran;
    return construct(r.summ.key, at(r.inputKeys, position));
  }
  /** The position in K of the request behind one result row. Reads no other row's link. */
  request(position: number): number {
    return at(this.#ran.requests, position);
  }
  /** The positions in A of the group of one result row, ascending, in a fresh array. Empty when
   * no row of A has its key. Reads no other group. */
  group(position: number): number[] {
    const r = this.#ran;
    return groupOf(r, r.requested[at(r.requests, position)]!);
  }
  links(): SummaryLinks {
    const r = this.#ran;
    return {
      kind: "summarize",
      reducers: [...r.summ.reducers],
      requests: [...r.requests],
      groups: r.requests.map((k) => groupOf(r, r.requested[k]!)),
    };
  }
  /**
   * The positions in A, ascending, of every row of one result row's group whose collect term
   * produced one element (docs/alg2/3-15-collect.md, "Run and follow each element"), in a fresh
   * array. The result position is checked first, then the reducer position in declaration order
   * and its tag, then the element position in Set order. A bad position throws RangeError and a
   * reducer other than collect TypeError. Reads no other group or field and runs no term.
   */
  producers(position: number, reducer: number, element: number): number[] {
    const r = this.#ran;
    if (!isPosition(position) || position >= r.requests.length) throw new RangeError("no result row at that position");
    const k = r.requests[position]!;
    if (!isPosition(reducer) || reducer >= r.summ.tags.length) throw new RangeError("no reducer at that position");
    if (r.summ.tags[reducer] !== "collect") throw new TypeError("not a collect reducer");
    const field = r.fields[k * r.summ.collects + r.summ.ordinals[reducer]!];
    if (field === undefined || !isPosition(element) || element >= field.starts.length - 1) {
      throw new RangeError("no element at that position");
    }
    return field.producers.slice(field.starts[element]!, field.starts[element + 1]!);
  }
  /**
   * The positions in A of one result row's group in the order of one list or first field
   * (docs/alg2/3-50-ordered-choices.md, "Run and explain each choice"), in a fresh array: the written
   * order, every remaining tie broken by the entire A row ascending. Position i of a list came from
   * the i-th of them; the first is the winner of a first and the rest are the alternatives that lost.
   * Empty for an empty group. The result position is checked first, then the reducer position in
   * declaration order, then its tag. A bad position throws RangeError and a reducer other than list
   * or first TypeError. Costs the group's length; reads no other group or field and runs no term.
   */
  ordering(position: number, reducer: number): number[] {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "first");
    if (links === undefined) return [];
    if (links.positions !== null) return links.positions.slice();
    return groupOf(r, r.requested[k]!);
  }
  /**
   * The position in A of the winning row of one first field, or null when the group is empty. The
   * result position is checked first, then the reducer position, then its tag: a bad position
   * throws RangeError and a reducer other than first TypeError. Constant work.
   */
  winner(position: number, reducer: number): number | null {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "first", "first");
    if (links === undefined) return null;
    if (links.positions !== null) return links.positions[0]!;
    return r.sorted[r.starts[r.requested[k]!]!]!;
  }
  /**
   * The single position in A whose V produced one position of a list field, by the result position,
   * the reducer position in declaration order and the list position. Checked in that order: a bad
   * position throws RangeError, a reducer other than list TypeError. Constant work: no group scan,
   * no other field and no term runs.
   */
  listProducer(position: number, reducer: number, index: number): number {
    const r = this.#ran;
    const { k, links } = orderedField(r, position, reducer, "list", "list");
    const g = r.requested[k]!;
    const length = links === undefined ? 0 : r.starts[g + 1]! - r.starts[g]!;
    if (!isPosition(index) || index >= length) throw new RangeError("no list position at that position");
    if (links!.positions !== null) return links!.positions[index]!;
    return r.sorted[r.starts[g]! + index]!;
  }
  /** Counts of the retained order links and the order work of the list and first fields. */
  orderStorage(): OrderStorage {
    const r = this.#ran;
    let positions = 0;
    for (const o of r.orderings) if (o !== undefined && o.positions !== null) positions += o.positions.length;
    return { descriptors: r.orderings.length, positions, rowVisits: r.rowVisits, comparisons: r.comparisons };
  }
  /**
   * The group rows visited by the sum and mean fields after grouping, every row the numeric loop
   * reads counted once per field (docs/alg2/3-51-program-means.md, "Local work and stops"). With s
   * participating rows and q numeric fields this is exactly s × q; an empty requested group and an
   * unrequested row add nothing. Constant work.
   */
  numericVisits(): number { return this.#ran.numericVisits; }
  /** Counts of the retained requests and grouping index. */
  storage(): SummaryStorage {
    const r = this.#ran;
    let references = 0;
    for (const g of r.requested) if (g >= 0) references += 1;
    return { requests: r.requested.length, references, groups: r.starts.length - 1, positions: r.sorted.length };
  }
  /** Marks retained for value and order inspection and positions visited to set them. */
  inspectionStorage(): { readonly marks: number; readonly visits: number } {
    return { marks: this.#ran.membership.length, visits: this.#ran.membershipVisits };
  }
  /** Counts of the retained element links of the collect fields. */
  elementStorage(): ElementStorage {
    const r = this.#ran;
    let producers = 0;
    let boundaries = 0;
    for (const f of r.fields) {
      if (f === undefined) continue;
      producers += f.producers.length;
      boundaries += f.starts.length;
    }
    return { producers, boundaries, fields: r.fields.length };
  }
}

/** One list or first field of a result row, after the position, reducer and tag checks in that order. */
function orderedField(r: SummRan, position: number, reducer: number, a: ReducerTag, b: ReducerTag): { k: number; links: OrderLinks | undefined } {
  if (!isPosition(position) || position >= r.requests.length) throw new RangeError("no result row at that position");
  const k = r.requests[position]!;
  if (!isPosition(reducer) || reducer >= r.summ.tags.length) throw new RangeError("no reducer at that position");
  const tag = r.summ.tags[reducer];
  if (tag !== a && tag !== b) throw new TypeError(a === b ? `not a ${a} reducer` : `not a ${a} or ${b} reducer`);
  return { k, links: r.orderings[k * r.summ.ordered + r.summ.orderOrdinals[reducer]!] };
}

function groupOf(r: SummRan, g: number): number[] {
  return g < 0 ? [] : r.sorted.slice(r.starts[g]!, r.starts[g + 1]!);
}

/**
 * Runs a checked summary. See docs/alg2/3-11-count.md, 3-14-means.md and 3-15-collect.md.
 *
 * Check every binding once, including unused arguments. A fault gives invalid-binding.
 * Before grouping, reserve the result type, K's payload and one payload node per field
 * added to each request. After grouping, add one Number per sum or mean of a nonempty
 * group. Charge distinct collected elements as each field admits them.
 *
 * Evaluate E on every row of A in input order, even with no requests or reducers. A stable
 * sort and scan group the n positions in at most n⌈log₂ n⌉ + n − 1 comparisons for n > 0.
 * One merge walk matches m requests to g groups in at most m + g comparisons.
 *
 * Visit requests in K order and reducers in declaration order. Count gives the exact group
 * size. Each other reducer evaluates its own term once per group row in ascending A position.
 * Seed sums with the first term and add each later term immediately. Divide means by the
 * group size even for a singleton. Empty groups give None for both and an empty Set for
 * collect. With no reducers the rows are K's own rows.
 *
 * When key is the first field, K already gives the result order. Otherwise sort whole rows
 * in at most m⌈log₂ m⌉ comparisons, carrying their request positions along. All stages
 * share fresh step, component and arithmetic allowances. A stop keeps earlier charges
 * on the meter and throws ExecutionLimit without returning rows or links.
 */
export function runSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunSummaryResult {
  return runProgramSummary(summary, bindings, meter, undefined);
}

/**
 * runSummary in a program: every evaluated expression counts against the run's occurrences and the
 * result against the run's shared result nodes of expand, join, attach and summarize, checked at the same
 * points as the operation's own 65,536 nodes. The allowance is charged only on completion.
 *
 * Sum and mean (docs/alg2/3-51-program-means.md, "Local work and stops") run the same evaluator on
 * supplied rows, in an authorized run and in the calculation of a Basis. Each summary takes one
 * fresh arithmetic allowance of 1,048,576 units, shared by E, every V, the implicit additions and
 * the mean divisions, and charged at the actual reduced widths; additions and divisions spend units
 * only, never executed occurrences. Before grouping the minimum payload is checked, after grouping
 * one Number per nonempty requested group per numeric field, before any reducer runs. With s
 * participating rows, h nonempty requested groups and q numeric fields the fields evaluate s × q
 * terms, perform (s − h) × q additions and h divisions per mean field, and visit exactly s × q group
 * rows (numericVisits): an empty or unrequested group visits none, and no work is proportional to
 * all groups times all rows. Outside the meters: one running accumulator per current field, one
 * frozen Some per nonempty numeric field (its size cached), the visit counter, and the integers of
 * each intermediate sum, whose octets the arithmetic charges bound. A stop keeps every charge made.
 */
function runProgramSummary(
  summary: CheckedSummary,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunSummaryResult {
  const summ = openSummary(summary);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, summ.decls);
  if (supplied === undefined) return refused;
  const bound: Value[] = new Array(summ.decls.names.length);
  const reads: Node[] | undefined = sparse ? [summ.root] : undefined;
  if (reads !== undefined) {
    for (const t of summ.terms) if (t !== undefined) reads.push(t);
    for (const o of summ.orders) if (o !== undefined) for (const t of o) reads.push(t.node);
  }
  const params = placeBindings(vm, meter, summ.decls, supplied, bound, reads);
  if (params === undefined) return refused;
  const domainTy = summ.decls.types[summ.domainAt]!;
  const domain = params[summ.domainAt] as readonly P[];
  const input = params[summ.inputAt] as readonly P[];
  const r = summ.reducers.length;
  const q = summ.numeric;
  const m = domain.length;
  // The full result type, K's stored payload and r payload nodes per row. Before E runs.
  const ceiling = nodeCeiling(program);
  let total = typeNodes(summ.result) + payloadNodes(domainTy, domain) + m * r;
  sizeLimit(total, ceiling, program);
  const budget = freshBudget(program, ceiling);
  const keyTy = summ.key;
  const inputKeys: P[] = [];
  for (let i = 0; i < input.length; i += 1) inputKeys.push(evaluate(rowEnv(params, input[i]!, meter, budget), summ.root));
  const { sorted, starts, groupKeys } = groupPositions(vm, keyTy, inputKeys, budget);
  // K's rows are distinct records of one field, so their keys ascend strictly. Walk both orders.
  const requested: number[] = new Array(m);
  let nonempty = 0;
  let g = 0;
  for (let i = 0; i < m; i += 1) {
    const k = (domain[i] as readonly P[])[0]!;
    requested[i] = -1;
    while (g < groupKeys.length) {
      const order = element(vm, keyTy, groupKeys[g]!, k, budget);
      if (order > 0) break;
      if (order === 0) {
        requested[i] = g;
        nonempty += 1;
        g += 1;
        break;
      }
      g += 1;
    }
  }
  // Every sum and mean of a nonempty request is a Some holding one Number. Before any V runs.
  total += nonempty * q;
  sizeLimit(total, ceiling, program);
  // The index into each collect field, after the minimum size has bounded m × r.
  const c = summ.collects;
  const fields: (ElementLinks | undefined)[] = new Array(m * c).fill(undefined);
  // One order descriptor per request per list or first field, also bounded by m × r.
  const o = summ.ordered;
  const orderings: (OrderLinks | undefined)[] = new Array(m * o).fill(undefined);
  const inputRow = (summ.decls.types[summ.inputAt] as { of: Ty }).of;
  const work = { rowVisits: 0, comparisons: 0, numericVisits: 0 };
  // A count has no expression to inspect. Other reducers share one index across all fields.
  const membership = new Uint8Array(c + o + q === 0 ? 0 : input.length);
  let membershipVisits = 0;
  // One row per request, requests in K order and reducers in declaration order. No reducers: the
  // K row itself.
  const rows: P[] = new Array(m);
  for (let i = 0; i < m; i += 1) {
    if (r === 0) {
      rows[i] = domain[i]!;
      continue;
    }
    const k = (domain[i] as readonly P[])[0]!;
    const h = requested[i]!;
    const from = h < 0 ? 0 : starts[h]!;
    const to = h < 0 ? 0 : starts[h + 1]!;
    // K has distinct keys, so these ranges are disjoint. Mark the original A positions.
    if (membership.length !== 0) {
      for (let j = from; j < to; j += 1) {
        membership[sorted[j]!] = 1;
        membershipVisits += 1;
      }
    }
    const size = BigInt(to - from);
    const count: Num = Object.freeze({ n: size, d: 1n, wn: width(size), wd: 1 });
    const row: P[] = new Array(r + 1);
    row[summ.keyAt] = k;
    let nodes = 1 + payloadNodes(keyTy, k);
    for (let d = 0; d < r; d += 1) {
      const term = summ.terms[d];
      const tag = summ.tags[d];
      if (tag === "list" || tag === "first") {
        if (h < 0) {
          // A miss: an empty List or None, its one node already in the minimum.
          row[summ.slots[d]!] = tag === "list" ? EMPTY_LIST : NONE;
          nodes += 1;
          continue;
        }
        const chosen = choose(vm, params, input, inputRow, sorted, from, to, term, summ.orders[d]!, meter, budget, total, ceiling, program, work);
        total = chosen.total;
        row[summ.slots[d]!] = chosen.payload;
        nodes += chosen.size;
        orderings[i * o + summ.orderOrdinals[d]!] = chosen.links;
        continue;
      }
      if (term === undefined) {
        row[summ.slots[d]!] = count;
        nodes += 1;
        continue;
      }
      if (summ.tags[d] === "collect") {
        if (h < 0) {
          row[summ.slots[d]!] = EMPTY_SET;
          nodes += 1;
          continue;
        }
        // The minimum size already holds this field's Set node.
        const collected = collect(vm, params, input, sorted, from, to, term, meter, budget, total, ceiling, program);
        total = collected.total;
        row[summ.slots[d]!] = collected.set;
        nodes += collected.size;
        fields[i * c + summ.ordinals[d]!] = collected.links;
        continue;
      }
      if (h < 0) {
        row[summ.slots[d]!] = NONE;
        nodes += 1;
        continue;
      }
      // The first term is the running sum; each later term is added at once. Every group row is
      // visited once per numeric field, in ascending A position.
      work.numericVisits += 1;
      const env = rowEnv(params, input[sorted[from]!]!, meter, budget);
      let acc = evaluate(env, term) as Num;
      for (let s = from + 1; s < to; s += 1) {
        work.numericVisits += 1;
        const next = evaluate(rowEnv(params, input[sorted[s]!]!, meter, budget), term) as Num;
        acc = sum(env, acc, next, false);
      }
      if (summ.tags[d] === "mean") acc = quotient(env, acc, count)!;
      const some: Some = Object.freeze({ some: acc });
      payloadCounts.set(some, 2);
      row[summ.slots[d]!] = some;
      nodes += 2;
    }
    Object.freeze(row);
    payloadCounts.set(row, nodes);
    rows[i] = row;
  }
  const rowTy = (summ.result as { of: Ty }).of;
  const requests = summ.keyAt === 0
    ? rows.map((_, i) => i)
    : mergeSort(rows.map((_, i) => i), (i, j) => element(vm, rowTy, rows[i]!, rows[j]!, budget));
  const output: P[] = new Array(m);
  for (let j = 0; j < m; j += 1) {
    output[j] = rows[requests[j]!]!;
    ExpressionWork.summary(meter);
  }
  const { payload, result } = resultSet(summ.result, output, total);
  if (program !== undefined) program.nodes -= total;
  return {
    ok: true,
    run: makeSummaryRun(Object.freeze({
      summ,
      summary,
      bound: Object.freeze(bound),
      domain,
      input,
      result,
      output: payload,
      resultNodes: total,
      inputKeys: Object.freeze(inputKeys),
      sorted,
      starts,
      requested: Object.freeze(requested),
      membership,
      membershipVisits,
      requests: Object.freeze(requests),
      fields: Object.freeze(fields),
      orderings: Object.freeze(orderings),
      rowVisits: work.rowVisits, comparisons: work.comparisons, numericVisits: work.numericVisits,
    })),
  };
}

/** The payload of an empty Set: one node. */
const EMPTY_SET: readonly P[] = Object.freeze([]);
payloadCounts.set(EMPTY_SET, 1);
/** The payload of an empty List: one node. */
const EMPTY_LIST: readonly P[] = Object.freeze([]);
payloadCounts.set(EMPTY_LIST, 1);

/**
 * One list or first field of a nonempty group (docs/alg2/3-50-ordered-choices.md, "Run and explain
 * each choice" and "Work and stops"). The group's rows sorted[from] to sorted[to − 1] are visited in
 * ascending A position unless first has no terms. On each row a list evaluates V and charges its
 * full stored size before the order terms. Then every written order
 * term runs left to right, once per appearance, even on a singleton or where it never breaks a tie.
 * The keys are saved as they are evaluated, g × t for t terms, with no unchecked reservation.
 *
 * A nonempty order sorts the g decorated rows with at most g⌈log₂ g⌉ comparisons by merge sort,
 * comparing saved keys in written order by chapter 01, reversing only a descending term, and then
 * the entire A rows ascending. Every comparison charges its component visits. An empty order needs
 * no sort: ascending A position is whole-row order. A list keeps every value in its own position,
 * equal ones included. A first takes the least row whole and adds its full stored size after the
 * ordering. Sizes are cached on the payloads. Returns the payload, its size, the order links and the
 * new total.
 *
 * Costs outside the meters (docs/alg2/3-50-ordered-choices.md, "Work and stops"): per field the
 * saved values (g, list only) and keys (g × t), the offsets, merge scratch and ordered positions (g
 * each, only for a nonempty order), the list payload (g) and one frozen descriptor; the descriptor
 * index of the run is m × o. A nonempty order retains its g ordered positions; an empty order
 * retains none and reads the group's own slice. Inspection: winner and listProducer are constant
 * work, ordering costs the group's length; serialization charges the result's expanded bytes.
 */
function choose(
  vm: ValueWork,
  params: readonly P[],
  input: readonly P[],
  rowTy: Ty,
  sorted: readonly number[],
  from: number,
  to: number,
  value: Node | undefined,
  terms: readonly OrderTerm[],
  meter: ExpressionWork,
  budget: RunBudget,
  total: number,
  ceiling: number,
  program: ProgramOccurrences | undefined,
  work: { rowVisits: number; comparisons: number },
): { payload: P; size: number; links: OrderLinks; total: number } {
  const g = to - from;
  const t = terms.length;
  const values: P[] = [];
  const keys: P[] = [];
  let size = 1;
  // first([]) needs only the first position of the existing group. An unordered list still runs V.
  const visits = value === undefined && t === 0 ? 0 : g;
  for (let s = 0; s < visits; s += 1) {
    work.rowVisits += 1;
    const env = rowEnv(params, input[sorted[from + s]!]!, meter, budget);
    if (value !== undefined) {
      const v = evaluate(env, value);
      const n = payloadNodes(value.ty, v);
      total += n;
      sizeLimit(total, ceiling, program);
      size += n;
      values.push(v);
    }
    for (let j = 0; j < t; j += 1) keys.push(evaluate(env, terms[j]!.node));
  }
  let order: number[] | null = null;
  if (t > 0) {
    const ids: number[] = [];
    for (let s = 0; s < g; s += 1) ids.push(s);
    order = mergeSort(ids, (x, y) => {
      work.comparisons += 1;
      for (let j = 0; j < t; j += 1) {
        const term = terms[j]!;
        const k = element(vm, term.node.ty, keys[x * t + j]!, keys[y * t + j]!, budget);
        if (k !== 0) return term.desc ? -k : k;
      }
      return element(vm, rowTy, input[sorted[from + x]!]!, input[sorted[from + y]!]!, budget);
    });
  }
  const positions = order === null ? null : Object.freeze(order.map((s) => sorted[from + s]!));
  const links: OrderLinks = Object.freeze({ positions });
  if (value !== undefined) {
    const list = Object.freeze(order === null ? values : order.map((s) => values[s]!));
    payloadCounts.set(list, size);
    return { payload: list, size, links, total };
  }
  const winner = input[positions === null ? sorted[from]! : positions[0]!]!;
  const n = payloadNodes(rowTy, winner);
  total += n;
  sizeLimit(total, ceiling, program);
  size += n;
  const some: Some = Object.freeze({ some: winner });
  payloadCounts.set(some, size);
  return { payload: some, size, links, total };
}

/**
 * One collect field of a nonempty group (docs/alg2/3-15-collect.md, "Run and follow each
 * element"). V runs once per group row in ascending A position, sorted[from] to sorted[to − 1].
 * A stable merge sort orders those g values by chapter 01 in at most g⌈log2 g⌉ comparisons and at
 * most g − 1 more merge equal neighbours, so each element keeps its producers in ascending A
 * position. Each distinct element adds its stored expanded size to the running result total,
 * checked as it is admitted: an equal element adds nothing here, while the same element in another
 * field or request is charged there again. Scratch beyond the values is linear in g. Returns the
 * Set payload and its size, also cached, the element links and the new total.
 */
function collect(
  vm: ValueWork,
  params: readonly P[],
  input: readonly P[],
  sorted: readonly number[],
  from: number,
  to: number,
  term: Node,
  meter: ExpressionWork,
  budget: RunBudget,
  total: number,
  ceiling: number,
  program: ProgramOccurrences | undefined,
): { set: readonly P[]; size: number; links: ElementLinks; total: number } {
  const of = term.ty;
  const g = to - from;
  const values: P[] = new Array(g);
  for (let s = 0; s < g; s += 1) values[s] = evaluate(rowEnv(params, input[sorted[from + s]!]!, meter, budget), term);
  const order = mergeSort(values.map((_, s) => s), (x, y) => element(vm, of, values[x]!, values[y]!, budget));
  const elements: P[] = [];
  const producers: number[] = new Array(g);
  const starts: number[] = [];
  let size = 1;
  for (let t = 0; t < g; t += 1) {
    const v = values[order[t]!]!;
    producers[t] = sorted[from + order[t]!]!;
    if (elements.length > 0 && element(vm, of, elements[elements.length - 1]!, v, budget) === 0) continue;
    const n = payloadNodes(of, v);
    total += n;
    sizeLimit(total, ceiling, program);
    size += n;
    elements.push(v);
    starts.push(t);
  }
  starts.push(g);
  const set = Object.freeze(elements);
  payloadCounts.set(set, size);
  return { set, size, links: Object.freeze({ producers: Object.freeze(producers), starts: Object.freeze(starts) }), total };
}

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

// ---------------------------------------------------------------------------------------------
// Row matching before calculation (docs/alg2/4-11-basis-inputs.md)

/**
 * The field of a checked record by exact name, as an immutable checked Value sharing the record's
 * contents: no copy or validation. Records have at most a few fields here, compared by name in
 * order. Anything but a checked record, or an absent name, throws TypeError.
 */
export function recordField(record: Value, name: string, meter: ValueWork): Value {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  const t = r.type as Extract<Ty, { k: typeof RECORD }>;
  for (let i = 0; i < t.names.length; i += 1) {
    if (compareText(meter, t.names[i]!, name) === 0) return construct(t.types[i]!, (r.payload as readonly P[])[i]!);
  }
  throw new TypeError("no such field");
}

/** Whether a checked record has a field of exactly this name. Anything but a record throws TypeError. */
export function hasField(record: Value, name: string, meter: ValueWork): boolean {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  for (const n of (r.type as Extract<Ty, { k: typeof RECORD }>).names) if (compareText(meter, n, name) === 0) return true;
  return false;
}

/**
 * Canonical equality: exact type equality, then the payloads component by component. Numbers are
 * stored reduced with a positive denominator, so two are equal exactly when their numerators and
 * denominators are: no cross product, whatever their widths. Stops at the first difference.
 * Charges type checks, components, Text and byte octets and integer widths as comparisons do.
 */
export function sameCanonical(a: Value, b: Value, meter: ValueWork): boolean {
  const x = open(a);
  const y = open(b);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!typeEqual(meter, x.type, y.type)) return false;
  return equalPayload(meter, x.type, x.payload, y.payload);
}

function equalPayload(m: ValueWork, ty: Ty, a: P, b: P): boolean {
  ValueWork.component(m);
  const k = ty.k;
  if (k < TARGET) return equalScalar(m, k, a, b);
  switch (k) {
    case TARGET: {
      const x = a as Tgt;
      const y = b as Tgt;
      return x.v === y.v && equalScalar(m, x.v, x.p, y.p);
    }
    case OPTION:
      if (a === NONE || b === NONE) return a === b;
      return equalPayload(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some);
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!equalPayload(m, of, x[i]!, y[i]!)) return false;
      return true;
    }
    case RECORD:
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const x = a as readonly P[];
      const y = b as readonly P[];
      for (let i = 0; i < types.length; i += 1) if (!equalPayload(m, types[i]!, x[i]!, y[i]!)) return false;
      return true;
    }
    default:
      throw new Error("unreachable type code");
  }
}

function equalScalar(m: ValueWork, k: number, a: P, b: P): boolean {
  if (KINDS[k] === "number") {
    const x = a as Num;
    const y = b as Num;
    ValueWork.widths(m, Math.min(x.wn, y.wn) + Math.min(x.wd, y.wd));
    return x.n === y.n && x.d === y.d;
  }
  return scalarOrder(m, k, a, b) === 0;
}

/** A location key matches an External target at any version. Compare only the two key fields. */
export function matchesLocation(target: Value, scheme: Value, locator: Value, meter: ValueWork): boolean {
  const t = open(target);
  const s = open(scheme);
  const l = open(locator);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (t.type.k !== TARGET || KINDS[s.type.k] !== "text" || KINDS[l.type.k] !== "text") {
    throw new TypeError("expected a Target and two Text values");
  }
  const tagged = t.payload as Tgt;
  if (KINDS[tagged.v] !== "external") return false;
  const [a, b] = tagged.p as readonly string[];
  return compareText(meter, a!, s.payload as string) === 0 && compareText(meter, b!, l.payload as string) === 0;
}

/** A fresh copy of the octets of a checked Ref, Key or Entity. Anything else throws TypeError. */
export function scalarOctets(v: Value): Uint8Array {
  const t = open(v);
  const kind = t.type.k < TARGET ? KINDS[t.type.k] : undefined;
  if (kind !== "ref" && kind !== "key" && kind !== "entity") throw new TypeError("expected a checked Ref, Key or Entity");
  return new Uint8Array(t.payload as Uint8Array);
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

// ---------------------------------------------------------------------------------------------
// Strict unions (spec/alg2/04-coverage.md §4 "Strict read", docs/alg2/3-23-strict.md)
//
// buildUnion forms the union of the responses of one strict read from checked Sets alone. It is
// callable on its own, so it checks every Value invariant it relies on and every limit itself:
// the result is a valid Set of its type whatever checked inputs a caller supplies.

/** The checked union and its links. Every array is fresh and owned by the caller. */
export interface BuiltUnion {
  readonly value: Value;
  /** ranges[i]..ranges[i + 1] is the half-open result range of key i; length k + 1. */
  readonly ranges: Uint32Array;
  /** starts[r]..starts[r + 1] are the contributor pairs of result row r; length u + 1. */
  readonly starts: Uint32Array;
  /** The demand position of each contributor pair, ascending within each group; length s. */
  readonly demands: Uint32Array;
  /** The row position within that demand's own response; length s. */
  readonly rows: Uint32Array;
  /** The number of rows of each response, at its demand position; length k × c. */
  readonly sizes: Uint32Array;
  /** Expanded type and payload nodes of the result. */
  readonly nodes: number;
}

/**
 * The union of k × c checked responses for a checked key Set of k keys and c components. The
 * response at position i × c + j belongs to key i and component j. `empty` is a checked empty Set
 * whose element type is a record {key, value} with exactly the key Set's element type for key;
 * every response must have exactly that type.
 *
 * Checks in order: the handles and meters, `empty` and its key type, c, then k × c against
 * MAX_REPORTS (ExecutionLimit) before reading `responses`, then its length once and each entry
 * once. For each key, a balanced merge of adjacent runs in slot order compares whole rows by
 * chapter 01 and links equal rows as it goes, so each group lists its contributors in ascending
 * demand position. The last row of the previous nonempty range must precede the first row of the
 * next one (one boundary comparison each; TypeError otherwise). Each distinct row is sized once,
 * a shared key per emitted appearance, and the result must stay within MAX_NODES before each row
 * is admitted (ExecutionLimit). Row payloads are used as they are: nothing is copied, decoded or
 * revalidated.
 */
export function buildUnion(
  keys: Value,
  empty: Value,
  responses: readonly Value[],
  components: number,
  meter: ValueWork,
  work: StrictWork,
): BuiltUnion {
  const ks = open(keys);
  const es = open(empty);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  StrictWork.check(work);
  if (ks.type.k !== SET) throw new TypeError("the keys must be a checked Set");
  if (es.type.k !== SET || (es.payload as readonly P[]).length !== 0) throw new TypeError("the result type must be an empty checked Set");
  const ty = es.type;
  const rowTy = (ty as { of: Ty }).of;
  if (rowTy.k !== RECORD) throw new TypeError("a union row is a record {key, value}");
  const row = rowTy as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  if (row.names.length !== 2 || row.names[0] !== "key" || row.names[1] !== "value") {
    throw new TypeError("a union row is a record {key, value}");
  }
  if (!typeEqual(meter, row.types[0]!, (ks.type as { of: Ty }).of)) throw new TypeError("the key field must have the key type");
  if (typeof components !== "number" || !Number.isInteger(components) || components < 1) {
    throw new TypeError("a union has at least one component");
  }
  const items = ks.payload as readonly P[];
  const k = items.length;
  const c = components;
  if (c > MAX_REPORTS || k * c > MAX_REPORTS) throw new ExecutionLimit(`a strict read has more than ${MAX_REPORTS} demands`);

  // The responses: the length once, then each entry once.
  if (!Array.isArray(responses)) throw new TypeError("the responses must be an array");
  const count: unknown = responses.length;
  if (count !== k * c) throw new TypeError("one response per key and component");
  const sets: (readonly P[])[] = new Array(k * c);
  const sizes = new Uint32Array(k * c);
  let s = 0;
  for (let d = 0; d < k * c; d += 1) {
    if (!Object.hasOwn(responses, d)) throw new TypeError("a response is missing");
    const x: unknown = responses[d];
    if (typeof x !== "object" || x === null || !isChecked(x)) throw new TypeError("each response must be a checked Value");
    const r = open(x);
    if (r.type !== ty && !typeEqual(meter, r.type, ty)) throw new TypeError("a response has another type");
    const rows = r.payload as readonly P[];
    sets[d] = rows;
    sizes[d] = rows.length;
    s += rows.length;
    // Each real response row contains at least its 34-octet Ref. Direct callers can
    // repeat a checked Set without going through the joint input budget. Bound the
    // contributor arrays by the same necessary condition before allocating them.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a strict read");
  }
  StrictWork.receive(work, s);

  // One pair per received row, numbered in demand order then row order. A group is named by
  // its head pair, the lowest contributor; next links its pairs and tail[head] is its last.
  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  const base = new Uint32Array(k * c + 1);
  for (let d = 0, p = 0; d < k * c; d += 1) {
    base[d] = p;
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
    }
    base[d + 1] = p;
  }
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let p = 0; p < s; p += 1) tail[p] = p;
  const payloadOf = (g: number): P => sets[pairDemand[g]!]![pairRow[g]!]!;

  // Merge two adjacent runs: every contributor on the left has a lower slot than any on the right.
  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      StrictWork.comparison(work);
      const cmp = element(meter, rowTy, payloadOf(a), payloadOf(b));
      if (cmp < 0) {
        out[o++] = a;
        x += 1;
      } else if (cmp > 0) {
        out[o++] = b;
        y += 1;
      } else {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
        out[o++] = a;
        x += 1;
        y += 1;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  const heads: number[] = [];
  const ranges = new Uint32Array(k + 1);
  let last: P | undefined;
  for (let i = 0; i < k; i += 1) {
    let runs: Int32Array[] = [];
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      const run = new Int32Array(sizes[d]!);
      for (let t = 0; t < run.length; t += 1) run[t] = base[d]! + t;
      runs.push(run);
    }
    while (runs.length > 1) {
      const merged: Int32Array[] = [];
      for (let t = 0; t < runs.length; t += 2) merged.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
      runs = merged;
    }
    const groups = runs[0]!;
    if (groups.length > 0) {
      if (last !== undefined) {
        StrictWork.boundary(work);
        if (element(meter, rowTy, last, payloadOf(groups[0]!)) >= 0) {
          throw new TypeError("the rows of a later key must follow those of an earlier key");
        }
      }
      for (const g of groups) {
        const payload = payloadOf(g);
        total += payloadNodes(rowTy, payload);
        resultLimit(total);
        output.push(payload);
        heads.push(g);
      }
      last = output[output.length - 1];
    }
    ranges[i + 1] = output.length;
  }

  // Each range is sorted by key first. Equal endpoint keys therefore prove the
  // whole range belongs to this key, even for a direct call with no slot check.
  for (let i = 0; i < k; i += 1) {
    const start = ranges[i]!;
    const end = ranges[i + 1]!;
    if (start === end) continue;
    const matches = (at: number) => element(meter, row.types[0]!, items[i]!, (output[at] as readonly P[])[0]!) === 0;
    if (!matches(start) || (end > start + 1 && !matches(end - 1))) throw new TypeError("response rows belong to another key");
  }

  // The contributor pairs of each result row, following its links once.
  const u = output.length;
  const starts = new Uint32Array(u + 1);
  const demands = new Uint32Array(s);
  const rows = new Uint32Array(s);
  let w = 0;
  for (let r = 0; r < u; r += 1) {
    starts[r] = w;
    for (let p = heads[r]!; p !== -1; p = next[p]!) {
      demands[w] = pairDemand[p]!;
      rows[w] = pairRow[p]!;
      w += 1;
    }
  }
  starts[u] = w;
  if (w !== s) throw new Error("every received row belongs to exactly one group");
  const { result } = resultSet(ty, output, total);
  StrictWork.result(work, u, total, s);
  return { value: result, ranges, starts, demands, rows, sizes, nodes: total };
}

// ---------------------------------------------------------------------------------------------
// Whole discovery (spec/alg2/08-discovery.md §2, docs/alg2/3-26-whole.md)
//
// These helpers are callable on their own, so each checks the exact types it relies on. They read
// checked payloads directly: nothing is decoded, revalidated or reduced again.

const D_TEXT: Ty = SCALARS[2]!;
const D_REF: Ty = SCALARS[6]!;
const D_TARGET: Ty = SCALARS[TARGET]!;
const recordTy = (names: readonly string[], types: readonly Ty[]): Ty =>
  Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) });
/** Pointer of chapter 04 §2, its fields in name order: context, position, ref, role, target. */
const POINTER_TY = recordTy(["context", "position", "ref", "role", "target"], [Object.freeze({ k: OPTION, of: D_TEXT }), SCALARS[1]!, D_REF, D_TEXT, D_TARGET]);
const SEED_TY = recordTy(["ref"], [D_REF]);
const ROLE_TY = recordTy(["role"], [D_TEXT]);
const INCOMING_REF_KEY_TY = recordTy(["role", "target"], [D_TEXT, D_TARGET]);
const KEYS_TY: Ty = Object.freeze({ k: SET, of: INCOMING_REF_KEY_TY });
const REF_VARIANT = 6;
const OCCURRENCE_VARIANT = 9;

function setOf(m: ValueWork, value: { readonly type: Ty }, of: Ty): boolean {
  return value.type.k === SET && typeEqual(m, (value.type as { of: Ty }).of, of);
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
  if (!isUint8Array(address) || Reflect.get(Uint8Array.prototype, "length", address) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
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
  if (!isPointersResponse(meter, s.type)) throw new TypeError("expected a Set of {key {ref Ref}, value Pointer}");
  // Let calculation stop at the first impossible position without touching subsequent rows.
  function* positions() {
    for (const row of s.payload as readonly (readonly P[])[]) {
      const n = (row[1] as readonly P[])[1] as Num;
      yield n.d === 1n && n.n >= 0n ? n.n : null;
    }
  }
  return positions();
}

function isPointersResponse(m: ValueWork, ty: Ty): boolean {
  if (ty.k !== SET) return false;
  const row = (ty as { of: Ty }).of;
  if (row.k !== RECORD) return false;
  const r = row as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  return r.names.length === 2 && r.names[0] === "key" && r.names[1] === "value"
    && typeEqual(m, r.types[0]!, SEED_TY) && typeEqual(m, r.types[1]!, POINTER_TY);
}

/** The single key {ref = Ref(address)} of a pointers request, as a checked Set({ref Ref}). */
export function pointersKeys(address: Uint8Array, meter: ValueWork): Value {
  ValueWork.budget(meter); // Check the private brand even though the fixed schema needs no type comparison.
  if (!isUint8Array(address) || Reflect.get(Uint8Array.prototype, "length", address) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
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

function isIncomingResponse(m: ValueWork, ty: Ty): boolean {
  if (ty.k !== SET) return false;
  const row = (ty as { of: Ty }).of;
  if (row.k !== RECORD) return false;
  const r = row as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  return r.names.length === 2 && r.names[0] === "key" && r.names[1] === "value"
    && typeEqual(m, r.types[0]!, INCOMING_REF_KEY_TY) && typeEqual(m, r.types[1]!, POINTER_TY);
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
    if (!isUint8Array(x) || Reflect.get(Uint8Array.prototype, "length", x) !== 32) throw new TypeError("a Ref address is 32 octets");
    refs.push(new Uint8Array(x));
  }
  const compare = (a: Uint8Array, b: Uint8Array) => {
    DiscoverWork.sortComparison(work);
    return element(meter, D_REF, a, b);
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

  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  const runs0: Int32Array[] = [];
  for (let d = 0, p = 0; d < count; d += 1) {
    const run = new Int32Array(sizes[d]!);
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
      run[r] = p;
    }
    runs0.push(run);
  }
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let p = 0; p < s; p += 1) tail[p] = p;
  const valueOf = (g: number): P => sets[pairDemand[g]!]![pairRow[g]!]![1]!;

  // Merge two adjacent runs: every contributor on the left has a lower response position.
  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      DiscoverWork.comparison(work);
      const cmp = element(meter, ptr, valueOf(a), valueOf(b));
      if (cmp < 0) {
        out[o++] = a;
        x += 1;
      } else if (cmp > 0) {
        out[o++] = b;
        y += 1;
      } else {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
        out[o++] = a;
        x += 1;
        y += 1;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };
  let runs = runs0;
  while (runs.length > 1) {
    const merged: Int32Array[] = [];
    for (let t = 0; t < runs.length; t += 2) merged.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
    runs = merged;
  }
  const groups = runs.length === 0 ? new Int32Array(0) : runs[0]!;

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  for (const g of groups) {
    const payload = valueOf(g);
    total += payloadNodes(ptr, payload);
    resultLimit(total);
    output.push(payload);
  }
  const u = output.length;
  const starts = new Uint32Array(u + 1);
  const demands = new Uint32Array(s);
  const rows = new Uint32Array(s);
  let w = 0;
  for (let r = 0; r < u; r += 1) {
    starts[r] = w;
    for (let p = groups[r]!; p !== -1; p = next[p]!) {
      demands[w] = pairDemand[p]!;
      rows[w] = pairRow[p]!;
      w += 1;
    }
  }
  starts[u] = w;
  if (w !== s) throw new Error("every received row belongs to exactly one group");
  const { result } = resultSet(ty, output, total);
  DiscoverWork.result(work, u, total, s);
  return { value: result, starts, demands, rows, sizes, nodes: total };
}

// ---------------------------------------------------------------------------------------------
// One correction rule on a supplied matching group: spec/alg2/08-discovery.md §§3–4, 11 §4 and
// 10 §2 under docs/alg2/3-30-matching.md, and on supplied headers and signer sets under
// docs/alg2/3-32-endpoints.md.
//
// checkRule checks [tests, fallback] once against parameter declarations, with no data. It first
// resolves the pair type of the whole rule from explicit endpoint selections: source and target,
// plus each of sourceHeader, sourceSigners, targetHeader and targetSigners that some test or
// predicate selects directly on the pair. Each test E is a Bool on that pair record, and may use
// ["matching", predicate] wherever a Bool can occur. A predicate is a Bool on {p Pointer, pair}.
// ["pointer", predicate] has the same environment and runs on the rows of a prepared pointers(source)
// input (docs/alg2/3-35-source-pointers.md). bindRule binds the checked plan to checked Values
// once. Both judgment calls check the whole incoming group. judgeWithSource also takes the
// prepared input when needed. judgeRule and the traversals refuse rules that require it.
// Before each test, run every predicate on its own input and retain all satisfying indices.
// Each reached site reads whether its list is nonempty. Run every test, even after a winner.
// Retain the bound rule, pair, inputs, test outcomes, winner or fallback and witnesses.

/** The three dispositions of a correction rule (08 §3). */
export type RuleDisposition = "ignore" | "dispute" | "suppress";
const RULE_DISPOSITIONS: readonly RuleDisposition[] = Object.freeze(["ignore", "dispute", "suppress"]);
/** Tests of one rule and entries of one supplied group, inclusive. */
export const MAX_RULE_TESTS = MAX_EXPRESSION_OCCURRENCES;
export const MAX_GROUP_ENTRIES = MAX_POINTERS;
/** The largest authored position: one below the local body ceiling of 65,536 pointers. */
export const MAX_GROUP_POSITION = MAX_POINTERS - 1;

/** The pair record of an endpoint-free rule: {source Ref, target Ref}. */
const PAIR_TY = recordTy(["source", "target"], [D_REF, D_REF]);
/** The Header record of 04 §2, fields in Text order. */
const HEADER_TY = recordTy(
  ["author", "authored", "generation", "lower", "profile", "ref", "upper"],
  [SCALARS[7]!, optionOf(TIME), NUMBER, optionOf(TIME), D_TEXT, D_REF, optionOf(TIME)],
);
/** Payload position of ref in a Header. */
const HEADER_REF = 5;
const ENDPOINT_TYPES: readonly Ty[] = Object.freeze([
  optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }), optionOf(HEADER_TY), Object.freeze({ k: SET, of: SCALARS[7]! }),
]);

/** The fixed shape of one of the sixteen pair types (11 §4): its record, the rule predicate's
 * current row {p Pointer, pair}, the selected endpoint names in field order and payload positions. */
interface PairShape {
  /** Endpoint weights summed: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
  readonly mask: number;
  readonly ty: Ty;
  readonly env: Ty;
  readonly endpoints: readonly string[];
  /** Payload positions of target, sourceHeader and targetHeader, or -1 for an absent header. */
  readonly target: number;
  readonly sourceHeader: number;
  readonly targetHeader: number;
}

/** The sixteen pair shapes, each built once. Field order is Text order: source, sourceHeader,
 * sourceSigners, target, targetHeader, targetSigners. Internal: no declaration allowance. */
const PAIR_SHAPES: readonly PairShape[] = Object.freeze(Array.from({ length: 16 }, (_, mask): PairShape => {
  const names: string[] = ["source"];
  const types: Ty[] = [D_REF];
  const endpoints: string[] = [];
  let target = -1;
  let sourceHeader = -1;
  let targetHeader = -1;
  for (let e = 0; e < 4; e += 1) {
    if (e === 2) {
      target = names.length;
      names.push("target");
      types.push(D_REF);
    }
    if ((mask & (1 << e)) === 0) continue;
    if (e === 0) sourceHeader = names.length;
    if (e === 2) targetHeader = names.length;
    names.push(ENDPOINTS[e]!);
    types.push(ENDPOINT_TYPES[e]!);
    endpoints.push(ENDPOINTS[e]!);
  }
  const ty = mask === 0 ? PAIR_TY : recordTy(names, types);
  return Object.freeze({
    mask, ty, env: recordTy(["p", "pair"], [POINTER_TY, ty]), endpoints: Object.freeze(endpoints), target, sourceHeader, targetHeader,
  });
}));

/**
 * Counts for one phase of rule work, alongside the expression counts of `expressions`, which a
 * caller may share with other operations. Pass a fresh meter to each phase to see that phase alone.
 * The meter only accumulates: allowances are fresh in every call.
 */
export class RuleWork {
  readonly #expressions: ExpressionWork;
  #tests = 0;
  #sites = 0;
  #entries = 0;
  #runs = 0;
  #hits = 0;
  #resolved = 0;
  #headers = 0;
  #visits = 0;
  #keys = 0;
  #indexes = 0;
  #groups = 0;
  #lookups = 0;
  #keyComparisons = 0;
  #positions = 0;

  constructor(expressions: ExpressionWork = new ExpressionWork()) {
    // Check each private field now, even if a later bind refuses before doing any metered work.
    if (!(expressions instanceof ExpressionWork) || !Work.isWork(ValueWork.budget(ExpressionWork.valueMeter(expressions)))) {
      throw new TypeError("a RuleWork needs an ExpressionWork with genuine nested meters");
    }
    this.#expressions = expressions;
  }

  /** Expression occurrences checked and executed, lookups, nodes and arithmetic units. */
  get expressions() { return this.#expressions; }
  /** Tests read while checking, or tests whose expression ran while judging. */
  get tests() { return this.#tests; }
  /** Matching, pointer, exists and correlate forms checked, or sites whose predicate ran over its whole
   * input while judging: the group for matching, the source rows for pointer, the equal group for
   * exists and the equal group of every source row for correlate. */
  get sites() { return this.#sites; }
  /** Group entries read and validated. */
  get entries() { return this.#entries; }
  /** Predicate runs: one per matching site and group entry, one per pointer site and source row, one
   * per exists site and member of the group its key E found, and one per correlate combination tested:
   * a source row and a member of the group its key E found. */
  get predicateRuns() { return this.#runs; }
  /** Satisfying group, source or relation indices retained, summed over every site: one per
   * satisfying combination (i, j) at a correlate site. */
  get hits() { return this.#hits; }
  /** Syntax occurrences read by the resolution pass before typing, each shared input per
   * appearance (docs/alg2/3-32-endpoints.md). Typing counts its own checked occurrences. */
  get resolved() { return this.#resolved; }
  /** Present headers of a supplied pair checked against their own endpoint while validating. */
  get headers() { return this.#headers; }
  /** Visits of exists and correlate sites: one per site and judgment, hidden sites included
   * (docs/alg2/3-37-earlier-rows.md, 3-38-correlate.md). An exists visit evaluates its key E once, a
   * correlate visit once per source row. */
  get visits() { return this.#visits; }
  /** Evaluations of a key F: one per row of G when a session first visits the site. */
  get keys() { return this.#keys; }
  /** Indexes built: one per exists or correlate site per rule session that visits it. */
  get indexes() { return this.#indexes; }
  /** Groups of equal F keys formed in those indexes. */
  get groups() { return this.#groups; }
  /** Lookups of a key E in an index, hit or miss: one per exists visit, one per correlate source row. */
  get lookups() { return this.#lookups; }
  /** Whole-key comparisons outside expressions: the sort and grouping of each index and each lookup. */
  get keyComparisons() { return this.#keyComparisons; }
  /** G positions retained: one per row of each index built and one per hit of an exists or correlate
   * site. */
  get positions() { return this.#positions; }

  toJSON() {
    return {
      tests: this.#tests,
      sites: this.#sites,
      entries: this.#entries,
      predicateRuns: this.#runs,
      hits: this.#hits,
      resolved: this.#resolved,
      headers: this.#headers,
      visits: this.#visits,
      keys: this.#keys,
      indexes: this.#indexes,
      groups: this.#groups,
      lookups: this.#lookups,
      keyComparisons: this.#keyComparisons,
      positions: this.#positions,
      expressions: this.#expressions.toJSON(),
    };
  }

  static expressionMeter(m: RuleWork): ExpressionWork { return m.#expressions; }
  static test(m: RuleWork): void { m.#tests++; }
  static sites(m: RuleWork, n: number): void { m.#sites += n; }
  static entry(m: RuleWork): void { m.#entries++; }
  static run(m: RuleWork): void { m.#runs++; }
  static hit(m: RuleWork): void { m.#hits++; }
  static resolved(m: RuleWork): void { m.#resolved++; }
  static header(m: RuleWork): void { m.#headers++; }
  static visit(m: RuleWork): void { m.#visits++; }
  static key(m: RuleWork): void { m.#keys++; }
  static index(m: RuleWork, groups: number, positions: number): void {
    m.#indexes++;
    m.#groups += groups;
    m.#positions += positions;
  }
  static lookup(m: RuleWork): void { m.#lookups++; }
  static keyComparison(m: RuleWork): void { m.#keyComparisons++; }
  static positions(m: RuleWork, n: number): void { m.#positions += n; }
}

export type CheckRuleResult =
  | { readonly ok: true; readonly plan: CheckedRule }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type BindRuleResult =
  | { readonly ok: true; readonly rule: BoundRule }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/** What a checked rule shows before any binding. Fresh on every call. */
export interface RuleFields {
  readonly tests: number;
  readonly dispositions: RuleDisposition[];
  readonly fallback: RuleDisposition;
  /** Matching, pointer, exists and correlate forms of each test, unreachable ones included. */
  readonly sites: number[];
  /** Whether any test has a matching form. A pointer form never sets it: see ruleNeeds. */
  readonly matching: boolean;
  /** The declared parameter names in name order: the positions of ruleParameter. */
  readonly parameters: string[];
}

interface RulePlan {
  readonly decls: Declarations;
  /** Each test's E in test order. */
  readonly roots: readonly Node[];
  readonly dispositions: readonly RuleDisposition[];
  /** Each test's matching, pointer, exists and correlate sites in tree order. */
  readonly sites: readonly (readonly Site[])[];
  /** The first site of each test in the judgment's flat site array, then the total. */
  readonly base: readonly number[];
  /** The kind of each site in that flat order: MATCHING_SITE, POINTER_SITE, EXISTS_SITE or
   * CORRELATE_SITE. */
  readonly kinds: Uint8Array;
  /** Whether any site, reachable or not, is a matching form: the rule needs the incoming group. */
  readonly matching: boolean;
  /** Whether any site, reachable or not, is a pointer or correlate form: the rule needs
   * pointers(source). */
  readonly pointers: boolean;
  readonly fallback: RuleDisposition;
  /** The pair type resolved from the whole rule before typing. */
  readonly shape: PairShape;
  /** In a program rule (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the Set type of
   * each exists or correlate operand in one shared appearance order: test order, then tree order
   * within a test, repeats included. Appearance j is
   * bound after the declarations, at site relation decls.names.length + j, by bindProgramRule
   * alone, and has no name. Empty for a standalone rule. */
  readonly operands: readonly Ty[];
}

const checkedRule = Symbol("checked rule");
let makeRule: (plan: RulePlan) => CheckedRule;
let openRule: (value: unknown) => RulePlan;

/** One checked correction rule with its declarations. Immutable and reusable across bindings. */
export class CheckedRule {
  readonly #plan: RulePlan;
  private constructor(token: typeof checkedRule, plan: RulePlan) {
    if (token !== checkedRule) throw new TypeError("use checkRule to construct a CheckedRule");
    this.#plan = plan;
    Object.freeze(this);
  }
  static {
    makeRule = (plan) => new CheckedRule(checkedRule, plan);
    openRule = (value) => {
      if (typeof value !== "object" || value === null || !(#plan in value)) {
        throw new TypeError("expected a CheckedRule from checkRule");
      }
      return (value as CheckedRule).#plan;
    };
  }
}

/** A primitive Text ignore, dispute or suppress. */
function ruleDisposition(b: Build, x: unknown): RuleDisposition {
  if (typeof x !== "string") throw new Invalid();
  const at = RULE_DISPOSITIONS.indexOf(b.text(x) as RuleDisposition);
  if (at < 0) throw new Invalid();
  return RULE_DISPOSITIONS[at]!;
}

/**
 * Checks one rule [tests, fallback] (docs/alg2/3-30-matching.md, "Check once, bind, then judge", and
 * docs/alg2/3-32-endpoints.md, "One pair type before checking expressions"). The declarations come
 * first, as for checkExpression. Then one resolution pass reads the rule once per appearance into a
 * private snapshot: each test [E, disposition] left to right, E before its disposition, then the
 * fallback. It inspects every test, arm and predicate, checks shapes, levels and occurrence counts,
 * reads and checks each type supplied to `none`, and throws Unimplemented at an earlier-instruction
 * operand of exists or correlate; no expression form is deferred (docs/alg2/3-58-bytes.md). It collects every explicit
 * endpoint selection: field(row, name) in a test or in the key E of an exists form, and
 * field(field(row, "pair"), name) inside any predicate and in the key E of a correlate form. The key
 * F of either form selects none. Those fields join source and target in the pair type of the whole
 * rule (11 §4). Then typing checks each test's E from the snapshot in test order: Bool on that pair,
 * each matching or pointer predicate Bool on {p Pointer, pair}; for exists, E on the pair, F on a
 * row of its relation with exactly E's type, and the predicate Bool on {g, pair}
 * (docs/alg2/3-37-earlier-rows.md); for correlate, E on {p, pair}, F the same and the predicate Bool
 * on {g, p, pair} (docs/alg2/3-38-correlate.md). No syntax is read twice.
 * One allowance per rule of MAX_EXPRESSION_OCCURRENCES occurrences,
 * MAX_DECLARATION_NODES declaration nodes and MAX_CHECK_VISITS structural visits. Internal row types
 * draw on none. Each form counts one level and each of its expressions begins at the next level,
 * under MAX_EXPRESSION_LEVELS from each E at one. The relation operand of exists or correlate is no
 * occurrence.
 * More than MAX_RULE_TESTS tests stop before any is read. A fault gives invalid-program. Local
 * limits throw ExecutionLimit. Host errors propagate. Nothing executes.
 */
export function checkRule(
  rule: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: RuleWork = new RuleWork(),
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return checkRuleIn(rule, parameters, meter, undefined);
}

/**
 * checkRule for the rule item of one correct instruction of a program (docs/alg2/3-46-handoff.md,
 * "Check the instruction from bytes", items 2 and 3). The caller declares only the program's value
 * parameters, as checked program types. The same two passes read the decoded tree: the resolution
 * pass decodes each embedded literal pair and reads each `none` type item when it reaches them,
 * once, through the program's resolvers; typing then works from that snapshot. A binder also
 * avoids the program's whole namespace, later declarations included. At an exists or correlate form
 * in a test (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md) the pass checks its arity,
 * then resolves A once through
 * `operand`, the program's resolver of a relation parameter or an earlier result by exact label,
 * then reads E, F and the predicate; the resolved Set type occupies its expanded size in the
 * declaration allowance, and the appearance is bound later by bindProgramRule after the value
 * parameters, under no name. Without a resolver either form stops locally with Unimplemented
 * before reading its operands. A fault the pass already
 * found wins; a type error that only typing could find is not yet checked. The four forms nested
 * inside a correction form, and every other fault, give invalid-program.
 */
export function checkProgramRule(
  rule: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: RuleWork,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (operand !== undefined && typeof operand !== "function") throw new TypeError("the operand resolver must be a function");
  return checkRuleIn(rule, parameters, meter, openContext(context), operand);
}

function checkRuleIn(
  rule: unknown, parameters: unknown, meter: RuleWork, context: ProgramState | undefined,
  operand?: (A: unknown) => ProgramType | null,
): CheckRuleResult {
  const xm = RuleWork.expressionMeter(meter);
  const b = new Build(ExpressionWork.valueMeter(xm));
  try {
    const decls = declarations(b, xm, parameters, context !== undefined);
    ExpressionWork.declarationNodes(xm, MAX_NODES - b.remaining);
    if (!Array.isArray(rule)) throw new Invalid();
    const length: number = rule.length;
    if (length !== 2) throw new Invalid();
    const tests: unknown = rule[0];
    if (!Array.isArray(tests)) throw new Invalid();
    const count: number = tests.length;
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > MAX_RULE_TESTS) throw new ExecutionLimit(`a rule exceeds ${MAX_RULE_TESTS} tests`);
    // Resolution: one read of every appearance, before any type is checked.
    const r = new Resolve(b, xm, meter, context, operand);
    // Each test has at least one occurrence.
    r.requireOccurrences(count);
    const snapshots: Snap[] = [];
    const dispositions: RuleDisposition[] = [];
    for (let i = 0; i < count; i += 1) {
      const test: unknown = tests[i];
      if (!Array.isArray(test)) throw new Invalid();
      const arity: number = test.length;
      if (arity !== 2) throw new Invalid();
      RuleWork.test(meter);
      snapshots.push(resolve(r, test[0], 1, IN_TEST));
      dispositions.push(ruleDisposition(b, test[1]));
    }
    const fallback = ruleDisposition(b, rule[1]);
    const shape = PAIR_SHAPES[r.mask]!;
    // Typing, in test order, from the snapshot alone.
    const c = new Compile(b, xm, shape.ty, decls);
    c.env = shape.env;
    c.pair = shape.ty;
    c.context = context;
    if (context !== undefined) c.operands = r.operands;
    c.requireOccurrences(count);
    const roots: Node[] = [];
    const sites: (readonly Site[])[] = [];
    const base: number[] = [0];
    for (let i = 0; i < count; i += 1) {
      c.sites = [];
      const root = compile(c, snapshots[i], 1);
      if (root.ty.k !== BOOL.k) throw new Invalid();
      const own = Object.freeze(c.sites);
      c.sites = undefined;
      RuleWork.sites(meter, own.length);
      roots.push(root);
      sites.push(own);
      base.push(base[i]! + own.length);
    }
    // Both requirements are fixed here, by direct flags, so no later reader walks a tree again.
    const flat = Uint8Array.from(c.kinds);
    return {
      ok: true,
      plan: makeRule(Object.freeze({
        decls,
        roots: Object.freeze(roots),
        dispositions: Object.freeze(dispositions),
        sites: Object.freeze(sites),
        base: Object.freeze(base),
        kinds: flat,
        matching: flat.includes(MATCHING_SITE),
        // A correlate site needs pointers(source) too, even with an empty relation, and never the group.
        pointers: flat.includes(POINTER_SITE) || flat.includes(CORRELATE_SITE),
        fallback,
        shape,
        operands: Object.freeze(r.operands.slice()),
      })),
    };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/** One appearance of rule syntax as the resolution pass read it: a frozen private array in the
 * caller's shape. Literals keep their checked handles. A `none` holds its checked type. */
type Snap = readonly unknown[];

/** State of one resolution pass over a rule: the remaining occurrences shared by every test, the
 * arrays on the active path and the endpoint selections found so far. */
class Resolve {
  remaining = MAX_EXPRESSION_OCCURRENCES;
  mask = 0;
  readonly path = new Set<object>();
  readonly b: Build;
  readonly xm: ExpressionWork;
  readonly meter: RuleWork;
  /** In a program (docs/alg2/3-46-handoff.md), its resolvers of literal pairs and type items. */
  readonly context: ProgramState | undefined;
  /** In a program (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md), the resolver of an
   * exists or correlate operand A against the program's relation parameters and earlier results,
   * null for any fault. */
  readonly operand: ((A: unknown) => ProgramType | null) | undefined;
  /** The checked Set type of each exists or correlate operand resolved so far, in appearance order. */
  readonly operands: Ty[] = [];
  constructor(
    b: Build, xm: ExpressionWork, meter: RuleWork, context: ProgramState | undefined = undefined,
    operand: ((A: unknown) => ProgramType | null) | undefined = undefined,
  ) {
    this.b = b;
    this.xm = xm;
    this.meter = meter;
    this.context = context;
    this.operand = operand;
  }
  /** A supplied count of operands, each at least one occurrence, checked before any is read. */
  requireOccurrences(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
    if (count > this.remaining) {
      throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_OCCURRENCES} occurrences`);
    }
  }
}

/** A name, selector or variant code: copied only when primitive. Typing checks its value. */
function primitive(x: unknown): unknown {
  if ((typeof x === "object" && x !== null) || typeof x === "function") throw new Invalid();
  return x;
}

/** The endpoint weight of a selector, or 0. */
function endpointWeight(selector: unknown): number {
  if (typeof selector !== "string") return 0;
  const e = ENDPOINTS.indexOf(selector);
  return e < 0 ? 0 : 1 << e;
}

/** Where an appearance of rule syntax sits: in a test, inside a predicate of any correction form or the
 * key E of a correlate form, in the key E of an exists form or in the key F of either
 * (docs/alg2/3-37-earlier-rows.md, item 3, and docs/alg2/3-38-correlate.md, item 2). */
const IN_TEST = 0;
const IN_PREDICATE = 1;
const IN_PAIR_KEY = 2;
const IN_ROW_KEY = 3;

/**
 * Read one appearance of rule syntax into a snapshot (docs/alg2/3-32-endpoints.md, items 2 and 5,
 * and docs/alg2/3-37-earlier-rows.md, items 2 and 3). The same level, cycle, occurrence and arity
 * checks as typing, in the same order per node. Each index is read once, the relation operand of
 * exists and correlate included. No expression tag is deferred here (docs/alg2/3-57-occurrences.md).
 * Only the program path resolves earlier instruction operands. Records an explicit endpoint
 * selection on the pair: field(row, name) in a test or in an exists key E,
 * field(field(row, "pair"), name) inside any predicate or correlate key E, and none in a key F.
 */
function resolve(r: Resolve, syntax: unknown, level: number, mode: number): Snap {
  if (level > MAX_EXPRESSION_LEVELS) throw new ExecutionLimit(`an expression exceeds ${MAX_EXPRESSION_LEVELS} levels`);
  if (!Array.isArray(syntax)) throw new Invalid();
  if (r.path.has(syntax)) throw new Invalid(); // a cycle
  r.requireOccurrences(1);
  r.remaining--;
  RuleWork.resolved(r.meter);
  r.path.add(syntax);
  const length: number = syntax.length;
  if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
  const tag: unknown = syntax[0];
  const arity = (n: number) => {
    if (length !== n) throw new Invalid();
  };
  const next = (x: unknown) => resolve(r, x, level + 1, mode);
  let out: unknown[];
  switch (tag) {
    case "literal": {
      arity(2);
      let literal: unknown = syntax[1];
      // A program supplies the embedded [type, payload] item, decoded once, here.
      if (r.context !== undefined && Array.isArray(literal)) literal = r.context.literal(literal);
      if (typeof literal !== "object" || literal === null) throw new Invalid();
      if (!isChecked(literal)) {
        if (literal instanceof Value) throw new TypeError("expected a checked Value from makeValue");
        throw new Invalid();
      }
      out = [tag, literal];
      break;
    }
    case "row":
      arity(1);
      out = [tag];
      break;
    case "param":
    case "local":
      arity(2);
      out = [tag, primitive(syntax[1])];
      break;
    case "record": {
      arity(2);
      const fields: unknown = syntax[1];
      if (!Array.isArray(fields)) throw new Invalid();
      const count: number = fields.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) {
        const pair: unknown = fields[i];
        if (!Array.isArray(pair) || pair.length !== 2) throw new Invalid();
        const name = primitive(pair[0]);
        copy.push(Object.freeze([name, next(pair[1])]));
      }
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "tuple": {
      arity(2);
      const items: unknown = syntax[1];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      if (count === 0) throw new Invalid();
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, Object.freeze(copy)];
      break;
    }
    case "field": {
      arity(3);
      const of = next(syntax[1]);
      const selector = primitive(syntax[2]);
      // Only the two literal shapes of 11 §4 select an endpoint. Aliases, parameters, constructed
      // records and other rows never do, nor any selection in the key F of a relation row.
      const onPair = mode === IN_PREDICATE
        ? of[0] === "field" && of[2] === "pair" && (of[1] as Snap)[0] === "row"
        : mode !== IN_ROW_KEY && of[0] === "row";
      if (onPair) r.mask |= endpointWeight(selector);
      out = [tag, of, selector];
      break;
    }
    case "eq":
    case "ne":
    case "lt":
    case "le":
    case "gt":
    case "ge":
    case "member":
    case "prefix":
    case "occurrence":
    case "and":
    case "or":
    case "mul":
    case "add":
    case "sub":
    case "div": {
      arity(3);
      const left = next(syntax[1]);
      out = [tag, left, next(syntax[2])];
      break;
    }
    case "not":
    case "some":
      arity(2);
      out = [tag, next(syntax[1])];
      break;
    case "if": {
      arity(4);
      const condition = next(syntax[1]);
      const then = next(syntax[2]);
      out = [tag, condition, then, next(syntax[3])];
      break;
    }
    case "inject":
    case "is":
    case "extract": {
      arity(3);
      const v = primitive(syntax[1]);
      out = [tag, v, next(syntax[2])];
      break;
    }
    case "none": {
      arity(2);
      out = [tag, resolvedType(r, syntax[1])];
      break;
    }
    case "list":
    case "set": {
      // docs/alg2/3-52-collection-items.md, item 2: T is read here once, as for `none`, then the
      // items array, with room for its length before any entry is read. Each item keeps this
      // pass's mode, so a direct endpoint selection inside an item, chosen or not, is collected.
      arity(3);
      const of = resolvedType(r, syntax[1]);
      const items: unknown = syntax[2];
      if (!Array.isArray(items)) throw new Invalid();
      const count: number = items.length;
      r.requireOccurrences(count);
      const copy: Snap[] = [];
      for (let i = 0; i < count; i += 1) copy.push(next(items[i]));
      out = [tag, of, Object.freeze(copy)];
      break;
    }
    case "case": {
      arity(5);
      const option = next(syntax[1]);
      const absent = next(syntax[2]);
      const name = primitive(syntax[3]);
      out = [tag, option, absent, name, next(syntax[4])];
      break;
    }
    case "matching":
    case "pointer":
      // Only in a test, never inside an argument of a correction form (11 §4). Both predicates see
      // the same pair.
      if (mode !== IN_TEST) throw new Invalid();
      arity(2);
      out = [tag, resolve(r, syntax[1], level + 1, IN_PREDICATE)];
      break;
    case "exists":
    case "correlate": {
      if (mode !== IN_TEST) throw new Invalid();
      // In a program both forms resolve A through the program's operand resolver
      // (docs/alg2/3-48-program-grants.md and docs/alg2/3-49-program-correlate.md, item 1). Without
      // one, either form stops locally before its operands are read.
      if (r.context !== undefined && r.operand === undefined) {
        throw new Unimplemented(`the ${tag} form of a program rule is not implemented`);
      }
      arity(5);
      const operand: unknown = syntax[1];
      let A: Snap;
      if (r.context !== undefined) {
        // docs/alg2/3-48-program-grants.md, item 2, and docs/alg2/3-49-program-correlate.md, item 1: for
        // exists and correlate alike, A names a relation parameter or one earlier result,
        // resolved once per appearance against the program before E, F and the predicate. Its
        // checked Set type occupies its full expanded size in the rule's declaration allowance, as a
        // declared relation does. The snapshot keeps only the appearance number.
        const checked = r.operand!(operand);
        if (checked === null) throw new Invalid();
        const ty = openProgramType(checked);
        if (!(ty.k === SET && isRowType((ty as { of: Ty }).of))) throw new Invalid();
        const before = r.b.remaining;
        const size = typeNodes(ty);
        r.b.requireNodes(size);
        r.b.remaining -= size;
        ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
        A = Object.freeze([r.operands.length]);
        r.operands.push(ty);
      } else {
        // The relation operand, read once: [name], or a deferred [instructionName, resultLabel] with
        // two valid nonempty names. Typing looks the name up among the declarations.
        if (!Array.isArray(operand)) throw new Invalid();
        const width: number = operand.length;
        if (width === 2) {
          if (r.b.text(operand[0]) === "" || r.b.text(operand[1]) === "") throw new Invalid();
          throw new Unimplemented("an earlier-instruction operand is not implemented");
        }
        if (width !== 1) throw new Invalid();
        A = Object.freeze([primitive(operand[0])]);
      }
      // The key E of exists sees the pair itself; the key E of correlate sees {p, pair}, so only a
      // direct selection on row.pair is an endpoint there, as in a predicate.
      const E = resolve(r, syntax[2], level + 1, tag === "exists" ? IN_PAIR_KEY : IN_PREDICATE);
      const F = resolve(r, syntax[3], level + 1, IN_ROW_KEY);
      out = [tag, A, E, F, resolve(r, syntax[4], level + 1, IN_PREDICATE)];
      break;
    }
    default:
      throw new Invalid();
  }
  r.path.delete(syntax);
  return Object.freeze(out);
}

/**
 * The type supplied to `none`, `list` or `set` in a rule, read and checked once by the resolution
 * pass. It shares the allowance of the declarations. Typing reads the checked copy. A program
 * supplies the type item itself, read under the strict wire rules once, here.
 */
function resolvedType(r: Resolve, supplied: unknown): CheckedTypeInput {
  let input = supplied;
  if (r.context !== undefined) {
    input = r.context.type(input);
    if (input === null) throw new Invalid();
  }
  const before = r.b.remaining;
  const of = checkType(r.b, input, 1);
  ExpressionWork.declarationNodes(r.xm, before - r.b.remaining);
  return new CheckedTypeInput(of);
}

/** The resolved pair of a checked rule: its exact record type and the selected endpoint names in
 * field order. Read from the plan; no syntax or test is walked again. Fresh on every call. */
export interface RulePairFields {
  readonly type: ValueType;
  readonly endpoints: string[];
}

export function rulePair(plan: CheckedRule): RulePairFields {
  const shape = openRule(plan).shape;
  return { type: showType(shape.ty), endpoints: [...shape.endpoints] };
}

/** The plan's shape, read from what checking kept. No tree is walked again. */
export function inspectRule(plan: CheckedRule): RuleFields {
  const p = openRule(plan);
  return {
    tests: p.roots.length,
    dispositions: [...p.dispositions],
    fallback: p.fallback,
    sites: p.sites.map((s) => s.length),
    matching: p.matching,
    parameters: [...p.decls.names],
  };
}

/**
 * The distinct value parameter names a checked rule reads, in Text order: every test and every
 * site's predicate and keys, reachable or not. One lookup per node visited.
 */
export function ruleParameters(plan: CheckedRule, meter: ExpressionWork): string[] {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const p = openRule(plan);
  const seen = new Uint8Array(p.decls.names.length);
  const stack: Node[] = [...p.roots];
  for (const test of p.sites) {
    for (const site of test) {
      stack.push(site.predicate);
      if (site.left !== null) stack.push(site.left);
      if (site.right !== null) stack.push(site.right);
    }
  }
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(p.decls.names[i]!);
  return out;
}

/** The four kinds of correction site (docs/alg2/3-35-source-pointers.md, 3-37-earlier-rows.md and
 * 3-38-correlate.md). */
export type SiteKind = "matching" | "pointer" | "exists" | "correlate";
const SITE_KINDS: readonly SiteKind[] = Object.freeze(["matching", "pointer", "exists", "correlate"]);

/** The two independent inputs a checked rule needs beyond its pair. Fresh on every call. */
export interface RuleNeeds {
  /** A matching site anywhere, hidden ones included: the complete incoming group. */
  readonly matching: boolean;
  /** A pointer or correlate site anywhere, hidden ones included: one prepared pointers(source) input,
   * even when the relation of a correlate site is empty. */
  readonly pointers: boolean;
}

/** Both requirements, read from two flags fixed while checking. No tree or test is walked. */
export function ruleNeeds(plan: CheckedRule): RuleNeeds {
  const p = openRule(plan);
  return { matching: p.matching, pointers: p.pointers };
}

/** The kind of one site by test and zero-based site in tree order. Bad positions throw RangeError. */
export function ruleSite(plan: CheckedRule, test: number, site: number): SiteKind {
  const p = openRule(plan);
  return siteKind(p, test, site);
}

function siteKind(p: RulePlan, test: number, site: number): SiteKind {
  at(at(p.sites, test), site);
  return SITE_KINDS[p.kinds[p.base[test]! + site]!]!;
}

/** What a checked plan shows of one exists or correlate site. Fresh on every call. */
export interface ExistsSiteFields {
  /** The declared relation G by name, and its position among the declarations in name order. A
   * program operand has the empty name and position -1. Its appearance is available through
   * ruleOperand for exists or ruleCorrelateOperand for correlate. */
  readonly relation: string;
  readonly position: number;
  /** The common type of the keys E and F. */
  readonly key: ValueType;
}

/**
 * One exists site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-37-earlier-rows.md, item 4), or null for a site of another kind. Bad positions
 * throw RangeError. No tree is walked.
 */
export function ruleExists(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, EXISTS_SITE);
}

/**
 * One correlate site by test and zero-based site of any kind in tree order, read from the plan
 * (docs/alg2/3-38-correlate.md, item 3): its relation by name and checked position and the key type,
 * or null for a site of another kind. Bad positions throw RangeError. No tree is walked.
 */
export function ruleCorrelate(plan: CheckedRule, test: number, site: number): ExistsSiteFields | null {
  return relationSite(plan, test, site, CORRELATE_SITE);
}

function relationSite(plan: CheckedRule, test: number, site: number, kind: number): ExistsSiteFields | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind) return null;
  const g = siteRelation(p, x.relation);
  return { relation: g.name, position: g.position, key: showType(x.left!.ty) };
}

/** One test's disposition and site count of every kind, without reading any other test. */
export function ruleTest(plan: CheckedRule, test: number): { readonly disposition: RuleDisposition; readonly sites: number } {
  const p = openRule(plan);
  const disposition = at(p.dispositions, test);
  return { disposition, sites: p.sites[test]!.length };
}

interface Bound {
  readonly plan: RulePlan;
  readonly handle: CheckedRule;
  /** The declarations' payloads in name order, then the payloads of the program's relation operands. */
  readonly params: readonly P[];
  /** The caller's immutable Values in declaration (name) order. */
  readonly values: readonly Value[];
  /** A program rule's relation operands in appearance order, borrowed; empty otherwise. */
  readonly relations: readonly Value[];
}

const boundRule = Symbol("bound rule");
let makeBound: (bound: Bound) => BoundRule;
let openBound: (value: unknown) => Bound;

/** A checked rule bound to checked Values. Immutable and reusable across judgments. */
export class BoundRule {
  readonly #bound: Bound;
  private constructor(token: typeof boundRule, bound: Bound) {
    if (token !== boundRule) throw new TypeError("use bindRule to construct a BoundRule");
    this.#bound = bound;
    Object.freeze(this);
  }
  static {
    makeBound = (bound) => new BoundRule(boundRule, bound);
    openBound = (value) => {
      if (typeof value !== "object" || value === null || !(#bound in value)) {
        throw new TypeError("expected a BoundRule from bindRule");
      }
      return (value as BoundRule).#bound;
    };
  }
  /** The checked plan this binding used. */
  get plan(): CheckedRule { return this.#bound.handle; }
}

/**
 * Binds a checked rule by name, as runExpression binds (docs/alg2/3-3-row-keys.md). Every declared
 * parameter needs exactly one binding of its whole type, even when no test uses it. A missing,
 * extra, repeated, malformed or mistyped binding gives invalid-binding. More bindings than
 * declarations refuse before any entry is read. A forged Value throws TypeError. Nothing executes.
 */
export function bindRule(plan: CheckedRule, bindings: readonly Binding[], meter: RuleWork = new RuleWork()): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  const xm = RuleWork.expressionMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  // A program rule's relation operands have no name: only bindProgramRule supplies them.
  if (p.operands.length > 0) return refused;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  return { ok: true, rule: makeBound(Object.freeze({ plan: p, handle: plan, params, values: Object.freeze(values), relations: Object.freeze([]) })) };
}

/**
 * Binds a program rule (docs/alg2/3-48-program-grants.md, "Follow demand in both directions"): its
 * value parameters by name as bindRule binds them, then the actual Value of each exists or correlate operand in
 * appearance order, each borrowed and checked once against its checked Set type. A missing, extra
 * or mistyped relation gives invalid-binding. No relation is copied and nothing executes.
 */
export function bindProgramRule(
  plan: CheckedRule, bindings: readonly Binding[], relations: readonly Value[], meter: RuleWork,
): BindRuleResult {
  const p = openRule(plan);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  if (!Array.isArray(relations)) throw new TypeError("the relations must be an array of Values");
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, p.decls);
  if (supplied === undefined) return refused;
  const values: Value[] = new Array(p.decls.names.length);
  const params = placeBindings(vm, xm, p.decls, supplied, values);
  if (params === undefined) return refused;
  const own = relationPayloads(vm, p, relations);
  if (own === undefined) return refused;
  return {
    ok: true,
    rule: makeBound(Object.freeze({
      plan: p, handle: plan, params: Object.freeze([...params, ...own.payloads]), values: Object.freeze(values), relations: own.values,
    })),
  };
}

/** Each supplied relation operand of a program rule, read once and checked against its Set type. */
function relationPayloads(
  vm: ValueWork, p: RulePlan, relations: readonly unknown[],
): { readonly values: readonly Value[]; readonly payloads: readonly P[] } | undefined {
  const count: number = relations.length;
  if (count !== p.operands.length) return undefined;
  const values: Value[] = [];
  const payloads: P[] = [];
  for (let j = 0; j < count; j += 1) {
    const x: unknown = relations[j];
    const opened = open(x);
    if (!typeEqual(vm, p.operands[j]!, opened.type)) return undefined;
    values.push(x as Value);
    payloads.push(opened.payload);
  }
  return { values: Object.freeze(values), payloads: Object.freeze(payloads) };
}

/** The bound Value of a site's relation: a declaration, or a program rule's relation operand. */
function boundRelation(b: Bound, relation: number): Value {
  const n = b.plan.decls.names.length;
  return relation < n ? b.values[relation]! : b.relations[relation - n]!;
}

/** The declared name and row type of a site's relation. A program rule's relation operand has the
 * empty name, which no declaration can carry, and position -1. */
function siteRelation(p: RulePlan, relation: number): { readonly name: string; readonly position: number; readonly row: Ty } {
  const n = p.decls.names.length;
  if (relation < n) return { name: p.decls.names[relation]!, position: relation, row: (p.decls.types[relation] as { of: Ty }).of };
  return { name: "", position: -1, row: (p.operands[relation - n] as { of: Ty }).of };
}

/**
 * The exists operand of one site of a program rule (docs/alg2/3-48-program-grants.md, item 4): its
 * appearance number in test then tree order, so operand 2 + j of its correct instruction, or null
 * for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, EXISTS_SITE);
}

/**
 * The operand of one correlate site of a program rule (docs/alg2/3-49-program-correlate.md, item 3):
 * its appearance number in the same order as the exists operands, so operand 2 + j of its correct
 * instruction, or null for a site of another kind or a standalone rule. Bad positions throw RangeError.
 */
export function ruleCorrelateOperand(plan: CheckedRule, test: number, site: number): number | null {
  return siteOperand(plan, test, site, CORRELATE_SITE);
}

function siteOperand(plan: CheckedRule, test: number, site: number, kind: number): number | null {
  const p = openRule(plan);
  const x = at(at(p.sites, test), site);
  if (x.kind !== kind || x.relation < p.decls.names.length) return null;
  return x.relation - p.decls.names.length;
}

/** The number of exists and correlate operands of a program rule: 0 for a standalone rule. */
export function ruleOperands(plan: CheckedRule): number {
  return openRule(plan).operands.length;
}

/** The bound Value at one position of the checked declarations, which are in name order. */
export function ruleParameter(rule: BoundRule, position: number): Value {
  return at(openBound(rule).values, position);
}

/** The allowances of one judgment. Only tests lower them; none can be raised. */
export interface RuleLimits {
  readonly steps: number;
  readonly components: number;
  readonly units: number;
}
export { RULE_LIMITS };

function ruleBudget(limits: unknown): RunBudget {
  if (typeof limits !== "object" || limits === null) throw new TypeError("the limits must be RuleLimits");
  const lowered = (n: unknown, max: number): number => {
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > max) {
      throw new TypeError("a private limit can only be lowered");
    }
    return n;
  };
  const l = limits as Record<string, unknown>;
  return {
    steps: lowered(l.steps, MAX_OPERATION_STEPS),
    components: lowered(l.components, MAX_OPERATION_COMPONENTS),
    units: lowered(l.units, MAX_ARITHMETIC_UNITS),
    ceiling: MAX_NODES,
    octets: MAX_CONVERSION_OCTETS,
  };
}

interface Judged {
  readonly bound: Bound;
  readonly rule: BoundRule;
  readonly pair: Value;
  readonly group: readonly Value[];
  /** The prepared pointers(source) input exactly when the rule has a pointer or correlate site, else
   * null. */
  readonly source: SourcePointers | null;
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  /** The satisfying indices of each site, flat in test then tree order: group entries, source rows,
   * for an exists site zero-based positions in its relation G and for a correlate site each source
   * row with at least one satisfying combination, once in ascending order. */
  readonly hits: readonly (readonly number[])[];
  /** What each exists or correlate site found, flat in the same order, or null at a matching or
   * pointer site. The plan's site kind tells which. */
  readonly exists: readonly (ExistsFound | CorrelateFound | null)[];
}

/**
 * The index of one exists or correlate site in one rule session
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3) holds the borrowed rows of its bound relation G in typed order, the key F of
 * each row in the same order, and the stable grouping of 3.6 over those keys. Group i holds the G
 * positions sorted[starts[i]..starts[i + 1]) in ascending order. Built once, on the site's first
 * visit in the session, and shared by every later pair and visit of that session. A standalone
 * judgment and each new correction start a fresh session.
 */
interface ExistsIndex {
  readonly rows: readonly P[];
  readonly keys: readonly P[];
  readonly groupKeys: readonly P[];
  readonly sorted: readonly number[];
  readonly starts: readonly number[];
  /** The group of each G position, recorded once while the index is built (docs/alg2/3-55-rule-items.md,
   * "Work and storage"): a rule inspection decides membership in one read. One integer per row. */
  readonly groupOf: Int32Array;
}

/** What one judgment found at one exists site: the shared index, its own key E and the group of
 * equal F keys, or -1 for a miss. Its hits are in Judged.hits. */
interface ExistsFound {
  readonly index: ExistsIndex;
  readonly key: P;
  readonly group: number;
}

/**
 * What one judgment found at one correlate site (docs/alg2/3-38-correlate.md): the shared index and,
 * for each source row i of the judgment's prepared input in typed order, its typed key E and its
 * equal group, or -1 for a miss. The hits of row i are the G positions
 * positions[starts[i]..starts[i + 1]), ascending. One record per site and judgment, q keys and
 * groups, q + 1 starts and one position per hit: O(q + h) beyond the shared index.
 */
interface CorrelateFound {
  readonly index: ExistsIndex;
  readonly keys: readonly P[];
  readonly groups: Int32Array;
  readonly starts: Int32Array;
  readonly positions: Int32Array;
}

/** One rule session: one slot per site in the plan's flat order for the index of an exists or
 * correlate site. Keyed by session and site alone, never by plan, meter or syntax object. */
interface RuleSession {
  readonly indexes: (ExistsIndex | undefined)[];
}

function newSession(plan: RulePlan): RuleSession {
  return { indexes: new Array<ExistsIndex | undefined>(plan.base[plan.base.length - 1]!) };
}

const ruleJudgment = Symbol("rule judgment");
let makeJudgment: (judged: Judged) => RuleJudgment;
let openJudgment: (value: unknown) => Judged;

/** One judgment: the bound rule, its inputs, every test outcome and every site's witnesses. */
export class RuleJudgment {
  readonly #judged: Judged;
  private constructor(token: typeof ruleJudgment, judged: Judged) {
    if (token !== ruleJudgment) throw new TypeError("use judgeRule to construct a RuleJudgment");
    this.#judged = judged;
    Object.freeze(this);
  }
  static {
    makeJudgment = (judged) => new RuleJudgment(ruleJudgment, judged);
    openJudgment = (value) => {
      if (typeof value !== "object" || value === null || !(#judged in value)) {
        throw new TypeError("expected a RuleJudgment from judgeRule");
      }
      return (value as RuleJudgment).#judged;
    };
  }
}

/** The outcome of one judgment, fresh on every call. */
export interface JudgmentFields {
  readonly disposition: RuleDisposition;
  /** The first true test, or null when the fallback acts. */
  readonly winner: number | null;
  /** Every test's Bool in test order. */
  readonly tests: boolean[];
  /** Group entries supplied. */
  readonly entries: number;
}

/** One site of one test: its Bool and its satisfying indices in input order, group entries for a
 * matching site, typed source rows for a pointer site, zero-based positions in G for an exists site
 * and source rows with a satisfying combination for a correlate site (judgmentSiteKind tells which;
 * judgmentExists and judgmentCorrelate add the keys, complete groups and combinations). */
export interface SiteFields {
  readonly matched: boolean;
  readonly witnesses: number[];
}

/**
 * Judges one ordered pair under a bound rule (docs/alg2/3-30-matching.md, items 5 and 6, and
 * docs/alg2/3-32-endpoints.md, "Judge a supplied pair"). The pair must be a checked Value of exactly
 * the rule's resolved pair type, even for fields no test evaluates. Each present header's ref must
 * be its own endpoint; source and target are never compared with each other. None and an empty
 * signer set are ordinary values. The caller supplies complete, verified evidence: no body or
 * proof is checked here. The group is a nonempty array of checked Pointer
 * Values, one per matching authored position across all stores, in strictly increasing position
 * order. Each entry's ref is the source, its target is Ref(target), its role is nonempty, its
 * context is None or nonempty Text, and its position is an integer from 0 to MAX_GROUP_POSITION.
 * More than MAX_GROUP_ENTRIES entries stop before any is read. The whole group is checked before
 * anything runs; a fault throws TypeError. Then for each test in order, each matching predicate
 * runs once on every entry and each exists site runs as existsSite describes, in tree order, then E
 * runs once. Every test runs. The first true test selects its disposition, or the fallback acts.
 * Each call is a fresh rule session: an exists index is built on the site's first visit and kept
 * only by this judgment (docs/alg2/3-37-earlier-rows.md). One fresh allowance per call of steps,
 * comparison components and arithmetic units, shared by every key, sort, lookup, predicate run and
 * every E. A stop throws ExecutionLimit with no judgment. Host errors propagate. A rule with a
 * pointer or correlate form throws Unimplemented right after the handle check: use judgeWithSource.
 */
export function judgeRule(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  // This call has no source input. A rule with a pointer or correlate site stops before the meter, the limits,
  // the pair or the group is read (docs/alg2/3-35-source-pointers.md).
  refusePointers(bound);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), null, newSession(bound.plan));
}

/** The older entry points have no source input: a rule needing one stops with Unimplemented. */
function refusePointers(bound: Bound): void {
  if (bound.plan.pointers) {
    throw new Unimplemented("a rule with a pointer or correlate form needs a prepared source input: use judgeWithSource");
  }
}

/**
 * Judges one ordered pair as judgeRule does, with a prepared pointers(source) input
 * (docs/alg2/3-35-source-pointers.md, items 4 to 6). Pass the input exactly when the rule has a
 * pointer or correlate site, hidden ones included, and null otherwise: a missing or extra input is
 * TypeError.
 * Checks, in order: the rule handle, the meter, the limits, the input handle, the pair with its
 * headers, the input's Ref against pair.source (even for an empty input), then the whole nonempty
 * incoming group in increasing authored position order, even with no matching site. Nothing runs
 * before every check passes. Neither input is filled from the other or compared with it.
 *
 * Then for each test in order, every site of the four kinds runs in tree order. A matching site runs
 * its predicate on {p, pair} for every group entry, a pointer site for every source row in typed row
 * order, p bound to the row's Pointer. An exists site runs as existsSite describes. A correlate site
 * runs as correlateSite describes: for every source row its key E on {p, pair}, a lookup in the
 * site's index of G, and its predicate on {g, p, pair} for every member of the equal group. Every
 * satisfying index or combination is kept. An empty input or relation gives false and no hits. Then
 * E runs, reading only whether each site has a hit. Every test runs. Each call is a fresh rule
 * session. One fresh allowance per call of steps, comparison components and arithmetic units covers
 * every key, sort, lookup, predicate run of every kind and every E. A stop throws ExecutionLimit with
 * no judgment. Host errors propagate.
 */
export function judgeWithSource(
  rule: BoundRule,
  pair: Value,
  group: readonly Value[],
  source: SourcePointers | null,
  meter: RuleWork = new RuleWork(),
  limits: RuleLimits = RULE_LIMITS,
): RuleJudgment {
  const bound = openBound(rule);
  if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
  return judgeResolved(bound, rule, pair, group, meter, ruleBudget(limits), source, newSession(bound.plan));
}

// Both supplied pairs and pairs built during traversal must pass the same header and group checks.
function judgeResolved(
  bound: Bound, rule: BoundRule, pair: Value, group: readonly Value[], meter: RuleWork, budget: RunBudget,
  source: SourcePointers | null, session: RuleSession,
): RuleJudgment {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  if (bound.plan.pointers !== (source !== null)) {
    throw new TypeError("supply a prepared source input exactly when the rule has a pointer or correlate form");
  }
  const s = source === null ? null : openSource(source);
  const p = open(pair);
  const shape = bound.plan.shape;
  if (!typeEqual(vm, shape.ty, p.type)) throw new TypeError("the pair must have exactly the rule's resolved pair type");
  // Each present header names its own endpoint. Source and target are never compared here.
  const fields = p.payload as readonly P[];
  for (const [at, end] of [[shape.sourceHeader, 0], [shape.targetHeader, shape.target]] as const) {
    if (at < 0 || fields[at] === NONE) continue;
    RuleWork.header(meter);
    const header = (fields[at] as Some).some as readonly P[];
    if (element(vm, D_REF, header[HEADER_REF]!, fields[end]!) !== 0) {
      throw new TypeError(`the ${ENDPOINTS[end === 0 ? 0 : 2]} ref is not the pair's ${end === 0 ? "source" : "target"}`);
    }
  }
  // The prepared input answers pointers(n) for exactly n = pair.source, even when it is empty.
  if (s !== null && element(vm, D_REF, s.address, fields[0]!) !== 0) {
    throw new TypeError("the source input is for another Ref than the pair's source");
  }
  return judgeGroup(bound, rule, pair, group, meter, budget, session, source, s);
}

// An incoming group determines its own pair. Standalone callers supply a pair to check against.
// Both paths check every entry before running a test. Validation never spends the expression budget.
function judgeGroup(
  bound: Bound, rule: BoundRule, supplied: Value | null, group: unknown, meter: RuleWork, budget: RunBudget,
  session: RuleSession, source: SourcePointers | null = null, s: SourceState | null = null,
): RuleJudgment {
  const vm = ExpressionWork.valueMeter(RuleWork.expressionMeter(meter));
  const { pair, values, payloads } = readGroup(vm, meter, supplied, bound.plan.shape, group);
  const rows = s === null ? null : s.pointers;
  const { outcomes, winner, hits, exists } = judge(bound.plan, bound.params, open(pair).payload, payloads, rows, meter, budget, session);
  return makeJudgment(Object.freeze({ bound, rule, pair, group: values, source, outcomes, winner, hits, exists }));
}

/** Read and check the whole group once. Each entry is read once and kept as the caller's Value. */
function readGroup(
  vm: ValueWork,
  meter: RuleWork,
  pair: Value | null,
  shape: PairShape,
  group: unknown,
): { pair: Value; values: readonly Value[]; payloads: readonly (readonly P[])[] } {
  if (!Array.isArray(group)) throw new TypeError("the group must be an array of Pointer Values");
  const count: unknown = group.length;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new TypeError("invalid array length");
  if (count > MAX_GROUP_ENTRIES) throw new ExecutionLimit(`a group exceeds ${MAX_GROUP_ENTRIES} entries`);
  if (count === 0) throw new TypeError("a matching group has at least one entry");
  // Source and target by their actual payload positions in the resolved pair.
  let endpoints: readonly P[] | null = null;
  if (pair !== null) {
    const fields = open(pair).payload as readonly P[];
    const target = fields[shape.target];
    // A wrong offset could send an Option or a signer set to the octet comparator.
    if (!isUint8Array(target)) throw new Error("the resolved target position must hold a Ref");
    endpoints = Object.freeze([fields[0]!, target]);
  }
  const values: Value[] = [];
  const payloads: (readonly P[])[] = [];
  let last = -1;
  for (let i = 0; i < count; i += 1) {
    if (!Object.hasOwn(group, i)) throw new TypeError("a group entry is missing");
    const entry: unknown = group[i];
    RuleWork.entry(meter);
    const e = open(entry);
    if (!typeEqual(vm, POINTER_TY, e.type)) throw new TypeError("a group entry must be a Pointer");
    const [context, position, ref, role, at] = e.payload as readonly P[];
    const t = at as Tgt;
    if (endpoints === null) {
      if (t.v !== REF_VARIANT) throw new TypeError("a correction must target a Ref");
      // Only an endpoint-free rule reaches here: startRule refuses any other.
      endpoints = Object.freeze([ref!, t.p]);
      pair = construct(shape.ty, endpoints);
    }
    if (element(vm, D_REF, ref!, endpoints[0]!) !== 0) throw new TypeError("a group entry is not from the pair's source");
    if (t.v !== REF_VARIANT || element(vm, D_REF, t.p, endpoints[1]!) !== 0) {
      throw new TypeError("a group entry does not target Ref(target)");
    }
    if (role === "") throw new TypeError("a group entry has an empty role");
    if (context !== NONE && (context as Some).some === "") throw new TypeError("a group entry has Some empty context");
    const n = position as Num;
    if (n.d !== 1n || n.n < 0n || n.n > BigInt(MAX_GROUP_POSITION)) {
      throw new TypeError(`a group position is not an integer from 0 to ${MAX_GROUP_POSITION}`);
    }
    const z = Number(n.n);
    if (z <= last) throw new TypeError("group positions must strictly increase");
    last = z;
    values.push(entry as Value);
    payloads.push(e.payload as readonly P[]);
  }
  return { pair: pair!, values: Object.freeze(values), payloads };
}

/**
 * The tests of one judgment under the caller's allowances. Each environment borrows the entry's
 * and the pair's checked payloads. Only actual hits are stored. A later instruction can pass its
 * own shared budget here, and its session, whose relation indexes outlive this judgment.
 */
function judge(
  plan: RulePlan,
  params: readonly P[],
  pair: P,
  entries: readonly (readonly P[])[],
  sources: readonly (readonly P[])[] | null,
  meter: RuleWork,
  budget: RunBudget,
  session: RuleSession,
  counts?: CalculationVisitHooks["counts"],
): {
  outcomes: readonly boolean[]; winner: number; hits: readonly (readonly number[])[];
  exists: readonly (ExistsFound | CorrelateFound | null)[];
} {
  const xm = RuleWork.expressionMeter(meter);
  // One environment per group entry and one per source row, each built once per judgment and
  // shared by every site of its kind. A pointer site never sees the group, nor a matching site
  // the source rows. An exists site builds its own environment for each member of its group. A
  // correlate site evaluates E on the shared source row environments and builds one {g, p, pair}
  // for each combination it tests.
  const envs: P[] = entries.map((p): P => Object.freeze<P[]>([p, pair]));
  const rows: P[] | null = sources === null ? null : sources.map((p): P => Object.freeze<P[]>([p, pair]));
  const outcomes: boolean[] = [];
  const hits: (readonly number[])[] = [];
  const exists: (ExistsFound | CorrelateFound | null)[] = [];
  let winner = -1;
  for (let t = 0; t < plan.roots.length; t += 1) {
    const matches: boolean[] = [];
    let flat = plan.base[t]!;
    for (const site of plan.sites[t]!) {
      const k = flat++;
      if (site.kind === EXISTS_SITE) {
        const found = existsSite(site, k, params, pair, meter, budget, session);
        RuleWork.sites(meter, 1);
        hits.push(found.hits);
        exists.push(found.found);
        matches.push(found.hits.length > 0);
        continue;
      }
      if (site.kind === CORRELATE_SITE) {
        if (rows === null) throw new Error("a correlate site runs only with a checked source input");
        const found = correlateSite(site, k, params, pair, rows, meter, budget, session);
        RuleWork.sites(meter, 1);
        hits.push(found.witnesses);
        exists.push(found.found);
        matches.push(found.witnesses.length > 0);
        continue;
      }
      const pointer = site.kind === POINTER_SITE;
      if (pointer && rows === null) throw new Error("a pointer site runs only with a checked source input");
      const domain = pointer ? rows! : envs;
      const found: number[] = [];
      for (let i = 0; i < domain.length; i += 1) {
        RuleWork.run(meter);
        if (pointer && counts) counts.pointerRuns++;
        const env: Env = { row: domain[i], params, locals: [], xm, budget, arithmetic: budget };
        if (evaluate(env, site.predicate) === true) {
          found.push(i);
          RuleWork.hit(meter);
          if (pointer && counts) counts.pointerHits++;
        }
      }
      RuleWork.sites(meter, 1);
      hits.push(Object.freeze(found));
      exists.push(null);
      matches.push(found.length > 0);
    }
    RuleWork.test(meter);
    const env: Env = { row: pair, params, locals: [], xm, budget, arithmetic: budget, matches };
    const outcome = evaluate(env, plan.roots[t]!) === true;
    outcomes.push(outcome);
    if (outcome && winner < 0) winner = t;
  }
  return { outcomes: Object.freeze(outcomes), winner, hits: Object.freeze(hits), exists: Object.freeze(exists) };
}

/**
 * One visit of one exists site (docs/alg2/3-37-earlier-rows.md, "Run and explain", items 2 and 3).
 * E runs once on the pair. On the site's first visit in this session F runs once on every row of G
 * in typed order and the rows are grouped by key with the stable merge sort and grouping of 3.6.
 * Then E's key is looked up by binary search under full typed equality. The predicate runs once on
 * every member of the equal group in G order, after a hit too, and on no other row, each on a fresh
 * record {g, pair}. Every expression, sort, grouping and lookup draws on the caller's allowances.
 */
function existsSite(
  site: Site, k: number, params: readonly P[], pair: P, meter: RuleWork, budget: RunBudget, session: RuleSession,
): { hits: readonly number[]; found: ExistsFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  const key = evaluate({ row: pair, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
  const index = session.indexes[k] ?? buildIndex(site, k, params, meter, budget, session);
  const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
  RuleWork.lookup(meter);
  const hits: number[] = [];
  if (group >= 0) {
    for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
      const position = index.sorted[s]!;
      RuleWork.run(meter);
      const env: Env = { row: Object.freeze<P[]>([index.rows[position]!, pair]), params, locals: [], xm, budget, arithmetic: budget };
      if (evaluate(env, site.predicate) === true) {
        hits.push(position);
        RuleWork.hit(meter);
        RuleWork.positions(meter, 1);
      }
    }
  }
  return { hits: Object.freeze(hits), found: Object.freeze({ index, key, group }) };
}

/**
 * The index of one exists or correlate site, built once per session: F runs once on every row of G
 * in typed order, then the stable merge sort and grouping of 3.6 order the keys. Every expression
 * and comparison draws on the caller's allowances. An empty G gives an empty index with no work.
 */
function buildIndex(site: Site, k: number, params: readonly P[], meter: RuleWork, budget: RunBudget, session: RuleSession): ExistsIndex {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const rows = params[site.relation] as readonly P[];
  const keys: P[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    RuleWork.key(meter);
    keys.push(evaluate({ row: rows[i]!, params, locals: [], xm, budget, arithmetic: budget }, site.right!));
  }
  const groups = groupPositions(vm, site.left!.ty, keys, budget, () => RuleWork.keyComparison(meter));
  // One write per row, outside the counters: the group number of each G position.
  const groupOf = new Int32Array(rows.length);
  for (let g = 0; g + 1 < groups.starts.length; g += 1) {
    for (let s = groups.starts[g]!; s < groups.starts[g + 1]!; s += 1) groupOf[groups.sorted[s]!] = g;
  }
  const index: ExistsIndex = Object.freeze({ rows, keys: Object.freeze(keys), ...groups, groupOf });
  session.indexes[k] = index;
  RuleWork.index(meter, groups.groupKeys.length, rows.length);
  return index;
}

/**
 * One visit of one correlate site (docs/alg2/3-38-correlate.md, "One decision over all
 * combinations", items 2 and 3). For each source row i in the prepared input's typed order, E runs
 * once on {p, pair}. If the session has no index for this site yet, it is built right after the
 * first E, or after the loop when the input is empty. Then E's key is looked up by binary search
 * under full typed equality, and the predicate runs on {g, p, pair} for every member j of the equal
 * group in G order, after a hit too, and on no other combination. Each three-field environment is
 * built for one test and dropped. Storage grows only with charged work: one key, one group and one
 * start per source row and one position per hit. Every expression, sort, grouping and lookup draws
 * on the caller's allowances.
 */
function correlateSite(
  site: Site, k: number, params: readonly P[], pair: P, sources: readonly P[], meter: RuleWork, budget: RunBudget,
  session: RuleSession,
): { witnesses: readonly number[]; found: CorrelateFound } {
  const xm = RuleWork.expressionMeter(meter);
  const vm = ExpressionWork.valueMeter(xm);
  const keyTy = site.left!.ty;
  const compared = () => RuleWork.keyComparison(meter);
  RuleWork.visit(meter);
  let index = session.indexes[k];
  const q = sources.length;
  const keys: P[] = [];
  const groups = new Int32Array(q);
  const starts = new Int32Array(q + 1);
  const positions: number[] = [];
  const witnesses: number[] = [];
  for (let i = 0; i < q; i += 1) {
    const env = sources[i]! as readonly P[];
    const key = evaluate({ row: env, params, locals: [], xm, budget, arithmetic: budget }, site.left!);
    keys.push(key);
    if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
    const group = findGroup(vm, keyTy, index.groupKeys, key, budget, compared);
    RuleWork.lookup(meter);
    groups[i] = group;
    const before = positions.length;
    if (group >= 0) {
      for (let s = index.starts[group]!; s < index.starts[group + 1]!; s += 1) {
        const position = index.sorted[s]!;
        RuleWork.run(meter);
        const row: P = Object.freeze<P[]>([index.rows[position]!, env[0]!, pair]);
        if (evaluate({ row, params, locals: [], xm, budget, arithmetic: budget }, site.predicate) === true) {
          positions.push(position);
          RuleWork.hit(meter);
          RuleWork.positions(meter, 1);
        }
      }
    }
    starts[i + 1] = positions.length;
    if (positions.length > before) witnesses.push(i);
  }
  if (index === undefined) index = buildIndex(site, k, params, meter, budget, session);
  return {
    witnesses: Object.freeze(witnesses),
    found: Object.freeze({ index, keys: Object.freeze(keys), groups, starts, positions: Int32Array.from(positions) }),
  };
}

export function inspectJudgment(judgment: RuleJudgment): JudgmentFields {
  const j = openJudgment(judgment);
  return {
    disposition: judgmentDisposition(judgment),
    winner: j.winner < 0 ? null : j.winner,
    tests: [...j.outcomes],
    entries: j.group.length,
  };
}

/** One test's Bool, without reading any other test. */
export function judgmentTest(judgment: RuleJudgment, test: number): boolean {
  return at(openJudgment(judgment).outcomes, test);
}

/**
 * One site's Bool and witnesses, by test and zero-based site of any of the four kinds in tree order:
 * satisfying group entries for a matching site, satisfying source rows for a pointer site, satisfying
 * G positions for an exists site and, for a correlate site, each source row with at least one
 * satisfying combination, once in ascending order (judgmentCorrelate lists every combination).
 */
export function judgmentSite(judgment: RuleJudgment, test: number, site: number): SiteFields {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const own = at(plan.sites, test);
  at(own, site);
  const found = j.hits[plan.base[test]! + site]!;
  return { matched: found.length > 0, witnesses: [...found] };
}

/** What one exists site of a judgment found. Fresh on every call: the lists are copies. */
export interface ExistsFields {
  /** The declared relation by name and by position among the declarations in name order. A program
   * rule's exists operand has the empty name and position -1 (ruleOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of that relation, unchanged. */
  readonly rows: Value;
  /** The typed key E of this judgment's pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based positions in G of the complete group of rows whose key F equals key, in G
   * order, and the positions among them whose predicate held, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One exists site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-37-earlier-rows.md, "Run and explain", item 4), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentExists(judgment: RuleJudgment, test: number, site: number): ExistsFields | null {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== EXISTS_SITE) return null;
  const flat = plan.base[test]! + site;
  const found = j.exists[flat] as ExistsFound;
  const { index, group } = found;
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    key: construct(x.left!.ty, found.key),
    group: group < 0 ? [] : index.sorted.slice(index.starts[group]!, index.starts[group + 1]!),
    hits: [...j.hits[flat]!],
  };
}

/**
 * One row of an exists site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentExistsRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, EXISTS_SITE);
}

function relationRow(
  judgment: RuleJudgment, test: number, site: number, position: number, kind: number,
): { readonly row: Value; readonly key: Value } {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== kind) throw new TypeError(`that site is not ${kind === EXISTS_SITE ? "an exists" : "a correlate"} site`);
  const index = j.exists[plan.base[test]! + site]!.index;
  const row = at(index.rows, position);
  const rowTy = siteRelation(plan, x.relation).row;
  return { row: construct(rowTy, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** What one correlate site of a judgment found. Fresh on every call: the list is a copy. */
export interface CorrelateFields {
  /** The declared relation G by name and by position among the declarations in name order. A program
   * rule's correlate operand has the empty name and position -1 (ruleCorrelateOperand). */
  readonly relation: string;
  readonly position: number;
  /** The caller's bound Value of G, unchanged. */
  readonly rows: Value;
  /** The prepared pointers(source) input whose typed rows the source indices address. */
  readonly source: SourcePointers;
  /** Input sizes: source rows and rows of G. */
  readonly sources: number;
  readonly size: number;
  /** Every satisfying combination [i, j] in i then j order: i a source row, j a zero-based position
   * in G. Neither counts copies in stores or offsets within a group. */
  readonly combinations: [number, number][];
}

/**
 * One correlate site of a judgment by test and zero-based site of any kind in tree order
 * (docs/alg2/3-38-correlate.md, "Evidence a reader can inspect"), or null for a site of another kind.
 * Reads what the judgment retained by direct index: no rescan, evaluation or callback. Bad positions
 * throw RangeError and a forged judgment TypeError.
 */
export function judgmentCorrelate(judgment: RuleJudgment, test: number, site: number): CorrelateFields | null {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== CORRELATE_SITE) return null;
  const flat = plan.base[test]! + site;
  const found = j.exists[flat] as CorrelateFound;
  const combinations: [number, number][] = [];
  // The stored witnesses skip every miss and every group with no hits.
  for (const i of j.hits[flat]!) {
    for (let y = found.starts[i]!; y < found.starts[i + 1]!; y += 1) combinations.push([i, found.positions[y]!]);
  }
  const g = siteRelation(plan, x.relation);
  return {
    relation: g.name,
    position: g.position,
    rows: boundRelation(j.bound, x.relation),
    source: j.source!,
    sources: found.keys.length,
    size: found.index.rows.length,
    combinations,
  };
}

/** What one source row of a correlate site found. Fresh on every call: the lists are copies. */
export interface CorrelatePointerFields {
  /** The typed key E of this source row and pair, kept on a miss. */
  readonly key: Value;
  /** The zero-based G positions of the complete group whose key F equals key, in G order, and the
   * positions among them whose predicate held on this row, in the same order. */
  readonly group: number[];
  readonly hits: number[];
}

/**
 * One source row i of one correlate site of a judgment, by zero-based typed row index of the
 * judgment's prepared input, hit or miss. Copies only this row's lists. A row outside the input
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelatePointer(judgment: RuleJudgment, test: number, site: number, index: number): CorrelatePointerFields {
  const j = openJudgment(judgment);
  const plan = j.bound.plan;
  const x = at(at(plan.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const found = j.exists[plan.base[test]! + site] as CorrelateFound;
  const key = at(found.keys, index);
  const group = found.groups[index]!;
  const ix = found.index;
  return {
    key: construct(x.left!.ty, key),
    group: group < 0 ? [] : ix.sorted.slice(ix.starts[group]!, ix.starts[group + 1]!),
    hits: Array.from(found.positions.subarray(found.starts[index]!, found.starts[index + 1]!)),
  };
}

/**
 * One row of a correlate site's relation by zero-based position in G, hit, miss or never requested:
 * the original row and its typed key F as this judgment's session computed it. A position outside G
 * throws RangeError; a site of another kind TypeError.
 */
export function judgmentCorrelateRow(
  judgment: RuleJudgment, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  return relationRow(judgment, test, site, position, CORRELATE_SITE);
}

/** The supplied Pointer Value at one group index, hit or miss. */
export function judgmentEntry(judgment: RuleJudgment, index: number): Value {
  return at(openJudgment(judgment).group, index);
}

/** The kind of one site by test and zero-based site in tree order, read from the plan. */
export function judgmentSiteKind(judgment: RuleJudgment, test: number, site: number): SiteKind {
  return siteKind(openJudgment(judgment).bound.plan, test, site);
}

/** The prepared source input this judgment used, or null when its rule has no pointer or correlate site. */
export function judgmentSource(judgment: RuleJudgment): SourcePointers | null {
  return openJudgment(judgment).source;
}

/** The supplied pair Value. */
export function judgmentPair(judgment: RuleJudgment): Value {
  return openJudgment(judgment).pair;
}

/** The bound rule this judgment used: its plan and, through ruleParameter, its Values. */
export function judgmentRule(judgment: RuleJudgment): BoundRule {
  return openJudgment(judgment).rule;
}

// ---------------------------------------------------------------------------------------------
// Which check failed? docs/alg2/3-55-rule-items.md: the List and Set item links of one evaluation
// inside a correction rule, started from a decision.
//
// On execution the handle is the decision's RuleJudgment (correctionJudgment of ./correct.ts, or a
// supplied judgment of judgeRule or judgeWithSource); on a successful Basis calculation it is the
// correction and pair in the numbering of calculationPair (calculationTestItems and
// calculationSiteItems of ./calculation.ts). Both paths share the two preparations below.
//
//   judgmentTestItems(judgment, test, meter?, limits?)
//     The outer expression of test `test`. Its matching, pointer, exists and correlate forms are Bool
//     leaves that read the stored outcome of their site (whether it has any hit); no site row is
//     revisited. The expression still follows its usual choice of arms, also for a test after the
//     winner.
//   judgmentSiteItems(judgment, test, site, root, coordinates, meter?, limits?)
//     One root of site `site`, numbered among all four kinds of that test in tree order, on the row
//     its form actually saw. Coordinates count from zero, in this order:
//       matching   "predicate"  [m]     incoming member m of the pair's group, in its Pointer order;
//       pointer    "predicate"  [i]     row i of the source union (the prepared input's typed order);
//       exists     "E"          []      the pair; "F" [j] grant j; "predicate" [j] grant j in the
//                                       pair's group;
//       correlate  "E"          [i]     source union row i; "F" [j] grant j; "predicate" [i, j]
//                                       grant j in the group of row i.
//     A grant is any row of the site's earlier operand relation, by its full relation position j. E
//     and F are separate roots. E opens on a miss too. F belongs to the site's one index in this
//     rule session or correction instance, so any judgment using that index opens it, for a row no
//     key requested and for an empty source alike.
//
// Checks, in order: the handle (TypeError), the meter (an ExpressionWork, TypeError), the limits
// (a lowering of RULE_LIMITS, TypeError), on a calculation the correction and pair (RangeError),
// then the test and site (RangeError), the root ("E", "F" or "predicate", and one the form has:
// TypeError), the coordinates (an array of the form's arity: TypeError) and each coordinate in the
// order above (RangeError). Both i and j are checked before membership is decided. A predicate
// coordinate j in range but outside the equal group returns null with no evaluation and no charge:
// the predicate never ran there. A predicate that ran and rejected its input opens normally;
// matching and pointer predicates ran on every row of their own domain.
//
// Each preparation is one bounded evaluation of the selected root under fresh rule allowances of
// steps, comparison components (Set constructors draw on the same allowance as ordinary
// comparisons) and arithmetic units, whatever any meter or earlier preparation used. The meter,
// fresh or the caller's own, counts only the work of that evaluation; the run, judgment and
// calculation charges stay as they were. The environment is the one the judgment used: the pair
// (resolved endpoint fields included), the member, source row or grant, and the value bindings of
// this instance, holes of a sparse calculation root left as holes. Nothing else runs: no host call,
// decoding, standing, other judgment, index construction or sibling site. Membership is one read of
// the index's group number for j against the group the judgment stored for the pair or row i; no
// group, hit list, operand or other pair is scanned.
//
// The result is a sealed ItemInspection of operation "rule": its root ("test", "E", "F" or
// "predicate"), position (the test), test, ruleSite, form and coordinates(), and on a calculation
// its correction, pair and the correction's instance and instruction. Its sites are every List and
// Set constructor of the selected root's own tree in preorder, reached or not, with paths relative
// to that root; equal siblings and nested sites stay apart. An unchosen arm leaves its constructors
// unreached; an evaluated empty one is reached with no elements; a root without constructors has
// count 0; a predicate outside the group gives null.
//
// Storage outside the counters: one Int32Array of group numbers per index (one integer per indexed
// row, written once while building it), per calculated pair one record holding its bound parameters
// and source rows by reference, and per preparation the 3.52 trace and site records of the selected
// root's tree and one environment of at most three fields.

/** A site's root of slice 3.55. */
export type RuleRoot = "E" | "F" | "predicate";

/** What one judgment, executed or calculated, gives a rule inspection. Everything is borrowed. */
interface RuleView {
  readonly plan: RulePlan;
  readonly params: readonly P[];
  readonly pair: P;
  /** Distinct incoming members and member m's Pointer payload. */
  readonly members: number;
  member(m: number): P;
  /** The Pointer payloads of the source union, or null for a rule without pointer or correlate site. */
  readonly sources: readonly (readonly P[])[] | null;
  readonly hits: readonly (readonly number[])[];
  readonly exists: readonly (ExistsFound | CorrelateFound | null)[];
  readonly correction: number | null;
  readonly pairPosition: number | null;
  readonly instance: number | null;
  readonly instruction: number | null;
}

/** The meter and the fresh allowances of one preparation, checked in that order. */
function ruleInspectionBudget(meter: unknown, limits: unknown): { readonly meter: ExpressionWork; readonly limits: RunBudget } {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  ExpressionWork.valueMeter(meter);
  return { meter, limits: ruleBudget(limits) };
}

/** A fresh copy of a checked allowance for one preparation, with fresh conversion octets. */
const freshRuleBudget = (b: RunBudget): RunBudget => ({
  steps: b.steps, components: b.components, units: b.units, ceiling: b.ceiling, octets: MAX_CONVERSION_OCTETS,
});

function ruleTestRoot(v: RuleView, test: unknown, meter: ExpressionWork, limits: RunBudget): ItemInspection<"rule"> {
  const plan = v.plan;
  if (!isPosition(test) || test >= plan.roots.length) throw new RangeError("no test at that position");
  const matches: boolean[] = [];
  for (let k = plan.base[test]!; k < plan.base[test + 1]!; k += 1) matches.push(v.hits[k]!.length > 0);
  const root = plan.roots[test]!;
  const budget = freshRuleBudget(limits);
  const trace = new Map<Node, Traced>();
  evaluate({ row: v.pair, params: v.params, locals: [], xm: meter, budget, arithmetic: budget, matches, trace }, root);
  return inspectionOf("rule", "test", test, null, null, placeOf(v), root, trace, Object.freeze({
    test, site: null, form: null, coordinates: Object.freeze([]), correction: v.correction, pair: v.pairPosition,
  }));
}

const placeOf = (v: RuleView) => (v.instance === null ? null : { instance: v.instance, instruction: v.instruction!, name: null });

/** The arity of each root of each form, in SITE_KINDS order; -1 where the form has no such root. */
const RULE_ARITY: Readonly<Record<RuleRoot, readonly number[]>> = Object.freeze({
  E: Object.freeze([-1, -1, 0, 1]),
  F: Object.freeze([-1, -1, 1, 1]),
  predicate: Object.freeze([1, 1, 1, 2]),
});

function ruleSiteRoot(
  v: RuleView, test: unknown, site: unknown, root: unknown, coordinates: unknown, meter: ExpressionWork, limits: RunBudget,
): ItemInspection<"rule"> | null {
  const plan = v.plan;
  if (!isPosition(test) || test >= plan.roots.length) throw new RangeError("no test at that position");
  const own = plan.sites[test]!;
  if (!isPosition(site) || site >= own.length) throw new RangeError("no site at that position");
  const x = own[site]!;
  const flat = plan.base[test]! + site;
  if (root !== "E" && root !== "F" && root !== "predicate") throw new TypeError("the root must be E, F or predicate");
  const arity = RULE_ARITY[root][x.kind]!;
  if (arity < 0) throw new TypeError(`a ${SITE_KINDS[x.kind]} site has no key ${root}`);
  if (!Array.isArray(coordinates)) throw new TypeError("the coordinates must be an array");
  const count: unknown = coordinates.length;
  if (count !== arity) throw new TypeError(`${SITE_KINDS[x.kind]} ${root} takes ${arity} coordinate${arity === 1 ? "" : "s"}`);
  // Read and validate each coordinate once, before touching the next one.
  const c: readonly unknown[] = coordinates;
  const found = v.exists[flat];
  const sourceRow = (i: unknown): number => {
    const n = v.sources === null ? 0 : v.sources.length;
    if (!isPosition(i) || i >= n) throw new RangeError("no source union row at that position");
    return i;
  };
  const grant = (j: unknown): number => {
    if (!isPosition(j) || j >= found!.index.rows.length) throw new RangeError("no grant at that position");
    return j;
  };
  let row: P;
  let node: Node;
  let coords: number[];
  if (x.kind === MATCHING_SITE) {
    const m = c[0];
    if (!isPosition(m) || m >= v.members) throw new RangeError("no incoming member at that position");
    coords = [m];
    row = Object.freeze<P[]>([v.member(m), v.pair]);
    node = x.predicate;
  } else if (x.kind === POINTER_SITE) {
    const i = sourceRow(c[0]);
    coords = [i];
    row = Object.freeze<P[]>([v.sources![i]!, v.pair]);
    node = x.predicate;
  } else if (root === "F") {
    const j = grant(c[0]);
    coords = [j];
    row = found!.index.rows[j]!;
    node = x.right!;
  } else if (x.kind === EXISTS_SITE) {
    if (root === "E") {
      coords = [];
      row = v.pair;
      node = x.left!;
    } else {
      const j = grant(c[0]);
      const g = (found as ExistsFound).group;
      if (g < 0 || found!.index.groupOf[j] !== g) return null;
      coords = [j];
      row = Object.freeze<P[]>([found!.index.rows[j]!, v.pair]);
      node = x.predicate;
    }
  } else if (root === "E") {
    const i = sourceRow(c[0]);
    coords = [i];
    row = Object.freeze<P[]>([v.sources![i]!, v.pair]);
    node = x.left!;
  } else {
    const i = sourceRow(c[0]);
    const j = grant(c[1]);
    const g = (found as CorrelateFound).groups[i]!;
    if (g < 0 || found!.index.groupOf[j] !== g) return null;
    coords = [i, j];
    row = Object.freeze<P[]>([found!.index.rows[j]!, v.sources![i]!, v.pair]);
    node = x.predicate;
  }
  const budget = freshRuleBudget(limits);
  const trace = new Map<Node, Traced>();
  evaluate({ row, params: v.params, locals: [], xm: meter, budget, arithmetic: budget, trace }, node);
  return inspectionOf("rule", root, test, null, null, placeOf(v), node, trace, Object.freeze({
    test, site, form: SITE_KINDS[x.kind]!, coordinates: Object.freeze(coords), correction: v.correction, pair: v.pairPosition,
  }));
}

/** The view of an executed or supplied judgment: its bound parameters, pair, group and prepared source. */
function judgmentView(j: Judged): RuleView {
  const group = j.group;
  return {
    plan: j.bound.plan, params: j.bound.params, pair: open(j.pair).payload, members: group.length, member: (m) => open(group[m]).payload,
    sources: j.source === null ? null : openSource(j.source).pointers, hits: j.hits, exists: j.exists,
    correction: null, pairPosition: null, instance: null, instruction: null,
  };
}

/**
 * The item links of the outer expression of one test of a judgment (see the comment above). A
 * forged or proxied judgment, a meter that is not an ExpressionWork or limits that are not a
 * lowering throw TypeError; a test outside the rule throws RangeError. A local limit throws
 * ExecutionLimit.
 */
export function judgmentTestItems(
  judgment: RuleJudgment, test: number, meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleTestRoot(judgmentView(j), test, b.meter, b.limits);
}

/**
 * The item links of one root of one site of a judgment on the row its form saw (see the comment
 * above), or null for a predicate coordinate outside the equal group. Errors as judgmentTestItems,
 * then the site (RangeError), the root (TypeError), the coordinates' arity (TypeError) and each
 * coordinate (RangeError).
 */
export function judgmentSiteItems(
  judgment: RuleJudgment, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> | null {
  const j = openJudgment(judgment);
  const b = ruleInspectionBudget(meter, limits);
  return ruleSiteRoot(judgmentView(j), test, site, root, coordinates, b.meter, b.limits);
}

// ---------------------------------------------------------------------------------------------
// A prepared pointers(source) input (docs/alg2/3-35-source-pointers.md, item 3). The caller supplies
// the actual pointers(n) rows as one checked Value of the 04 §2 response type. Coverage, evidence
// and the later joint consistency check belong to the caller. One preparation checks every row
// once and keeps the caller's Values for all judgments with pair.source = n.

/** The pointers response row of 04 §2: {key {ref Ref}, value Pointer}. */
const POINTERS_ROW_TY = recordTy(["key", "value"], [SEED_TY, POINTER_TY]);
const POINTERS_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: POINTERS_ROW_TY });
/** Target variants that may carry a Some context (01 §2): Entity, Ref and Occurrence. */
const CONTEXT_VARIANTS: readonly number[] = Object.freeze([5, REF_VARIANT, OCCURRENCE_VARIANT]);

/**
 * Counts for source preparation, kept apart from rule checking and judgment. Ref comparisons also
 * reach the nested ValueWork as ordinary element comparisons. The meter only accumulates.
 */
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

  /** Element comparisons, components and octets of the Ref comparisons. */
  get values() { return this.#values; }
  /** Preparations whose Ref and Set passed their type checks, counted before any row is read. */
  get preparations() { return this.#preparations; }
  /** Source rows read and checked, each exactly once per preparation. */
  get rows() { return this.#rows; }

  toJSON() {
    return { preparations: this.#preparations, rows: this.#rows, values: this.#values.toJSON() };
  }

  static valueMeter(m: SourceWork): ValueWork { return m.#values; }
  static prepare(m: SourceWork): void { m.#preparations++; }
  static row(m: SourceWork): void { m.#rows++; }
  /** Whether x carries this class's private fields. Reads no caller-defined property. */
  static is(x: unknown): x is SourceWork {
    return typeof x === "object" && x !== null && #preparations in x;
  }
}

interface SourceState {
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
let openSource: (x: unknown) => SourceState;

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

/**
 * Prepares one source input from a checked Ref n and a checked Value of exactly the pointers
 * response type Set({key {ref Ref}, value Pointer}) (04 §2). The empty Set is an ordinary input and
 * keeps its Ref. In one pass over the rows in typed row order: each key.ref and value.ref is n, the
 * role is nonempty, the position is an integer from 0 to MAX_GROUP_POSITION and appears once in
 * the input, whatever its context, and a Some context is nonempty Text on an Entity, Ref or
 * Occurrence target (01 §2). Every valid role and target is accepted, and gaps between positions.
 * Rows are never sorted by position. Any fault throws TypeError and returns nothing.
 *
 * Outside the counts: two exact type checks, one temporary bitmap of 65,536 bits (8,192 octets) for
 * the position check, and one retained Pointer reference per row. The row array itself belongs to
 * the supplied Set.
 */
export function prepareSource(ref: Value, rows: Value, meter: SourceWork = new SourceWork()): SourcePointers {
  if (!SourceWork.is(meter)) throw new TypeError("the meter must be a SourceWork");
  const vm = SourceWork.valueMeter(meter);
  const r = open(ref);
  if (!typeEqual(vm, D_REF, r.type)) throw new TypeError("the source must be a checked Ref");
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
    if (element(vm, D_REF, key[0]!, address) !== 0) throw new TypeError("a source row's key is not {ref n}");
    const [context, position, owner, role, target] = value;
    if (element(vm, D_REF, owner!, address) !== 0) throw new TypeError("a source Pointer is not at n");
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

// ---------------------------------------------------------------------------------------------

// One rule throughout exploration (docs/alg2/3-31-follow.md).

/** Borrow one Pointer through a checked Value. No mutable Ref or other payload escapes. */
export function incomingPointer(response: Value, row: number, meter: ValueWork): Value {
  const s = open(response);
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return construct(POINTER_TY, at(s.payload as readonly (readonly P[])[], row)[1]!);
}

/** One instruction shares one private allowance across all groups, including later visits. */
export function startRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // 3.31 has no route to H or P. A rule that needs an endpoint stops before any slot is read and
  // before any judgment from the group alone (docs/alg2/3-32-endpoints.md).
  if (bound.plan.shape.mask !== 0) {
    throw new Unimplemented(`a rule selecting ${bound.plan.shape.endpoints.join(", ")} needs endpoint evidence, which is not implemented`);
  }
  // This path also lacks a pointers(n) read (docs/alg2/3-35-source-pointers.md).
  refusePointers(bound);
  const handle = rule as BoundRule;
  const budget = ruleBudget(limits);
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    judge(group: readonly Value[], meter: RuleWork): RuleJudgment {
      return judgeGroup(bound, handle, null, group, meter, budget, session);
    },
  });
}

/** Read the winning disposition without copying the test results. */
export function judgmentDisposition(judgment: RuleJudgment): RuleDisposition {
  const j = openJudgment(judgment);
  return j.winner < 0 ? j.bound.plan.fallback : j.bound.plan.dispositions[j.winner]!;
}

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
const BODY_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, HEADER_TY]) });
const PROOF_RESPONSE_TY: Ty = Object.freeze({ k: SET, of: recordTy(["key", "value"], [SEED_TY, PROOF_TY]) });
/** Payload position of signer in a Proof row. */
const PROOF_SIGNER = 2;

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

// ---------------------------------------------------------------------------------------------
// Endpoint fields during correction discovery (docs/alg2/3-34-acquire-endpoints.md). The traversal
// in ./internal/decisions.ts reads each distinct (index, Ref) once in H or P, forms its one-key union
// and projection with the helpers above and judges each eligible pair on its exact resolved pair.

/** The body or proof response type for the key {ref Ref}, with no rows. */
function endpointEmpty(index: "body" | "proof"): Value {
  return construct(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, Object.freeze([]));
}

/**
 * The one-key union of the c individually valid component responses of one endpoint read, by
 * buildUnion over the single key {ref = Ref(address)}: the same merge, links, row order and node
 * limit as a strict read, without the implied-row test, which the instruction runs once over all
 * of its demands. Each response must be a checked Set of the index's response type for that key.
 */
export function endpointUnion(
  index: "body" | "proof", address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork,
): BuiltUnion {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  return buildUnion(pointersKeys(address, meter), endpointEmpty(index), responses, width, meter, work);
}

function copyEndpointRef(ref: Uint8Array): Uint8Array {
  if (!isUint8Array(ref) || Reflect.get(Uint8Array.prototype, "length", ref) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
  return new Uint8Array(ref);
}

/**
 * One correction instruction with routes to H and P (docs/alg2/3-34-acquire-endpoints.md): any
 * genuine bound rule, endpoints selected or not. One private allowance of steps, comparison
 * components and arithmetic units covers every judgment of the call, as in startRule. The plan's
 * mask and endpoint names are read once from the checked plan.
 */
export function startEndpointRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // This direct session cannot take a prepared source input: a rule with a pointer or correlate site stops
  // before any slot or limit is read (docs/alg2/3-35-source-pointers.md). The traversal of 3.36
  // uses startSourceRule instead.
  refusePointers(bound);
  const session = endpointSession(bound, rule as BoundRule, ruleBudget(limits));
  return Object.freeze({
    rule: session.rule, mask: session.mask, matching: session.matching, fallback: session.fallback, pair: session.pair,
    /**
     * Judges one pair as judgeRule does, on the shared allowance: each present header names its
     * own endpoint, then the whole group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], meter: RuleWork): RuleJudgment {
      return session.judge(pair, group, null, meter);
    },
  });
}

/**
 * One correction instruction that acquires source pointers during discovery
 * (docs/alg2/3-36-acquire-pointers.md) accepts any bound rule, including correlate sites.
 * The rule handle is checked first, then the limits. `pointers` and `matching` are the two
 * independent requirement flags of the checked plan, hidden sites included. One private allowance
 * of steps, comparison components and arithmetic units covers every judgment of the call. Supply
 * a prepared pointers(pair.source) input to `judge` exactly when `pointers` holds.
 */
export function startSourceRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  return endpointSession(bound, rule as BoundRule, ruleBudget(limits));
}

/** Throws TypeError unless the handle is a genuine BoundRule. Reads nothing else. */
export function requireBoundRule(rule: unknown): void {
  openBound(rule);
}

/**
 * One allowance of executed rule steps, comparison components and arithmetic units shared by every
 * correction of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md). Each
 * correction still starts its own rule session, relation indexes and grouping. Fresh for each run;
 * only tests lower the limits, which can never be raised.
 */
export function startSharedRules(limits: unknown = RULE_LIMITS) {
  const budget = ruleBudget(limits);
  return (rule: BoundRule) => endpointSession(openBound(rule), rule, budget);
}

function endpointSession(bound: Bound, handle: BoundRule, budget: RunBudget) {
  const shape = bound.plan.shape;
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    /** Whether any test has a pointer or correlate site, hidden ones included: each pair then needs
     * pointers(n), even under an empty relation. */
    pointers: bound.plan.pointers,
    /** Endpoint weights: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
    mask: shape.mask,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    /**
     * The resolved pair of exactly the plan's type from the source and target Ref payloads and
     * one projected field Value per selected endpoint, null for the others. The Values are borrowed
     * as they are; two uses of one read share its payload. Each must have its field type. A result
     * above `limit` expanded nodes, MAX_NODES at most, throws ExecutionLimit.
     */
    pair(source: Uint8Array, target: Uint8Array, fields: readonly (Value | null)[], meter: EndpointWork, limit: number = MAX_NODES): Value {
      if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
      if (!Number.isSafeInteger(limit) || limit < 0 || limit > MAX_NODES) throw new TypeError("a private limit can only be lowered");
      // A direct caller can change either buffer, even from a field getter. A judgment retains
      // the pair as a checked Value, so it cannot share mutable Refs with the traversal either.
      if (!Array.isArray(fields)) throw new TypeError("expected projected fields");
      const from = copyEndpointRef(source);
      const to = copyEndpointRef(target);
      const vm = EndpointWork.valueMeter(meter);
      const payload: P[] = [from];
      for (let e = 0; e < 4; e += 1) {
        if (e === 2) payload.push(to);
        if ((shape.mask & (1 << e)) === 0) continue;
        const x = Object.hasOwn(fields, e) ? fields[e] : null;
        if (x === null || x === undefined) throw new TypeError(`${ENDPOINTS[e]} needs its field Value`);
        const v = open(x);
        if (!typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
        payload.push(v.payload);
        EndpointWork.use(meter);
      }
      Object.freeze(payload);
      const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
      if (nodes > limit) throw new ExecutionLimit(`a resolved pair exceeds ${limit} expanded nodes`);
      EndpointWork.assembled(meter, nodes, 0);
      return construct(shape.ty, payload);
    },
    /**
     * Judges one pair as judgeWithSource does, on the shared allowance: the source input is checked
     * against the plan and the pair, each present header names its own endpoint, then the whole
     * group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], source: SourcePointers | null, meter: RuleWork): RuleJudgment {
      return judgeResolved(bound, handle, pair, group, meter, budget, source, session);
    },
  });
}

// ---------------------------------------------------------------------------------------------
// Correction rules on supplied incoming rows (docs/alg2/4-13-incoming.md), endpoint fields
// (docs/alg2/4-14-endpoints.md) and source pointers (docs/alg2/4-15-source-pointers.md), for the
// Basis calculation alone: calculationEvaluator checks its key before handing out this factory.
// Nothing here checks a group, a Header or a source row as judgeRule or prepareSource does: a
// calculation keeps every supplied row the 4.11 row check admitted, positions and contexts as they
// are, takes each selected field and each source union from the caller's reads.

/** One judged pair of a calculation visit: its group, judgment and decision. */
export interface CalculationPair {
  /** The citing Ref n, borrowed from a response payload. Never handed to a caller. */
  readonly source: Uint8Array;
  /** The pair record {source Ref, target Ref}. */
  readonly pair: Value;
  /** The distinct Pointers under full typed equality, in chapter 01 Pointer order. */
  readonly members: readonly Value[];
  /** Member m's contributors are (responses[i], rows[i]) for starts[m] <= i < starts[m + 1], in
   * encounter order: the visit's response order, then the local row order. */
  readonly starts: Int32Array;
  readonly responses: Int32Array;
  readonly rows: Int32Array;
  /** Every test's Bool in test order. */
  readonly outcomes: readonly boolean[];
  /** The first true test, or -1 for the fallback. */
  readonly winner: number;
  readonly disposition: RuleDisposition;
  /** The member positions satisfying each site, flat in test then tree order; for an exists site the
   * positions of its hits in the operand relation, for a correlate site each source union row with a
   * hit, once and ascending. */
  readonly hits: readonly (readonly number[])[];
}

/** What a calculation judgment found at each exists or correlate site, flat in test then tree order,
 * null at a site of another kind. Private to this module; ./internal/calculation.ts reads it through
 * calculationExistsSite, calculationCorrelateSite and their row accessors. */
const calculationFound = new WeakMap<CalculationPair, readonly (ExistsFound | CorrelateFound | null)[]>();
/** The bound parameters of a calculated pair's correction instance and the rows of its source read,
 * by reference, for the rule inspections of docs/alg2/3-55-rule-items.md. */
const calculationJudged = new WeakMap<CalculationPair, { readonly params: readonly P[]; readonly sources: readonly (readonly P[])[] | null }>();

/** Where a calculated pair sits: its correction and pair numbers and the correction's instance and instruction. */
export interface CalculationRulePlace {
  readonly correction: number;
  readonly pair: number;
  readonly instance: number;
  readonly instruction: number;
}

function calculationView(plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace): RuleView {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  const judged = calculationJudged.get(pair);
  if (found === undefined || judged === undefined) throw new TypeError("expected a calculated pair");
  const members = pair.members;
  return {
    plan: p, params: judged.params, pair: open(pair.pair).payload, members: members.length, member: (m) => open(members[m]).payload,
    sources: judged.sources, hits: pair.hits, exists: found,
    correction: place.correction, pairPosition: place.pair, instance: place.instance, instruction: place.instruction,
  };
}

/** The meter and limits of one calculation rule inspection, checked in that order before any coordinate. */
export function calculationRuleBudget(key: unknown, meter: unknown, limits: unknown): unknown {
  requireCalculationKey(key);
  return ruleInspectionBudget(meter, limits);
}

/**
 * The outer test of a calculated pair (docs/alg2/3-55-rule-items.md), for ./internal/calculation.ts
 * alone: `budget` comes from calculationRuleBudget after the handle check, the correction and pair
 * from its numbering. See judgmentTestItems.
 */
export function calculationRuleTest(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown, test: unknown,
): ItemInspection<"rule"> {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleTestRoot(calculationView(plan, pair, place), test, b.meter, b.limits);
}

/** One site root of a calculated pair, for ./internal/calculation.ts alone. See judgmentSiteItems. */
export function calculationRuleSite(
  key: unknown, plan: CheckedRule, pair: CalculationPair, place: CalculationRulePlace, budget: unknown,
  test: unknown, site: unknown, root: unknown, coordinates: unknown,
): ItemInspection<"rule"> | null {
  requireCalculationKey(key);
  const b = budget as ReturnType<typeof ruleInspectionBudget>;
  return ruleSiteRoot(calculationView(plan, pair, place), test, site, root, coordinates, b.meter, b.limits);
}

/**
 * One exists site of a calculated pair (docs/alg2/3-48-program-grants.md, "Follow demand in both
 * directions"): the typed key E, kept on a miss, the complete equal group and the hits, each as
 * zero-based positions in the operand relation, or null at a site of another kind. Direct
 * positional reads of what the judgment retained. Bad positions throw RangeError and a pair this
 * module did not produce TypeError.
 */
export function calculationExistsSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly key: Value; readonly group: number[]; readonly hits: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as ExistsFound;
  return {
    operand: x.relation - p.decls.names.length,
    key: construct(x.left!.ty, f.key),
    group: f.group < 0 ? [] : f.index.sorted.slice(f.index.starts[f.group]!, f.index.starts[f.group + 1]!),
    hits: [...pair.hits[flat]!],
  };
}

/** One row of an exists site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError. */
export function calculationExistsRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== EXISTS_SITE) throw new TypeError("that site is not an exists site");
  const index = (found[p.base[test]! + site] as ExistsFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/**
 * One correlate site of a calculated pair (docs/alg2/3-49-program-correlate.md, "One read can give
 * different witnesses"): its operand appearance, the sizes of the pair's source union and of the
 * operand, every satisfying combination [i, j] in i then j order (i a union row of the pair's source
 * read, j a zero-based position in the operand) and each source row with a hit once, ascending; or
 * null at a site of another kind. Direct reads of what the judgment retained. Bad positions throw
 * RangeError and a pair this module did not produce TypeError.
 */
export function calculationCorrelateSite(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number,
): { readonly operand: number; readonly sources: number; readonly size: number; readonly combinations: [number, number][]; readonly witnesses: number[] } | null {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) return null;
  const flat = p.base[test]! + site;
  const f = found[flat] as CorrelateFound;
  const combinations: [number, number][] = [];
  for (const i of pair.hits[flat]!) {
    for (let y = f.starts[i]!; y < f.starts[i + 1]!; y += 1) combinations.push([i, f.positions[y]!]);
  }
  return {
    operand: x.relation - p.decls.names.length, sources: f.keys.length, size: f.index.rows.length, combinations,
    witnesses: [...pair.hits[flat]!],
  };
}

/** Source row i of a correlate site of a calculated pair, hit or miss: its typed key E, the complete
 * equal group and the hits among it, as positions in the operand. Copies only this row's lists. A row
 * outside the union throws RangeError; a site of another kind TypeError. */
export function calculationCorrelatePointer(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, index: number,
): { readonly key: Value; readonly group: number[]; readonly hits: number[] } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const f = found[p.base[test]! + site] as CorrelateFound;
  const key = at(f.keys, index);
  const group = f.groups[index]!;
  const ix = f.index;
  return {
    key: construct(x.left!.ty, key),
    group: group < 0 ? [] : ix.sorted.slice(ix.starts[group]!, ix.starts[group + 1]!),
    hits: Array.from(f.positions.subarray(f.starts[index]!, f.starts[index + 1]!)),
  };
}

/** One row of a correlate site's operand by position, hit, miss or never requested: the row and its
 * typed key F as the calculation computed it. A position outside the relation throws RangeError, a
 * site of another kind TypeError. */
export function calculationCorrelateRow(
  plan: CheckedRule, pair: CalculationPair, test: number, site: number, position: number,
): { readonly row: Value; readonly key: Value } {
  const p = openRule(plan);
  const found = calculationFound.get(pair);
  if (found === undefined) throw new TypeError("expected a calculated pair");
  const x = at(at(p.sites, test), site);
  if (x.kind !== CORRELATE_SITE) throw new TypeError("that site is not a correlate site");
  const index = (found[p.base[test]! + site] as CorrelateFound).index;
  const row = at(index.rows, position);
  return { row: construct(siteRelation(p, x.relation).row, row), key: construct(x.left!.ty, index.keys[position]!) };
}

/** What a calculation visit asks of its caller while grouping and judging. */
export interface CalculationVisitHooks {
  /** Charge grouping as it happens, even when insertion or a later judgment stops; pairNodes sums
   * the expanded nodes of every assembled pair, a shared field counted at each appearance. */
  readonly counts: {
    members: number; contributors: number; groupComparisons: number; pairNodes: number;
    pointerRuns: number; pointerHits: number;
  };
  /** The distinct members one group may hold, checked before each insertion. */
  readonly members: number;
  /** The expanded nodes one resolved pair may have, checked after assembly and before judgment. */
  readonly pairNodes: number;
  /** Called before each new pair is inserted, in first source encounter order. */
  pair(): void;
  /**
   * Called once per pair in encounter order, before its assembly, only for a rule selecting an
   * endpoint field (docs/alg2/4-14-endpoints.md): one Value per selected field in field order
   * (sourceHeader, sourceSigners, targetHeader, targetSigners), null for an unselected one.
   */
  fields(index: number, source: Uint8Array): readonly (Value | null)[];
  /**
   * Called once per pair in encounter order, after its assembly and size check and before its
   * judgment, for a rule with a pointer or correlate site. Returns the rows of the caller's
   * one pointers(source) read, from projectCalculationSource.
   */
  source(index: number, source: Uint8Array): CalculationSource;
  /** Called after each judgment, in encounter order, before the next pair is judged. */
  decided(pair: CalculationPair, index: number): void;
}

/** The pairs of one visit and the place of every received row. */
export interface CalculationVisit {
  readonly pairs: readonly CalculationPair[];
  /** Row r of response k belongs to pair rowPair[rowStarts[k] + r] as its member rowMember[rowStarts[k] + r]. */
  readonly rowStarts: Int32Array;
  readonly rowPair: Int32Array;
  readonly rowMember: Int32Array;
}

/** A fixed-width index key: one UTF-16 unit per octet, so equal Refs give equal strings. */
const refIndexKey = (ref: Uint8Array): string => Buffer.from(ref.buffer, ref.byteOffset, ref.length).toString("latin1");

/**
 * The correction rules of one Basis calculation. `bind` binds a checked rule once in its own
 * instance: completely, as bindRule binds, or sparsely at the root, where a declaration may stay
 * unbound only when no node of any test or site refers to it. Nothing is filled in. It gives null
 * for a binding that fails those checks and never a BoundRule. `visit` groups the responses of one
 * target, then takes each pair in encounter order: its selected fields from the caller (a rule with
 * endpoint fields), its resolved pair of the plan's exact type within the caller's node limit, the
 * rows of its source read from the caller (a pointer or correlate site), and its judgment under the
 * bound rule on the shared allowance.
 */
function calculationRules(program: ProgramOccurrences, limits: RuleLimits) {
  const shared: RunBudget = { ...ruleBudget(limits), program };
  return Object.freeze({
    bind(plan: CheckedRule, bindings: readonly Binding[], sparse: boolean, meter: RuleWork, relations: readonly Value[] = []) {
      const p = openRule(plan);
      if (!(meter instanceof RuleWork)) throw new TypeError("the meter must be a RuleWork");
      // Its exists and correlate sites read the actual operands of this instance
      // (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md).
      const xm = RuleWork.expressionMeter(meter);
      const supplied = readBindings(bindings, p.decls);
      if (supplied === undefined) return null;
      const values: Value[] = new Array(p.decls.names.length);
      let reads: Node[] | undefined;
      if (sparse) {
        // Every reference: each test, each site's predicate and keys, reachable or not.
        reads = [...p.roots];
        for (const test of p.sites) {
          for (const site of test) {
            reads.push(site.predicate);
            if (site.left !== null) reads.push(site.left);
            if (site.right !== null) reads.push(site.right);
          }
        }
      }
      const placed = placeBindings(ExpressionWork.valueMeter(xm), xm, p.decls, supplied, values, reads);
      if (placed === undefined) return null;
      const own = relationPayloads(ExpressionWork.valueMeter(xm), p, relations);
      if (own === undefined) return null;
      const params: readonly P[] = own.payloads.length === 0 ? placed : Object.freeze([...placed, ...own.payloads]);
      // One fresh session per bound correction instance: each site's relation index is built on the site's
      // first visit and shared by every later pair of this correction alone.
      const session = newSession(p);
      return Object.freeze({
        /** The bound parameters in name order, absent ones left out. */
        parameters: Object.freeze(presentBindings(p.decls.names, values).map((b) => Object.freeze(b) as Binding)),
        /** The first flat site of each test, then the total. */
        base: p.base,
        /**
         * Group the responses of one visit at Ref(target), then judge each pair once in encounter
         * order. Pairs follow first source encounter over the responses in order and their rows
         * in local order. Each group keeps every distinct Pointer under full typed equality,
         * ordered by one stable counted merge sort and deduplicated by adjacent comparison, with
         * every contributor in encounter order. Every test runs; a matching site evaluates every
         * member of the pair's group and a pointer site every row of its source read, p bound to
         * the row's Pointer; all hits are kept, each in its own domain.
         */
        visit(target: Uint8Array, responses: readonly Value[], hooks: CalculationVisitHooks, vm: ValueWork): CalculationVisit {
          const index = new Map<string, number>();
          const sources: Uint8Array[] = [];
          const found: number[][] = [];
          const payloads: (readonly (readonly P[])[])[] = [];
          const rowStarts = new Int32Array(responses.length + 1);
          for (let k = 0; k < responses.length; k += 1) {
            const rows = open(responses[k]!).payload as readonly (readonly P[])[];
            payloads.push(rows);
            rowStarts[k + 1] = rowStarts[k]! + rows.length;
            for (let r = 0; r < rows.length; r += 1) {
              const source = (rows[r]![1] as readonly P[])[2] as Uint8Array;
              const key = refIndexKey(source);
              let g = index.get(key);
              if (g === undefined) {
                hooks.pair();
                g = sources.length;
                index.set(key, g);
                sources.push(source);
                found.push([]);
              }
              found[g]!.push(k, r);
            }
          }
          const total = rowStarts[responses.length]!;
          const rowPair = new Int32Array(total);
          const rowMember = new Int32Array(total);
          const groups: { members: Value[]; payloads: P[]; starts: Int32Array; responses: Int32Array; rows: Int32Array }[] = [];
          for (let g = 0; g < sources.length; g += 1) {
            const f = found[g]!;
            const n = f.length >> 1;
            const pointerOf = (i: number): P => payloads[f[2 * i]!]![f[2 * i + 1]!]![1]!;
            const compare = (x: number, y: number): number => {
              hooks.counts.groupComparisons++;
              return element(vm, POINTER_TY, pointerOf(x), pointerOf(y));
            };
            const order = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
            const members: Value[] = [];
            const memberPayloads: P[] = [];
            const starts: number[] = [0];
            const contributors = new Int32Array(n);
            const rows = new Int32Array(n);
            for (let t = 0; t < n; t += 1) {
              const i = order[t]!;
              if (t === 0 || compare(order[t - 1]!, i) !== 0) {
                hooks.counts.members++;
                if (members.length + 1 > hooks.members) throw new ExecutionLimit(`a matching group exceeds ${hooks.members} members`);
                members.push(construct(POINTER_TY, pointerOf(i)));
                memberPayloads.push(pointerOf(i));
                starts.push(t);
              }
              starts[members.length] = t + 1;
              const k = f[2 * i]!;
              const r = f[2 * i + 1]!;
              hooks.counts.contributors++;
              contributors[t] = k;
              rows[t] = r;
              rowPair[rowStarts[k]! + r] = g;
              rowMember[rowStarts[k]! + r] = members.length - 1;
            }
            groups.push({ members, payloads: memberPayloads, starts: Int32Array.from(starts), responses: contributors, rows });
          }
          const pairs: CalculationPair[] = [];
          const shape = p.shape;
          for (let g = 0; g < sources.length; g += 1) {
            const group = groups[g]!;
            // The resolved pair of exactly the plan's type (11 §4): the selected fields come from
            // the caller's reads of this pair, each Value borrowed as it is, in field order.
            let payload: readonly P[];
            if (shape.mask === 0) {
              payload = Object.freeze<P[]>([sources[g]!, target]);
            } else {
              const fields = hooks.fields(g, sources[g]!);
              const out: P[] = [sources[g]!];
              for (let e = 0; e < 4; e += 1) {
                if (e === 2) out.push(target);
                if ((shape.mask & (1 << e)) === 0) continue;
                const x = fields[e];
                if (x === null || x === undefined) throw new Error(`${ENDPOINTS[e]} has its Value`);
                const v = open(x);
                if (v.type !== ENDPOINT_TYPES[e] && !typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new Error(`${ENDPOINTS[e]} has its field type`);
                out.push(v.payload);
              }
              payload = Object.freeze(out);
            }
            const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
            hooks.counts.pairNodes += nodes;
            if (nodes > hooks.pairNodes) throw new ExecutionLimit(`a resolved pair exceeds ${hooks.pairNodes} expanded nodes`);
            // Every source row of the pair's one read, the empty union included; never filtered.
            let rows: readonly (readonly P[])[] | null = null;
            if (p.pointers) {
              rows = sourcePayloads.get(hooks.source(g, sources[g]!)) ?? null;
              if (rows === null) throw new Error("a pointer site has its calculation source");
            }
            const judged = judge(p, params, payload, group.payloads.map((x) => x as readonly P[]), rows, meter, shared, session, hooks.counts);
            const pair: CalculationPair = Object.freeze({
              source: sources[g]!, pair: construct(shape.ty, payload), members: Object.freeze(group.members),
              starts: group.starts, responses: group.responses, rows: group.rows,
              outcomes: judged.outcomes, winner: judged.winner,
              disposition: judged.winner >= 0 ? p.dispositions[judged.winner]! : p.fallback, hits: judged.hits,
            });
            calculationFound.set(pair, judged.exists);
            calculationJudged.set(pair, Object.freeze({ params, sources: rows }));
            pairs.push(pair);
            hooks.decided(pair, g);
          }
          return Object.freeze({ pairs: Object.freeze(pairs), rowStarts, rowPair, rowMember });
        },
      });
    },
  });
}

/** The projection of one endpoint read of a calculation to its field Value, with direct links. */
export interface CalculationProjection {
  /** Option(Header) for a body read, Set(Key) of the distinct signers for a proof read. */
  readonly value: Value;
  /** Expanded type and payload nodes of value. */
  readonly nodes: number;
  /** Element g's union rows are rows[starts[g]] .. rows[starts[g + 1]], ascending; E + 1 bounds. */
  readonly starts: Uint32Array;
  readonly rows: Uint32Array;
  /** The element of each union row. */
  readonly rowElements: Uint32Array;
}

/**
 * The field Value of one complete endpoint read of a Basis calculation (docs/alg2/4-14-endpoints.md,
 * "At a visit", item 4), from its checked one-key union. A body union gives None when empty and Some
 * of the borrowed Header of its single row otherwise: 4.11 already admitted a single Header per Ref
 * across the table, so a second row is an internal fault. A proof union gives the Set(Key) of the
 * distinct signer fields in unsigned key octet order, the empty Set when empty. The rows of a typed
 * proof union follow the opaque Bytes of each proof, so their signers come in any order: one stable
 * merge sort of the row positions by signer (a logarithmic number of rounds, each comparison
 * counted), then one adjacent comparison per row after the first. Every row keeps its element and
 * every element its rows in union order. Nothing is decoded, verified or copied; the signers and the
 * Header are borrowed. Only the calculation holds the key.
 */
export function projectCalculationRead(
  key: unknown, index: "body" | "proof", union: Value, vm: ValueWork, counts: { elements: number; signerComparisons: number },
): CalculationProjection {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, u.type)) throw new Error("an endpoint read has its response type");
  const rows = u.payload as readonly (readonly P[])[];
  const n = rows.length;
  const rowElements = new Uint32Array(n);
  let value: Value;
  let starts: Uint32Array;
  let order: Uint32Array;
  if (index === "body") {
    if (n > 1) throw new Error("4.11 admits a single Header per Ref");
    if (n === 0) {
      value = construct(ENDPOINT_TYPES[0]!, NONE);
      starts = Uint32Array.of(0);
      order = new Uint32Array(0);
    } else {
      counts.elements++;
      value = construct(ENDPOINT_TYPES[0]!, Object.freeze({ some: rows[0]![1]! }));
      starts = Uint32Array.of(0, 1);
      order = Uint32Array.of(0);
    }
  } else {
    const signerOf = (r: number): P => (rows[r]![1] as readonly P[])[PROOF_SIGNER]!;
    const compare = (a: number, b: number): number => {
      counts.signerComparisons++;
      return element(vm, SCALARS[7]!, signerOf(a), signerOf(b));
    };
    const sorted = mergeSort(Array.from({ length: n }, (_, i) => i), compare);
    const signers: P[] = [];
    const bounds: number[] = [];
    for (let t = 0; t < n; t += 1) {
      const r = sorted[t]!;
      if (t === 0 || compare(sorted[t - 1]!, r) !== 0) {
        counts.elements++;
        bounds.push(t);
        signers.push(signerOf(r));
      }
      rowElements[r] = signers.length - 1;
    }
    bounds.push(n);
    value = construct(ENDPOINT_TYPES[1]!, Object.freeze(signers));
    starts = Uint32Array.from(bounds);
    order = Uint32Array.from(sorted);
  }
  const o = open(value);
  return { value, nodes: typeNodes(o.type) + payloadNodes(o.type, o.payload), starts, rows: order, rowElements };
}

/** The pointers response type for the key {ref Ref}, with no rows. */
const POINTERS_EMPTY: Value = construct(POINTERS_RESPONSE_TY, Object.freeze([]));

/**
 * The one-key union of the c individually valid component responses of one pointers(n) read
 * (docs/alg2/3-36-acquire-pointers.md), by buildUnion over the single key {ref = Ref(address)}: the
 * same merge, links, typed row order and node limit as a strict read, without the implied-row
 * test, which the instruction runs once over all of its demands. Each response must be a checked
 * Set({key {ref Ref}, value Pointer}).
 */
export function sourceUnion(address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork): BuiltUnion {
  return buildUnion(pointersKeys(address, meter), POINTERS_EMPTY, responses, width, meter, work);
}

/**
 * The prepared input of one complete pointers(n) read: prepareSource on Ref(address) and the
 * read's checked union, the empty Set included. Each read is prepared once and shared by all its uses.
 */
export function prepareSourceRead(address: Uint8Array, union: Value, meter: SourceWork): SourcePointers {
  return prepareSource(construct(D_REF, copyEndpointRef(address)), union, meter);
}

/**
 * The rows of one pointers(n) read of a Basis calculation (docs/alg2/4-15-source-pointers.md): the
 * Pointer of every union row as a sealed Value, in union row order. Projected once per read and
 * shared by every pair using that read; the payloads the rule sees stay private to this module.
 */
export interface CalculationSource {
  readonly pointers: readonly Value[];
}
const sourcePayloads = new WeakMap<CalculationSource, readonly (readonly P[])[]>();

/**
 * The calculation source of one checked keyed pointers(n) union: one Pointer Value per row and the
 * borrowed payloads a pointer site runs on. Nothing is checked beyond the response type: a position
 * no body could carry, a role outside the request or a row the incoming answers do not imply is
 * kept as supplied (prepareSource keeps its own checks for its own callers). Only the calculation
 * holds the key.
 */
export function projectCalculationSource(key: unknown, union: Value, vm: ValueWork): CalculationSource {
  requireCalculationKey(key);
  const u = open(union);
  if (!typeEqual(vm, POINTERS_RESPONSE_TY, u.type)) throw new Error("a source read has the pointers response type");
  const rows = u.payload as readonly (readonly P[])[];
  const payloads = Object.freeze(rows.map((r) => r[1] as readonly P[]));
  const out: CalculationSource = Object.freeze({ pointers: Object.freeze(payloads.map((p) => construct(POINTER_TY, p))) });
  sourcePayloads.set(out, payloads);
  return out;
}
