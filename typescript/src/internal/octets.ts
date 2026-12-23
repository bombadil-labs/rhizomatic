export function requireBytes(x: unknown, what: string): Uint8Array {
  if (!(x instanceof Uint8Array)) throw new TypeError(`${what} must be a Uint8Array`);
  return x;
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
