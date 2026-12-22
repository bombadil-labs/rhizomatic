import { isSharedArrayBuffer, isUint8Array } from "node:util/types";

export function realLength(b: Uint8Array): number {
  return Reflect.get(Uint8Array.prototype, "length", b) as number;
}

export function realView(b: Uint8Array, length: number = realLength(b)): Uint8Array {
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", b) as ArrayBufferLike;
  const offset = Reflect.get(Uint8Array.prototype, "byteOffset", b) as number;
  return new Uint8Array(buffer, offset, length);
}

export function extent(x: unknown): number | null {
  return isUint8Array(x) ? realLength(x) : null;
}

export function owned(x: unknown, length: number): Uint8Array {
  return new Uint8Array(realView(x as Uint8Array, length));
}

export function suppliedView(x: unknown, what: string): Uint8Array {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", x) as ArrayBufferLike;
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  return realView(x);
}

export const copy = (b: Uint8Array): Uint8Array => new Uint8Array(b);

/** A string of one UTF-16 unit per octet, so equal strings mean equal octets. */
export const latin1 = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");
export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

/** Unsigned octet order, a proper prefix first. */
export function compareOctets(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  if (i < n) return a[i]! - b[i]!;
  return a.length - b.length;
}

export function sameOctets(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && compareOctets(a, b) === 0;
}

export function orderOctets(keys: readonly Uint8Array[]): Int32Array {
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
        const s = compareOctets(keys[a[i]!]!, keys[a[j]!]!);
        b[k++] = s <= 0 ? a[i++]! : a[j++]!;
      }
      while (i < mid) b[k++] = a[i++]!;
      while (j < hi) b[k++] = a[j++]!;
    }
    [a, b] = [b, a];
  }
  return a;
}
