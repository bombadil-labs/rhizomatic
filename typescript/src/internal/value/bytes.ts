// Canonical typed bytes, both ways, and the records built from them: spec/alg2/05-typed-bytes.md,
// 12-result-bytes.md §1, 13-invocations.md §1, 14-basis.md and 15-replay.md §§1–2.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { reducedWithWidths, sha256, width } from "../../assertion.ts";
import { ExecutionLimit, framed, itemEnd, Work } from "../../restricted.ts";
import { MAX_ITEM_OCTETS, MAX_NODES, MAX_RESULT_FIELDS, MAX_TYPE_LEVELS } from "../limits.ts";
import {
  type Byt, construct, counted, type Int, KINDS, LIST, NONE, type Num, type Occ, open, OPTION,
  type P, payloadNodes, RECORD, SCALARS, SET, type Some, TARGET, type Tgt, TUPLE, type Ty,
  typeLevels, typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { compareText, element, MAX_COMPARISON_WIDTH, typeEqual } from "./order.ts";
import { Build, expectedType, Invalid } from "./construct.ts";
import { showType } from "./inspect.ts";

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
export class PortableSizer extends Sizer {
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
export class Out {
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

/** The real extent of a Uint8Array or Buffer, bounded first. Shared storage is copied once. */
export function snapshot(m: ValueWork, bytes: unknown): Uint8Array {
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

/**
 * One schema item. Each type occurrence is one node and one level as in makeValue. A declared
 * count is checked against the remaining nodes before any child is read. Record names must be
 * strictly increasing as received, each checked against its predecessor once.
 */
export function readType(b: Build, c: Cursor, level: number): Ty {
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
export function readPayload(b: Build, c: Cursor, ty: Ty): P {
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
