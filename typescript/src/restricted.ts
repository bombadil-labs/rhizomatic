// Restricted CBOR byte handling shared by assertions and proofs: spec/alg2/02-assertion-bytes.md §1.
//
// framed() checks that the whole input is one item in the restricted vocabulary. Reader then
// reads a framed item by a fixed layout. Neither builds a general value tree.

import { isUtf8 } from "node:buffer";
import { isSharedArrayBuffer } from "node:util/types";

/** Check and retain the same bytes even if another worker writes during verification.
 * Callers still need synchronization for an atomic handoff from a writer. */
export function stableBytes(bytes: Uint8Array): Uint8Array {
  return isSharedArrayBuffer(bytes.buffer) ? new Uint8Array(bytes) : bytes;
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/**
 * 02 §1 framing of the whole input: one item in the restricted vocabulary, nothing after it.
 *
 * Iterative, so nesting depth costs only one counter per open array. Every declared length is
 * checked against the remaining input before use. Work is linear in the input size, plus the
 * strict UTF-8 check of each text.
 */
export function framed(bytes: Uint8Array): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const open: number[] = []; // items still owed by each enclosing array
  let items = 1; // items owed by the innermost open array, or at the top level
  let bignum = false; // the next item is the content of a bignum tag
  let at = 0;
  while (items > 0 || open.length > 0) {
    if (items === 0) {
      items = open.pop()!;
      continue;
    }
    items -= 1;
    if (at >= bytes.length) return false;
    const major = bytes[at]! >> 5;
    const info = bytes[at]! & 0x1f;
    at += 1;
    if (bignum && major !== 2) return false;
    if (major === 7) {
      if (info < 20 || info > 22) return false; // only false, true and null
      continue;
    }
    // A definite argument in its shortest form. 28–31 are reserved or indefinite.
    let argument: number | bigint = info;
    if (info > 27) return false;
    if (info >= 24) {
      const width = 1 << (info - 24);
      if (bytes.length - at < width) return false;
      if (width === 1) argument = view.getUint8(at);
      else if (width === 2) argument = view.getUint16(at);
      else if (width === 4) argument = view.getUint32(at);
      else argument = view.getBigUint64(at);
      at += width;
      const floor = width === 1 ? 24 : width === 2 ? 0x100 : width === 4 ? 0x10000 : 0x100000000n;
      if (argument < floor) return false;
    }
    const remaining = bytes.length - at;
    if (major === 2 || major === 3) {
      if (argument > remaining) return false;
      const end = at + Number(argument);
      if (major === 3 && !isUtf8(bytes.subarray(at, end))) return false;
      // A bignum magnitude is at least 2^64: nine or more octets with no leading zero.
      if (bignum && (end - at < 9 || bytes[at] === 0)) return false;
      bignum = false;
      at = end;
    } else if (major === 4) {
      // Each element needs at least one octet.
      if (argument > remaining) return false;
      open.push(items);
      items = Number(argument);
    } else if (major === 6) {
      // Only the bignum tags 2 and 3, each on one following byte string.
      if (argument !== 2 && argument !== 3) return false;
      bignum = true;
      items += 1;
    } else if (major === 5) {
      return false;
    }
  }
  return at === bytes.length;
}

/**
 * Reads a framed item by the fixed layout. Each method consumes one item when it returns a value.
 * A null or undefined result means a layout or value violation; the caller stops at once.
 * Every returned octet sequence is a fresh copy.
 */
export class Reader {
  private readonly bytes: Uint8Array;
  private at = 0;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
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

  bstr(): Uint8Array | null {
    const n = this.take(2);
    if (n === null) return null;
    const start = this.at;
    this.at += Number(n);
    return new Uint8Array(this.bytes.subarray(start, this.at));
  }

  fixed(): Uint8Array | null {
    const value = this.bstr();
    return value === null || value.length !== 32 ? null : value;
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
