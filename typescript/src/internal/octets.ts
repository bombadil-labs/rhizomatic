// Reads the real extent of caller byte arrays: a caller can shadow `length` or `buffer` on its own
// object or subclass, and a check of a shadowed value would bound nothing.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { Work } from "../restricted.ts";

/** The octet length of a real Uint8Array or Buffer, whatever the object says. */
export function realLength(b: Uint8Array): number {
  return Reflect.get(Uint8Array.prototype, "length", b) as number;
}

/** A plain view of the same storage. Nothing is copied. Pass a length that was already checked: the storage can grow. */
export function realView(b: Uint8Array, length: number = realLength(b)): Uint8Array {
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", b) as ArrayBufferLike;
  const offset = Reflect.get(Uint8Array.prototype, "byteOffset", b) as number;
  return new Uint8Array(buffer, offset, length);
}

/** The real length, read once, or null for another kind of value. */
export function extent(x: unknown): number | null {
  return isUint8Array(x) ? realLength(x) : null;
}

/** A private copy of the first `length` octets, whose number the caller has bounded. */
export function owned(work: Work, x: unknown, length: number): Uint8Array {
  Work.copy(work, length);
  return new Uint8Array(realView(x as Uint8Array, length));
}

/** A plain view of a caller's bytes, to bound before anything is copied (02 §4). A detached input throws. */
export function suppliedView(x: unknown, what: string): Uint8Array {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", x) as ArrayBufferLike;
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  return realView(x);
}

/** Fresh octets for a caller, or for state that a caller must not reach. */
export const copy = (b: Uint8Array): Uint8Array => new Uint8Array(b);

/** A string of one UTF-16 unit per octet, so equal strings mean equal octets. */
export const latin1 = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");
export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

/** Unsigned octet order, a proper prefix first, and the octets examined: through the first difference, or the shorter length. */
export function compareOctets(a: Uint8Array, b: Uint8Array): [order: number, examined: number] {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  if (i < n) return [a[i]! - b[i]!, i + 1];
  return [a.length - b.length, i];
}

/** Exact equality and the octets examined. Unequal lengths decide with none examined. */
export function sameOctets(a: Uint8Array, b: Uint8Array): [same: boolean, examined: number] {
  if (a.length !== b.length) return [false, 0];
  const [order, examined] = compareOctets(a, b);
  return [order === 0, examined];
}

/**
 * A stable bottom-up balanced merge sort of positions 0 … N − 1 by their byte strings. One round
 * examines at most N + B octets, B the total octets, over ceil(log2 N) rounds.
 */
export function orderOctets(keys: readonly Uint8Array[], charge: (examined: number) => void): Int32Array {
  let a = Int32Array.from({ length: keys.length }, (_, i) => i);
  let b = new Int32Array(keys.length);
  for (let width = 1; width < a.length; width *= 2) {
    for (let lo = 0; lo < a.length; lo += 2 * width) {
      const mid = Math.min(lo + width, a.length);
      const hi = Math.min(lo + 2 * width, a.length);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        const [s, examined] = compareOctets(keys[a[i]!]!, keys[a[j]!]!);
        charge(examined);
        b[k++] = s <= 0 ? a[i++]! : a[j++]!;
      }
      while (i < mid) b[k++] = a[i++]!;
      while (j < hi) b[k++] = a[j++]!;
    }
    [a, b] = [b, a];
  }
  return a;
}
