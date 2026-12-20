// Restricted CBOR byte handling shared by assertions, proofs and files: spec/alg2/02-assertion-bytes.md §1.
//
// framed() checks that the whole input is one item in the restricted vocabulary. Reader then
// reads a framed item by a fixed layout. Neither builds a general value tree.

import { isUtf8 } from "node:buffer";
import { isSharedArrayBuffer } from "node:util/types";

/** A recognized form needs a check this witness does not implement. */
export class Unimplemented extends Error {
  override name = "Unimplemented";
}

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

/** Internal to standalone readers. One local meter can charge one intake meter. */
export let memberWork: (outer: Work | null) => Work;

/**
 * One meter per operation unless the caller shares a budget across calls.
 * Use private fields for updates. Reading or writing a caller-defined property
 * here could run code between checking bytes and hashing or retaining them.
 */
export class Work {
  #fractions = 0;
  #framed = 0;
  #items = 0;
  #comparisons = 0;
  #compared = 0;
  #copied = 0;
  #hashes = 0;
  #hashed = 0;
  #bodies = 0;
  #verifications = 0;
  #retained = 0;
  /** A meter that every charge here also reaches, and whose fraction budget also binds. */
  #outer: Work | null = null;

  static isWork(value: unknown): value is Work {
    return typeof value === "object" && value !== null && #fractions in value;
  }

