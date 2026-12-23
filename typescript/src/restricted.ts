// Restricted CBOR framing and layout reading shared by assertions, proofs and files: spec/alg2/02-assertion-bytes.md §1.

import { isSharedArrayBuffer } from "node:util/types";
import { scanItem } from "./internal/framing.ts";

/** A recognized form needs a check this witness does not implement. */
export class Unimplemented extends Error {
  override name = "Unimplemented";
}

/** Execution stopped at a host limit. This is not a semantic outcome. */
export class ExecutionLimit extends Error {
  override name = "ExecutionLimit";
}

/** 02 §4: an encoding of at least 2^61 octets lies outside the SHA-256 message domain. */
export const MAX_OCTETS = 2 ** 61;
const TWO_64 = 1n << 64n;
const utf8 = new TextEncoder();

/** Collects output chunks and copies them once. Callers can lend stable bytes until finish(). */
export class Writer {
  private readonly chunks: Uint8Array[] = [];
  private size = 0;
  private readonly maxOctets: number | undefined;

  constructor(maxOctets?: number) {
    this.maxOctets = maxOctets;
  }

  private push(chunk: Uint8Array): this {
    this.chunks.push(chunk);
    this.size += chunk.length;
    if (this.size >= MAX_OCTETS) throw new ExecutionLimit("the encoding reaches 2^61 octets");
    if (this.maxOctets !== undefined && this.size > this.maxOctets) {
      throw new ExecutionLimit(`the encoding exceeds ${this.maxOctets} octets`);
    }
    return this;
  }

  /** A head with the shortest argument. */
  head(major: number, argument: number | bigint): this {
    const m = BigInt(argument);
    const top = major << 5;
    if (m < 24n) return this.push(Uint8Array.of(top | Number(m)));
    const width = m < 0x100n ? 1 : m < 0x10000n ? 2 : m < 0x100000000n ? 4 : 8;
    const chunk = new Uint8Array(1 + width);
    chunk[0] = top | (24 + Math.log2(width));
    for (let i = 0, v = m; i < width; i += 1, v >>= 8n) chunk[width - i] = Number(v & 0xffn);
    return this.push(chunk);
  }

  simple(octet: number): this {
    return this.push(Uint8Array.of(octet));
  }

  text(value: string): this {
    const bytes = utf8.encode(value);
    return this.head(3, bytes.length).push(bytes);
  }

  bstr(value: Uint8Array): this {
    return this.stableBstr(new Uint8Array(value));
  }

  /** Only for owned bytes that cannot change before finish(). */
  stableBstr(value: Uint8Array): this {
    return this.head(2, value.length).push(value);
  }

  integer(z: bigint): this {
    const negative = z < 0n;
    const m = negative ? -1n - z : z;
    if (m < TWO_64) return this.head(negative ? 1 : 0, m);
    let hex = m.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    return this.push(Uint8Array.of(negative ? 0xc3 : 0xc2)).bstr(Buffer.from(hex, "hex"));
  }

  optionalInteger(z: bigint | null): this {
    return z === null ? this.simple(0xf6) : this.integer(z);
  }

  finish(): Uint8Array {
    const bytes = new Uint8Array(this.size);
    let at = 0;
    for (const chunk of this.chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return bytes;
  }
}

/** Check and retain the same bytes even if another worker writes during verification.
 * Callers still need synchronization for an atomic handoff from a writer. */
export function stableBytes(bytes: Uint8Array): Uint8Array {
  return isSharedArrayBuffer(bytes.buffer) ? new Uint8Array(bytes) : bytes;
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** 02 §1 framing: tracks outstanding items starting at 1; every outstanding item requires >= 1 octet so counts are bounded against remaining bytes. O(n) at any nesting depth. */
export function framed(bytes: Uint8Array): boolean {
  return itemEnd(bytes, 0) === bytes.length;
}

/** Offset just after the first complete restricted item at start, without scanning trailing octets, or null if invalid. */
export function itemEnd(bytes: Uint8Array, start: number): number | null {
  const scanned = scanItem(bytes, start);
  return scanned === null ? null : scanned.end;
}

/** Unsigned octet order, proper prefix first. */
export function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  if (i < n) return a[i]! - b[i]!;
  return a.length - b.length;
}

export class Reader {
  private readonly bytes: Uint8Array;
  private at = 0;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  /** The offset of the next unread item. */
  get position(): number {
    return this.at;
  }

  /** Moves forward to `offset`, just after an item another reader consumed within these bytes. */
  seek(offset: number): void {
    if (!Number.isSafeInteger(offset) || offset < this.at || offset > this.bytes.length) throw new RangeError("a reader only moves forward within its bytes");
    this.at = offset;
  }

  private argument(info: number): bigint {
    if (info < 24) return BigInt(info);
    const width = 1 << (info - 24);
    let value = 0n;
    for (let i = 0; i < width; i += 1) value = (value << 8n) | BigInt(this.bytes[this.at++]!);
    return value;
  }

  /** The major type and argument of the next item, without consuming it. */
  private peek(): { major: number; info: number } {
    const initial = this.bytes[this.at]!;
    return { major: initial >> 5, info: initial & 0x1f };
  }

  private take(major: number): bigint | null {
    const head = this.peek();
    if (head.major !== major) return null;
    this.at += 1;
    return this.argument(head.info);
  }

  arrayHead(): number | null {
    const n = this.take(4);
    return n === null ? null : Number(n);
  }

  textOrNull(): string | null {
    const n = this.take(3);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    return strictUtf8.decode(this.bytes.subarray(start, this.at));
  }

  /** A byte string without copying it: a view into the input. */
  bstrView(): Uint8Array | null {
    const n = this.take(2);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    return this.bytes.subarray(start, this.at);
  }

  bstr(): Uint8Array | null {
    const n = this.take(2);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    return new Uint8Array(this.bytes.subarray(start, this.at));
  }

  fixed(): Uint8Array | null {
    // A malformed Ref or Key can fill almost the entire item. Check before copying.
    const view = this.bstrView();
    return view?.length === 32 ? new Uint8Array(view) : null;
  }

  /** A nonnegative integer below 2^64 in major type 0, as a number when it is small. */
  smallUint(): number | null {
    const n = this.take(0);
    return n === null || n > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(n);
  }

  integer(): bigint | null {
    const { major, info } = this.peek();
    if (major === 0 || major === 1) {
      this.at += 1;
      const m = this.argument(info);
      return major === 0 ? m : -1n - m;
    }
    if (major !== 6) return null;
    this.at += 1;
    const tag = this.argument(info);
    const magnitude = this.bstr()!; // framing admitted only bignums
    const m = BigInt(`0x${Buffer.from(magnitude.buffer, magnitude.byteOffset, magnitude.length).toString("hex")}`);
    return tag === 2n ? m : -1n - m;
  }

  /** undefined on a violation, null for None. */
  optionalInteger(): bigint | null | undefined {
    if (this.peekNull()) return null;
    return this.integer() ?? undefined;
  }

  bool(): boolean | null {
    const octet = this.bytes[this.at];
    if (octet !== 0xf4 && octet !== 0xf5) return null;
    this.at += 1;
    return octet === 0xf5;
  }

  /** Consumes a null item if one is next. */
  peekNull(): boolean {
    if (this.bytes[this.at] !== 0xf6) return false;
    this.at += 1;
    return true;
  }
}

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}
