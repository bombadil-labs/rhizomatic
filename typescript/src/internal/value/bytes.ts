// Canonical typed bytes and records built from them: spec/alg2/05-typed-bytes.md, 12-result-bytes.md §1, 13-invocations.md §1, 14-basis.md and 15-replay.md §§1–2.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { reducedWithWidths, sha256, width } from "../../assertion.ts";
import { ExecutionLimit, framed, itemEnd } from "../../restricted.ts";
import { chargeFraction, type FractionBudget, freshFractionBudget } from "../fractions.ts";
import { MAX_ITEM_OCTETS, MAX_NODES, MAX_RESULT_FIELDS, MAX_TYPE_LEVELS } from "../limits.ts";
import {
  type Byt, construct, counted, type Int, KINDS, LIST, NONE, type Num, type Occ, open, OPTION,
  type P, payloadNodes, RECORD, SCALARS, SET, type Some, TARGET, type Tgt, TUPLE, type Ty,
  typeLevels, typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { compareText, element, MAX_COMPARISON_WIDTH, typeEqual } from "./order.ts";
import { Build, expectedType, Invalid } from "./construct.ts";
import { showType } from "./inspect.ts";
import { argumentOf, envelope, headSize, ItemWriter, TWO_64 } from "../wire.ts";
import { realLength, realView } from "../octets.ts";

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
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** ["rhizomatic.value", 2, "preview.1", followed by the type and payload: 29 octets. */
const PREFIX = envelope(5, VALUE_DOMAIN);
const PAIR_HEAD = 0x82;

interface Opened { readonly value: Value; readonly ty: Ty; readonly p: P }
interface OpenedField extends Opened { readonly label: string }

/** Scalar components on the wire, by variant. One component is written bare, more as an array. */
const FIELD_COUNT = [1, 2, 1, 2, 1, 1, 1, 1, 3, 2] as const;

export function encodeValue(value: Value): EncodedValue {
  const { type, payload } = open(value);
  const bytes = emit(PREFIX, type, payload);
  return { bytes, digest: sha256(bytes) };
}

/** The embedded [type, payload] pair of 05 §1, under the preview.1 binding the caller assumes. */
export function encodeValuePair(value: Value): EncodedPair {
  const { type, payload } = open(value);
  return { bytes: emit(Uint8Array.of(PAIR_HEAD), type, payload) };
}

function emit(prefix: Uint8Array, ty: Ty, p: P): Uint8Array {
  const sizer = new Sizer(prefix.length);
  sizer.type(ty);
  sizer.payload(ty, p);
  const out = new Out(new Uint8Array(sizer.total));
  out.to.raw(prefix);
  out.type(ty);
  out.payload(ty, p);
  if (out.to.at !== sizer.total) throw new Error("typed value size disagrees with its encoding");
  return out.to.bytes;
}

/** Single traversal shared by Sizer and Out so measured size always matches written size (spec/alg2/05-typed-bytes.md §§2–3). */
export abstract class TypedItem {
  /** One type node or one payload node, before its octets. */
  abstract node(type: 0 | 1, payload: 0 | 1): void;
  /** Items of one octet each. A Sizer adds them in one step, and a stop reports that total. */
  abstract octets(...items: number[]): void;
  abstract head(major: number, argument: number): void;
  abstract text(s: string): void;
  abstract bstr(b: Uint8Array): void;
  /** An integer and the stored width of its magnitude. */
  abstract integer(z: bigint, w: number): void;

  type(ty: Ty): void {
    this.node(1, 0);
    const k = ty.k;
    if (k <= TARGET) return this.octets(k);
    this.octets(PAIR_HEAD, k);
    if (k === OPTION || k === LIST || k === SET) return this.type((ty as { of: Ty }).of);
    const types = (ty as { types: readonly Ty[] }).types;
    this.head(4, types.length);
    if (k === RECORD) {
      const names = (ty as { names: readonly string[] }).names;
      for (let i = 0; i < types.length; i += 1) {
        this.octets(PAIR_HEAD);
        this.text(names[i]!);
        this.type(types[i]!);
      }
    } else {
      for (const t of types) this.type(t);
    }
  }

  payload(ty: Ty, p: P): void {
    this.node(0, 1);
    const k = ty.k;
    if (k < TARGET) return this.scalar(k, p, false);
    switch (k) {
      case TARGET:
        return this.scalar((p as Tgt).v, (p as Tgt).p, true);
      case OPTION:
        this.head(4, p === NONE ? 0 : 1);
        if (p !== NONE) this.payload((ty as { of: Ty }).of, (p as Some).some);
        return;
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

  /** Under Target the array also holds the variant code. */
  scalar(v: number, p: P, tagged: boolean): void {
    const fields = FIELD_COUNT[v]!;
    if (tagged) this.octets(0x81 + fields, v);
    else if (fields > 1) this.octets(0x80 + fields);
    switch (KINDS[v]) {
      case "bool":
        return this.octets(p === true ? 0xf5 : 0xf4);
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

class Sizer extends TypedItem {
  total: number;
  readonly limit: number;
  readonly what: string;
  constructor(start: number, limit: number = MAX_ITEM_OCTETS, what = "a typed value item") {
    super();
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
  node(): void {}
  octets(...items: number[]): void { this.add(items.length); }
  head(_major: number, argument: number | bigint): void { this.add(headSize(argument)); }
  text(s: string): void { this.string(Buffer.byteLength(s, "utf8")); }
  bstr(b: Uint8Array): void { this.string(b.length); }
  integer(z: bigint): void {
    const a = argumentOf(z);
    if (a < TWO_64) return this.head(0, a);
    this.add(1);
    this.string(width(a));
  }
  private string(n: number): void {
    this.add(headSize(n));
    this.add(n);
  }
}

/** Predicts fresh-reader comparison cost while sizing; filtering a Set can make non-adjacent Numbers neighbours. */
export class PortableSizer extends Sizer {
  readonly receipt = freshFractionBudget();
  private maxNumerator = 0;
  private maxDenominator = 0;
  private readonly measured = new Map<Value, { octets: number; fractions: number }>();

  constructor(start: number, limit: number, what: string) {
    super(start, limit, what);
  }

  value({ value, ty, p }: Opened): void {
    const prior = this.measured.get(value);
    if (prior === undefined) {
      const before = this.total;
      const beforeRemaining = this.receipt.remaining;
      this.type(ty);
      this.payload(ty, p);
      this.measured.set(value, { octets: this.total - before, fractions: beforeRemaining - this.receipt.remaining });
    } else {
      this.add(prior.octets);
      if (prior.fractions > 0) chargeFraction(this.receipt, prior.fractions, 1);
    }
  }

  /** One record pair [[14, fields], payloads], a field at a time. */
  record(fields: readonly OpenedField[]): void {
    this.octets(PAIR_HEAD, PAIR_HEAD, RECORD);
    this.head(4, fields.length);
    for (const f of fields) {
      this.octets(PAIR_HEAD);
      this.text(f.label);
      this.value(f);
    }
    this.head(4, fields.length);
  }

  override scalar(v: number, p: P, tagged: boolean): void {
    if (KINDS[v] === "number") {
      const { wn, wd } = p as Num;
      chargeFraction(this.receipt, wn, wd);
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
      if (element(of, items[i - 1]!, items[i]!) >= 0) throw new Error("a checked Set is out of order");
    }
  }
}

/** Writes into storage of the exact size the Sizer measured. */
export class Out extends TypedItem {
  readonly to: ItemWriter;
  constructor(bytes: Uint8Array) {
    super();
    this.to = new ItemWriter(bytes);
  }

  node(): void {}
  octets(...items: number[]): void { for (const x of items) this.to.bytes[this.to.at++] = x; }
  head(major: number, argument: number): void { this.to.head(major, argument); }
  text(s: string): void {
    const n = Buffer.byteLength(s, "utf8");
    this.to.text(s, n);
  }
  bstr(b: Uint8Array): void {
    this.to.bstr(b);
  }
  integer(z: bigint, _w: number): void {
    this.to.integer(z);
  }

  /** One embedded [type, payload] pair. */
  pair({ ty, p }: Opened): void {
    this.octets(PAIR_HEAD);
    this.type(ty);
    this.payload(ty, p);
  }

  /** One record pair: every field type, then every payload. */
  record(fields: readonly OpenedField[]): void {
    this.octets(PAIR_HEAD, PAIR_HEAD, RECORD);
    this.head(4, fields.length);
    for (const f of fields) {
      this.octets(PAIR_HEAD);
      this.text(f.label);
      this.type(f.ty);
    }
    this.head(4, fields.length);
    for (const f of fields) this.payload(f.ty, f.p);
  }
}

export function decodeValue(bytes: Uint8Array, expected?: ValueType): DecodeValueResult {
  return decodeValueIn(bytes, expected, freshFractionBudget());
}

export function decodeValueIn(bytes: Uint8Array, expected: ValueType | undefined, fractions: FractionBudget): DecodeValueResult {
  const want = expectedType(expected);
  const input = snapshot(bytes);
  if (!framed(input)) return { ok: false, reason: "invalid-encoding" };
  const c = new Cursor(input);
  const count = c.array();
  if (count === null || count === 0 || c.text() !== VALUE_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (count < 3 || c.uint() !== VALUE_GENERATION || c.text() !== VALUE_PROFILE) {
    return { ok: false, reason: "unsupported" };
  }
  if (count !== 5) return { ok: false, reason: "invalid-value" };
  const decoded = typedItem(c, want, fractions);
  if (!decoded.ok) return decoded;
  return { ok: true, value: decoded.value, digest: sha256(input) };
}

export function decodeValuePair(bytes: Uint8Array, expected?: ValueType): DecodePairResult {
  return decodeValuePairIn(bytes, expected, freshFractionBudget());
}

export function decodeValuePairIn(bytes: Uint8Array, expected: ValueType | undefined, fractions: FractionBudget): DecodePairResult {
  const want = expectedType(expected);
  const input = snapshot(bytes);
  if (!framed(input)) return { ok: false, reason: "invalid-encoding" };
  const c = new Cursor(input);
  if (c.array() !== 2) return { ok: false, reason: "invalid-value" };
  return typedItem(c, want, fractions);
}

/** The real extent of a Uint8Array or Buffer, bounded first. Shared storage is copied once. */
export function snapshot(bytes: unknown): Uint8Array {
  if (!isUint8Array(bytes)) throw new TypeError("the input must be a Uint8Array");
  const length = realLength(bytes);
  if (length > MAX_ITEM_OCTETS) throw new ExecutionLimit(`a typed value item exceeds ${MAX_ITEM_OCTETS} octets`);
  const view = realView(bytes, length);
  if (!isSharedArrayBuffer(view.buffer)) return view;
  return new Uint8Array(view);
}

/** The type and payload items, then the expected type. The cursor is framed and positioned. */
function typedItem(c: Cursor, want: Ty | undefined, fractions: FractionBudget): DecodePairResult {
  const b = new Build(fractions);
  let value: Value;
  try {
    const ty = readType(b, c, 1);
    value = construct(ty, readPayload(b, c, ty));
    if (c.at !== c.bytes.length) throw new Error("a framed typed item was not fully consumed");
    if (want !== undefined && !typeEqual(ty, want)) return { ok: false, reason: "type-mismatch" };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-value" };
    throw error;
  }
  return { ok: true, value };
}

export class Cursor {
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

export function readType(b: Build, c: Cursor, level: number): Ty {
  if (level > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a type exceeds ${MAX_TYPE_LEVELS} levels`);
  b.node();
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
        if (i > 0 && compareText(names[i - 1]!, name) >= 0) throw new Invalid();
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

export function readPayload(b: Build, c: Cursor, ty: Ty): P {
  b.node();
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
        if (k === SET && i > 0 && element(of, out[i - 1]!, e) >= 0) throw new Invalid();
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
      const { z: n, w: wn } = readInt(c);
      const { z: d, w: wd } = readInt(c);
      if (d <= 0n) throw new Invalid();
      if (!reducedWithWidths(n, d, wn, wd, b.fractions)) throw new Invalid();
      return Object.freeze({ n, d, wn, wd });
    }
    case "text":
      return readText(c);
    case "bytes": {
      const media = readText(c);
      if (media === "") throw new Invalid();
      return Object.freeze({ media, contents: readBytes(c) });
    }
    case "time":
      return readInt(c);
    case "entity": {
      const name = readBytes(c);
      if (name.length === 0) throw new Invalid();
      return name;
    }
    case "ref":
    case "key": {
      const value = readBytes(c);
      if (value.length !== 32) throw new Invalid();
      return value;
    }
    case "external":
      return Object.freeze([readText(c), readText(c), readText(c)]);
    case "occurrence": {
      const address = readBytes(c);
      if (address.length !== 32) throw new Invalid();
      const position = readInt(c);
      if (position.z < 0n) throw new Invalid();
      return Object.freeze({ address, position });
    }
    default:
      throw new Error("unreachable scalar code");
  }
}

function readText(c: Cursor): string {
  const s = c.text();
  if (s === null) throw new Invalid();
  return s;
}

function readBytes(c: Cursor): Uint8Array {
  const value = c.bstr();
  if (value === null) throw new Invalid();
  return value;
}

function readInt(c: Cursor): Int {
  const z = c.integer();
  if (z === null) throw new Invalid();
  return Object.freeze({ z, w: width(z) });
}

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

function openPair(value: Value): Opened {
  const { type, payload } = open(value);
  return { value, ty: type, p: payload };
}

function openField({ label, value }: RecordField): OpenedField {
  if (typeof label !== "string") throw new TypeError("expected a result label");
  const field = { label, ...openPair(value) };
  if (!relationTy(field.ty)) throw new Error("a result field must be a relation");
  return field;
}

/** One result record against its type levels, then its expanded nodes: the outer record counts one level, one type node and one payload node. */
function boundRecord(fields: readonly OpenedField[], levels: number, maxNodes: number): void {
  let deepest = 0;
  let nodes = 2;
  for (const f of fields) {
    deepest = Math.max(deepest, typeLevels(f.ty));
    nodes += typeNodes(f.ty) + payloadNodes(f.ty, f.p);
  }
  if (1 + deepest > levels) throw new ExecutionLimit(`a result record exceeds ${levels} type levels`);
  if (nodes > maxNodes) throw new ExecutionLimit(`a result record exceeds ${maxNodes} expanded nodes`);
}

export function labelOrder(a: string, b: string): number {
  return compareText(a, b);
}

export function readResultRecord(
  bytes: Uint8Array,
  at: number,
  allowance: number,
  minimum: 0 | 1,
  fractions: FractionBudget = freshFractionBudget(),
): RecordRead | null {
  if (!Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(allowance) || allowance < 0 ||
      allowance > MAX_RESULT_FIELDS || (minimum !== 0 && minimum !== 1)) throw new TypeError("invalid record bounds");
  const input = snapshot(bytes);
  const end = itemEnd(input, at);
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  const b = new Build(fractions);
  try {
    if (c.array() !== 2) throw new Invalid();
    b.node();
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
      if (name === "") throw new Invalid();
      if (i > 0 && compareText(names[i - 1]!, name) >= 0) throw new Invalid();
      const ty = readType(b, c, 2);
      if (!relationTy(ty)) throw new Invalid();
      names.push(name);
      types.push(ty);
    }
    b.node();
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
  }
}

export function readEmbeddedPair(
  bytes: Uint8Array, at: number, fractions: FractionBudget = freshFractionBudget(),
): { readonly value: Value; readonly end: number; readonly nodes: number } | null {
  if (!Number.isSafeInteger(at) || at < 0) throw new TypeError("invalid pair offset");
  const input = snapshot(bytes);
  const end = itemEnd(input, at);
  if (end === null) return null;
  const c = new Cursor(input);
  c.at = at;
  const b = new Build(fractions);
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

export function writeResultRecords(
  head: Uint8Array,
  records: readonly (readonly RecordField[])[],
  maxOctets: number,
): { readonly bytes: Uint8Array; readonly spans: readonly (readonly [start: number, end: number])[] } {
  // No caller-provided array method may see the private type or payload.
  if (!Number.isSafeInteger(maxOctets) || maxOctets < 0 || maxOctets > MAX_ITEM_OCTETS) throw new TypeError("invalid result size limit");
  const prefix = snapshot(head);
  const opened: OpenedField[][] = [];
  let count = 0;
  for (const fields of records) {
    if (opened.length === 2) throw new TypeError("a result has at most two records");
    const row: OpenedField[] = [];
    for (const { label, value } of fields) {
      if (++count > MAX_RESULT_FIELDS) throw new ExecutionLimit(`a result exceeds ${MAX_RESULT_FIELDS} fields`);
      row.push(openField({ label, value }));
    }
    opened.push(row);
  }
  for (const fields of opened) boundRecord(fields, MAX_TYPE_LEVELS, MAX_NODES);
  // Exact size first, each distinct value measured once in this call.
  const sizer = new PortableSizer(prefix.length, maxOctets, "a result");
  for (const fields of opened) sizer.record(fields);
  const out = new Out(new Uint8Array(sizer.total));
  const { to } = out;
  to.raw(prefix);
  const spans: (readonly [number, number])[] = [];
  for (const fields of opened) {
    const start = to.at;
    out.record(fields);
    spans.push(Object.freeze([start, to.at] as const));
  }
  if (to.at !== sizer.total) throw new Error("a result's size disagrees with its encoding");
  return Object.freeze({ bytes: to.bytes, spans: Object.freeze(spans) });
}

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
  /** Expanded nodes across the pairs. */
  readonly nodes: number;
  /** Writes the pairs, without their array head, at `at` in `bytes`. Returns the offset after them. */
  readonly write: (bytes: Uint8Array, at: number) => number;
}

export function sizeArgumentPairs(
  values: readonly Value[], start: number, bounds: ArgumentBounds,
): SizedArguments {
  const opened: Opened[] = [];
  for (const value of values) opened.push(openPair(value));
  const sizer = new PortableSizer(start, bounds.octets, "an invocation item");
  return sizePairs(opened, sizer, bounds);
}

function sizePairs(
  opened: readonly Opened[], sizer: PortableSizer, bounds: ArgumentBounds,
): SizedArguments {
  let nodes = 0;
  for (const x of opened) {
    if (typeLevels(x.ty) > bounds.levels) throw new ExecutionLimit(`an argument exceeds ${bounds.levels} type levels`);
    const n = typeNodes(x.ty) + payloadNodes(x.ty, x.p);
    if (n > bounds.pairNodes) throw new ExecutionLimit(`an argument exceeds ${bounds.pairNodes} expanded nodes`);
    if (n > bounds.nodes - nodes) throw new ExecutionLimit(`the arguments exceed ${bounds.nodes} expanded nodes`);
    nodes += n;
    sizer.octets(PAIR_HEAD);
    sizer.value(x);
  }
  return Object.freeze({
    total: sizer.total,
    nodes,
    write(bytes: Uint8Array, at: number): number {
      if (!isUint8Array(bytes)) throw new TypeError("the destination must be a Uint8Array");
      const length = realLength(bytes);
      if (!Number.isSafeInteger(at) || at < 0 || at > length) throw new RangeError("invalid argument offset");
      const out = new Out(realView(bytes, length).subarray(at));
      for (const x of opened) out.pair(x);
      return at + out.to.at;
    },
  });
}

/** The ceiling of the two node aggregates of one Basis: argument pairs, and request keys with strict responses. */
export const MAX_AGGREGATE_NODES = 262_144;

/** Aggregate 0 = arguments/context, aggregate 1 = request keys and strict responses. */
export type Segment =
  | Uint8Array
  | { readonly pair: Value; readonly aggregate: 0 | 1 }
  | { readonly record: readonly RecordField[] };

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
  /** Allocates the measured item and writes every segment. */
  readonly write: () => Uint8Array;
}

export function sizeSegments(
  segments: readonly Segment[], bounds: SegmentBounds,
  kind: "basis" | "evaluation" = "basis",
): SizedSegments {
  const within = (n: unknown, max: number) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;
  if (typeof bounds !== "object" || bounds === null) throw new TypeError("the bounds are an object");
  const { octets, levels, pairNodes } = bounds;
  const { aggregates: caps } = bounds;
  const aggregates = [caps[0], caps[1]] as const;
  if (!within(octets, MAX_ITEM_OCTETS) || !within(levels, MAX_TYPE_LEVELS) || !within(pairNodes, MAX_NODES) ||
      !within(aggregates[0], MAX_AGGREGATE_NODES) || !within(aggregates[1], MAX_AGGREGATE_NODES)) {
    throw new TypeError("a ceiling can only be lowered");
  }
  const opened: (
    | { readonly kind: 0; readonly raw: Uint8Array }
    | { readonly kind: 1; readonly pair: Opened; readonly aggregate: 0 | 1 }
    | { readonly kind: 2; readonly fields: readonly OpenedField[] }
  )[] = [];
  for (const segment of segments) {
    if (isUint8Array(segment)) {
      opened.push({ kind: 0, raw: realView(segment) });
    } else if ("pair" in segment) {
      opened.push({ kind: 1, pair: openPair(segment.pair), aggregate: segment.aggregate === 1 ? 1 : 0 });
    } else {
      const fields: OpenedField[] = [];
      for (const field of segment.record) fields.push(openField(field));
      if (fields.length > MAX_RESULT_FIELDS) throw new ExecutionLimit(`a result exceeds ${MAX_RESULT_FIELDS} fields`);
      opened.push({ kind: 2, fields });
    }
  }
  const item = kind === "evaluation" ? "an evaluation" : "a Basis item";
  const aggregate = kind === "evaluation" ? "the evaluation key aggregate" : "a Basis aggregate";
  const sizer = new PortableSizer(0, octets, item);
  const used = [0, 0];
  for (const x of opened) {
    if (x.kind === 0) {
      sizer.add(x.raw.length);
      continue;
    }
    if (x.kind === 1) {
      const { ty, p } = x.pair;
      if (typeLevels(ty) > levels) throw new ExecutionLimit(`an embedded pair exceeds ${levels} type levels`);
      const n = typeNodes(ty) + payloadNodes(ty, p);
      if (n > pairNodes) throw new ExecutionLimit(`an embedded pair exceeds ${pairNodes} expanded nodes`);
      if (n > aggregates[x.aggregate] - used[x.aggregate]!) throw new ExecutionLimit(`${aggregate} exceeds ${aggregates[x.aggregate]} expanded nodes`);
      used[x.aggregate]! += n;
      sizer.octets(PAIR_HEAD);
      sizer.value(x.pair);
      continue;
    }
    boundRecord(x.fields, levels, pairNodes);
    sizer.record(x.fields);
  }
  const total = sizer.total;
  return Object.freeze({
    total,
    write(): Uint8Array {
      const out = new Out(new Uint8Array(total));
      const { to } = out;
      for (const x of opened) {
        if (x.kind === 0) {
          if (to.at + x.raw.length > total) throw new Error(`${item}'s size disagrees with its encoding`);
          to.raw(x.raw);
        } else if (x.kind === 1) out.pair(x.pair);
        else out.record(x.fields);
      }
      if (to.at !== total) throw new Error(`${item}'s size disagrees with its encoding`);
      return to.bytes;
    },
  });
}

export function pairOctets(value: Value, limit: number): number {
  const { type, payload } = open(value);
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("invalid octet limit");
  const sizer = new Sizer(0, limit, "a key pair");
  sizer.octets(PAIR_HEAD);
  sizer.type(type);
  sizer.payload(type, payload);
  return sizer.total;
}

export function readTypeItem(bytes: Uint8Array): ValueType | null {
  const b = new Build();
  const c = new Cursor(bytes);
  try {
    const ty = readType(b, c, 1);
    return c.at === bytes.length ? showType(ty) : null;
  } catch (error) {
    if (error instanceof Invalid) return null;
    throw error;
  }
}