  /** Only an unlinked Work can own an intake budget. Readers may use linked meters internally. */
  static checkIntake(value: unknown): asserts value is Work {
    if (!Work.isWork(value) || value.#outer !== null) throw new TypeError("expected an unlinked intake Work");
  }

  /** Units spent before reduction, including pairs that prove unreduced. */
  get fractions() { return this.#fractions; }
  /** Octets and items examined by framing. */
  get framed() { return this.#framed; }
  get items() { return this.#items; }
  static itemCount(work: Work): number { return work.#items; }
  /** Member comparisons and octets examined. */
  get comparisons() { return this.#comparisons; }
  get compared() { return this.#compared; }
  /** Octets copied, hashed with SHA-256 or retained in a result. */
  get copied() { return this.#copied; }
  get hashed() { return this.#hashed; }
  /** SHA-256 calls, independent of the number of octets hashed. */
  static hashCount(work: Work): number { return work.#hashes; }
  get retained() { return this.#retained; }
  /** Assertion bodies decoded and proofs given to the Ed25519 predicate. */
  get bodies() { return this.#bodies; }
  get verifications() { return this.#verifications; }

  /** Snapshot the counters for diagnostics without invoking caller-defined getters. */
  toJSON() {
    return {
      framed: this.#framed,
      items: this.#items,
      comparisons: this.#comparisons,
      compared: this.#compared,
      copied: this.#copied,
      hashed: this.#hashed,
      bodies: this.#bodies,
      verifications: this.#verifications,
      retained: this.#retained,
      fractions: this.#fractions,
    };
  }

  /**
   * A fresh meter bound to `outer` (docs/alg2/4-21-file-members.md, "Work and storage"). It has
   * its own counters and its own fraction allowance. Every charge also reaches `outer`, and a
   * fraction check must fit what remains on both. A reader that gives each item a fresh Work uses
   * this when file intake inspects a member, so one intake Work pays for every reduction check of
   * every member. An outer meter is never reset. Only this module reads or follows the link.
   */
  static {
    memberWork = (outer) => {
      if (outer !== null) Work.checkIntake(outer);
      const work = new Work();
      work.#outer = outer;
      return work;
    };
  }

  /**
   * Each width is positive. Bound both factors before multiplying. The pair is checked against
   * this meter and every meter it is bound to before any of them is charged: on a crossing,
   * earlier charges stay, this pair spends nothing anywhere and the check stops at once.
   */
  static chargeFraction(work: Work, a: number, b: number): void {
    if (!Number.isSafeInteger(a) || a < 1 || !Number.isSafeInteger(b) || b < 1) {
      throw new TypeError("fraction widths must be positive safe integers");
    }
    for (let m: Work | null = work; m !== null; m = m.#outer) {
      const remaining = FRACTION_BUDGET - m.#fractions;
      if (a > remaining || b > remaining || a * b > remaining) {
        throw new ExecutionLimit(`a fraction check exceeds the budget of ${FRACTION_BUDGET} units`);
      }
    }
    for (let m: Work | null = work; m !== null; m = m.#outer) m.#fractions += a * b;
  }

  static frame(work: Work, octets: number, items: number): void {
    for (let m: Work | null = work; m !== null; m = m.#outer) {
      m.#framed += octets;
      m.#items += items;
    }
  }

  static compare(work: Work, octets: number): void {
    for (let m: Work | null = work; m !== null; m = m.#outer) {
      m.#comparisons++;
      m.#compared += octets;
    }
  }

  static copy(work: Work, octets: number): void { for (let m: Work | null = work; m !== null; m = m.#outer) m.#copied += octets; }
  static hash(work: Work, octets: number): void {
    for (let m: Work | null = work; m !== null; m = m.#outer) {
      m.#hashes++;
      m.#hashed += octets;
    }
  }
  static retain(work: Work, octets: number): void { for (let m: Work | null = work; m !== null; m = m.#outer) m.#retained += octets; }
  static decodeBody(work: Work): void { for (let m: Work | null = work; m !== null; m = m.#outer) m.#bodies++; }
  static verify(work: Work): void { for (let m: Work | null = work; m !== null; m = m.#outer) m.#verifications++; }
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
  return itemEnd(bytes, 0, work) === bytes.length;
}

/**
 * The same iterative scan from offset start: the offset just after the first complete restricted
 * item there, or null when no such item begins there. Octets after that item are not examined, so
 * one item can be isolated inside a framed sequence (docs/alg2/3-17-evidence.md). Charges the
 * octets and items it examined.
 */
export function itemEnd(bytes: Uint8Array, start: number, work: Work = new Work()): number | null {
  if (!Number.isSafeInteger(start) || start < 0 || start >= bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let items = 0;
  let outstanding = 1;
  let bignum = false; // the next item is the magnitude of a bignum tag
  let at = start;
  try {
    while (outstanding > 0) {
      if (at >= bytes.length) return null;
      outstanding -= 1;
      items++;
      const major = bytes[at]! >> 5;
      const info = bytes[at]! & 0x1f;
      at += 1;
      if (bignum && major !== 2) return null;
      if (major === 7) {
        if (info < 20 || info > 22) return null; // only false, true and null
        continue;
      }
      // A definite argument in its shortest form. 28–31 are reserved or indefinite.
      let argument: number | bigint = info;
      if (info > 27) return null;
      if (info >= 24) {
        const width = 1 << (info - 24);
        if (bytes.length - at < width) return null;
        if (width === 1) argument = view.getUint8(at);
        else if (width === 2) argument = view.getUint16(at);
        else if (width === 4) argument = view.getUint32(at);
        else argument = view.getBigUint64(at);
        at += width;
        const floor = width === 1 ? 24 : width === 2 ? 0x100 : width === 4 ? 0x10000 : 0x100000000n;
        if (argument < floor) return null;
      }
      // Octets left for this item's contents once each other outstanding item has one.
      const spare = bytes.length - at - outstanding;
      if (major === 2 || major === 3) {
        if (spare < 0 || argument > spare) return null;
        const end = at + Number(argument);
        if (major === 3 && !isUtf8(bytes.subarray(at, end))) return null;
        // A bignum magnitude is at least 2^64: nine or more octets with no leading zero.
        if (bignum && (end - at < 9 || bytes[at] === 0)) return null;
        bignum = false;
        at = end;
      } else if (major === 4) {
        if (spare < 0 || argument > spare) return null;
        outstanding += Number(argument);
      } else if (major === 6) {
        // Only the bignum tags 2 and 3, each on one following byte string.
        if (argument !== 2 && argument !== 3) return null;
        if (spare < 1) return null;
        bignum = true;
        outstanding += 1;
      } else if (major === 5) {
        return null;
      }
    }
    return at;
  } finally {
    Work.frame(work, at - start, items);
  }
}

/** Unsigned octet order, proper prefix first. Charges the octets examined. */
export function compareBytes(a: Uint8Array, b: Uint8Array, work: Work = new Work()): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  Work.compare(work, i < n ? i + 1 : i);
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
