// Expanded type checking and checked value construction: spec/alg2/01-values.md §1.

import { isUint8Array } from "node:util/types";
import { reducedWithWidths, width } from "../assertion.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import {
  construct, type Int, KINDS, LIST, NONE, OPTION, type P, payloadNodes, RECORD, type ScalarKind,
  SCALARS, SET, TARGET, TUPLE, type Ty, typeLevels, typeNodes, type Value,
} from "./rep.ts";
import { compareText, element, findName } from "./order.ts";
import { realLength, realView } from "../octets.ts";

export type MakeResult =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: "invalid-value" };

/** An invalid type or input, thrown inside construction and caught at the boundary. */
export class Invalid {}

export class Build {
  readonly path = new Set<object>();
  readonly buffers = new Map<Uint8Array, Uint8Array>();
  readonly budget: Budget;
  readonly ceiling: number;
  used = 0;

  constructor(budget: Budget = new Budget(), ceiling: number = budget.nodeCeiling()) {
    this.budget = budget;
    this.ceiling = ceiling;
  }

  get remaining(): number {
    return this.ceiling - this.used;
  }

  requireNodes(count: number): void {
    if (count > this.ceiling - this.used) {
      this.budget.checkValueNodes(this.used + count, "construction");
      this.budget.spendRunNodes(this.used + count, "construction");
    }
  }

  node(): void {
    this.requireNodes(1);
    this.used += 1;
  }

  consumeNodes(count: number): void {
    this.requireNodes(count);
    this.used += count;
  }

  enter(input: object): void {
    if (this.path.has(input)) throw new Invalid();
    this.path.add(input);
  }
  leave(input: object): void {
    this.path.delete(input);
  }

  /** Retain strings directly; content-keyed caches risk quadratic cost on long equal-length strings. */
  text(value: unknown): string {
    if (typeof value !== "string") throw new Invalid();
    for (let i = 0; i < value.length;) {
      const cp = value.codePointAt(i)!;
      if (cp >= 0xd800 && cp <= 0xdfff) throw new Invalid();
      i += cp > 0xffff ? 2 : 1;
    }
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
    const length = realLength(value);
    if (required !== undefined && length !== required) throw new Invalid();
    const copy = new Uint8Array(realView(value, length));
    this.buffers.set(value, copy);
    return copy;
  }

  int(value: unknown): Int {
    if (typeof value !== "bigint") throw new Invalid();
    return { z: value, w: width(value) };
  }
}

export function typeFits(ty: Ty, budget: Budget): void {
  budget.checkDepth(typeLevels(ty), "result type");
  budget.checkValueNodes(typeNodes(ty), "result type");
}

export function makeValue(type: unknown, input: unknown, limits?: Limits): MakeResult {
  return makeValueIn(type, input, freshBudget(limits));
}

export function makeValueIn(type: unknown, input: unknown, budget: Budget): MakeResult {
  const b = new Build(budget);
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
export function sequence(b: Build, value: unknown): { items: readonly unknown[]; count: number } {
  if (!Array.isArray(value)) throw new Invalid();
  const count = value.length;
  if (!Number.isSafeInteger(count) || count < 0) throw new Invalid();
  b.requireNodes(count);
  return { items: value, count };
}

export function checkType(b: Build, input: unknown, level: number): Ty {
  b.budget.checkDepth(level, "type");
  if (!isObject(input)) throw new Invalid();
  b.enter(input);
  b.node();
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

export function emptyRecord(): Ty {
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
  entries.sort((x, y) => compareText(x.name, y.name, b.budget));
  for (let i = 1; i < entries.length; i += 1) {
    if (compareText(entries[i - 1]!.name, entries[i]!.name, b.budget) === 0) throw new Invalid();
  }
  return Object.freeze({
    k: RECORD,
    names: Object.freeze(entries.map((e) => e.name)),
    types: Object.freeze(entries.map((e) => e.type)),
  });
}

function checkValue(b: Build, ty: Ty, input: unknown): P {
  const k = ty.k;
  if (k < TARGET) {
    b.node();
    if (!isObject(input) || (input as { kind?: unknown }).kind !== KINDS[k]) throw new Invalid();
    return scalar(b, k, input);
  }
  if (k === TARGET) {
    b.node();
    if (!isObject(input)) throw new Invalid();
    const v = KINDS.indexOf((input as { kind?: unknown }).kind as ScalarKind);
    if (v < 0) throw new Invalid();
    return Object.freeze({ v, p: scalar(b, v, input) });
  }
  if (typeof input !== "object" || input === null) throw new Invalid();
  b.enter(input);
  b.node();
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
      payload = Object.freeze(k === SET ? canonicalSet(of, out, b.budget) : out);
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
        const at = findName(r.names, b.text(pair[0]), b.budget);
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
      if (!reducedWithWidths(n, d, wn, wd, b.budget)) throw new Invalid();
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
function canonicalSet(of: Ty, elements: P[], budget: Budget): P[] {
  elements.sort((x, y) => element(of, x, y, budget));
  const out: P[] = [];
  for (const e of elements) {
    if (out.length === 0 || element(of, out[out.length - 1]!, e, budget) !== 0) out.push(e);
  }
  return out;
}

/** A checked private copy of the expected type, or undefined when none was given. */
export function expectedType(expected: unknown, budget: Budget = new Budget()): Ty | undefined {
  if (expected === undefined) return undefined;
  try {
    return checkType(new Build(budget), expected, 1);
  } catch (error) {
    if (error instanceof Invalid) throw new TypeError("the expected type is not a valid ValueType");
    throw error;
  }
}
