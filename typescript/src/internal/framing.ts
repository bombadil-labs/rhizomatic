// Restricted CBOR framing scanner returning end offset and framed item count: spec/alg2/02-assertion-bytes.md §1.

import { isUtf8 } from "node:buffer";

/** Offset just after the first complete restricted item at start and its framed item count, or null if invalid. */
export function scanItem(bytes: Uint8Array, start: number): { readonly end: number; readonly items: number } | null {
  if (!Number.isSafeInteger(start) || start < 0 || start >= bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let items = 0;
  let outstanding = 1;
  let bignum = false; // the next item is the magnitude of a bignum tag
  let at = start;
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
  return { end: at, items };
}

/** Framed item count when the entire input is one complete restricted item, or null if invalid. */
export function framedItems(bytes: Uint8Array): number | null {
  const scanned = scanItem(bytes, 0);
  return scanned !== null && scanned.end === bytes.length ? scanned.items : null;
}
