// Sizes and writes the items of the encoding profile in the shortest form: spec/alg2/02-assertion-bytes.md §1.

import { width } from "../assertion.ts";
import { Writer } from "../restricted.ts";

export const TWO_64 = 1n << 64n;
const utf8 = new TextEncoder();

/** Octets of a head with this argument. */
export function headSize(argument: number | bigint): number {
  return argument < 24 ? 1 : argument < 0x100 ? 2 : argument < 0x10000 ? 3 : argument < 0x100000000 ? 5 : 9;
}

/** The argument of an integer item: z itself, or −1−z for a negative z. */
export function argumentOf(z: bigint): bigint {
  return z < 0n ? -1n - z : z;
}

/** Octets of an integer item. Pass the width of its argument when it is already measured. */
export function integerSize(z: bigint, w: number = width(argumentOf(z))): number {
  const a = argumentOf(z);
  return a < TWO_64 ? headSize(a) : 1 + headSize(w) + w;
}

/** Octets of a text or byte string item of n octets. */
export function stringSize(n: number): number {
  return headSize(n) + n;
}

/** Octets of a text item. */
export function textSize(s: string): number {
  return stringSize(Buffer.byteLength(s, "utf8"));
}

/** The start of a generation 2 item under preview.1: its array head of `items`, domain, binding and form. */
export function envelope(items: number, domain: string, ...form: string[]): Uint8Array {
  const w = new Writer().head(4, items).text(domain).head(0, 2).text("preview.1");
  for (const text of form) w.text(text);
  return w.finish();
}

/** Writes into storage that the caller sized exactly. restricted.ts has the writer that grows. */
export class ItemWriter {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  raw(b: Uint8Array): void {
    this.bytes.set(b, this.at);
    this.at += b.length;
  }
  /** Major 7 with argument 20, 21 or 22 is false, true or null. */
  head(major: number, argument: number | bigint): void {
    const top = major << 5;
    if (argument < 24) {
      this.bytes[this.at++] = top | Number(argument);
      return;
    }
    const w = headSize(argument) - 1;
    this.bytes[this.at++] = top | (24 + Math.log2(w));
    let a = BigInt(argument);
    for (let i = w - 1; i >= 0; i -= 1, a >>= 8n) this.bytes[this.at + i] = Number(a & 0xffn);
    this.at += w;
  }
  /** Text whose UTF-8 length n was already measured. */
  text(s: string, n: number): void {
    this.head(3, n);
    const { written } = utf8.encodeInto(s, this.bytes.subarray(this.at, this.at + n));
    if (written !== n) throw new Error("text encoding disagrees with its measured size");
    this.at += n;
  }
  bstr(b: Uint8Array): void {
    this.head(2, b.length);
    this.raw(b);
  }
  integer(z: bigint): void {
    const a = argumentOf(z);
    if (a < TWO_64) return this.head(z < 0n ? 1 : 0, a);
    this.head(6, z < 0n ? 3 : 2);
    let hex = a.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    this.head(2, hex.length / 2);
    this.at += Buffer.from(this.bytes.buffer, this.bytes.byteOffset + this.at, hex.length / 2).write(hex, "hex");
  }
}
