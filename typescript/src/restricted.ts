// Restricted CBOR byte handling shared by assertions, proofs and files: spec/alg2/02-assertion-bytes.md §1.
//
// framed() checks that the whole input is one item in the restricted vocabulary. Reader then
// reads a framed item by a fixed layout. Neither builds a general value tree.

import { isUtf8 } from "node:buffer";
import { isSharedArrayBuffer } from "node:util/types";

/** Execution stopped at a host limit. This is not a semantic outcome. */
export class ExecutionLimit extends Error {
  override name = "ExecutionLimit";
}

/**
 * The local fraction budget of one meter: docs/alg2/2-1-fractions.md. A private execution policy
 * of this witness, not a wire limit. Each reduction check of (n, d) costs width(n) × width(d).
 */
export const FRACTION_BUDGET = 1_048_576;

/** 02 §4: an encoding of at least 2^61 octets lies outside the SHA-256 message domain. */
export const MAX_OCTETS = 2 ** 61;
const TWO_64 = 1n << 64n;
const utf8 = new TextEncoder();

/** Collects output chunks and copies them once. Callers can lend stable bytes until finish(). */
export class Writer {
  private readonly chunks: Uint8Array[] = [];
  private size = 0;

  private push(chunk: Uint8Array): this {
    this.chunks.push(chunk);
    this.size += chunk.length;
    if (this.size >= MAX_OCTETS) throw new ExecutionLimit("the encoding reaches 2^61 octets");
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

/**
 * Work charged by the assertion, proof and file operations (02 §4, 16 §5). Each field only grows.
 * A caller passes a fresh meter to observe one call; the default meter is discarded. A meter
 * passed to several calls shares its remaining fraction budget among them.
 */
export class Work {
  /** Units charged to fraction reduction checks, cumulative. Never above FRACTION_BUDGET. */
  fractions = 0;
  /** Octets examined by framing, including every argument and string octet. */
  framed = 0;
  /** Items counted by framing. */
  items = 0;
  /** Member comparisons, and the octets they examined. */
  comparisons = 0;
  compared = 0;
  /** Octets copied out of input or into output. */
  copied = 0;
  /** Octets hashed with SHA-256. */
  hashed = 0;
  /** Assertion bodies decoded, and proofs given to the Ed25519 predicate. */
  bodies = 0;
  verifications = 0;
  /** Octets held by a returned result. */
  retained = 0;
}

/**
 * 02 §1 framing of the whole input: one item in the restricted vocabulary, nothing after it.
 *
 * One count of outstanding items, starting at one. Each item consumes one. A definite array adds
 * its child count, and a bignum tag adds one for its magnitude. Every outstanding item needs at
 * least one octet, so each count and length is checked against the remaining octets before it is
 * used. The count reaches zero exactly at the end of a well-framed input. Parent boundaries are
 * not needed here: the layout readers check them. Work is linear in the input size, plus the
 * strict UTF-8 check of each text, at any nesting depth.
 */
export function framed(bytes: Uint8Array, work: Work = new Work()): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let outstanding = 1;
  let bignum = false; // the next item is the magnitude of a bignum tag
  let at = 0;
  try {
    while (outstanding > 0) {
      if (at >= bytes.length) return false;
      outstanding -= 1;
      work.items += 1;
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
      // Octets left for this item's contents once each other outstanding item has one.
      const spare = bytes.length - at - outstanding;
      if (major === 2 || major === 3) {
        if (spare < 0 || argument > spare) return false;
        const end = at + Number(argument);
        if (major === 3 && !isUtf8(bytes.subarray(at, end))) return false;
        // A bignum magnitude is at least 2^64: nine or more octets with no leading zero.
        if (bignum && (end - at < 9 || bytes[at] === 0)) return false;
        bignum = false;
        at = end;
      } else if (major === 4) {
        if (spare < 0 || argument > spare) return false;
        outstanding += Number(argument);
      } else if (major === 6) {
        // Only the bignum tags 2 and 3, each on one following byte string.
        if (argument !== 2 && argument !== 3) return false;
        if (spare < 1) return false;
        bignum = true;
        outstanding += 1;
      } else if (major === 5) {
        return false;
      }
    }
    return at === bytes.length;
  } finally {
    work.framed += at;
  }
}

/** Unsigned octet order, proper prefix first. Charges the octets examined. */
export function compareBytes(a: Uint8Array, b: Uint8Array, work: Work = new Work()): number {
  const n = Math.min(a.length, b.length);
  work.comparisons += 1;
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  work.compared += i < n ? i + 1 : i;
  if (i < n) return a[i]! - b[i]!;
  return a.length - b.length;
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
