// Raw bytes: CBOR pieces, items, digests and totals.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { COLLECTION, type Delivery } from "../../src/at.ts";
import { clean, hex, K, sha, tx, unhex } from "../hand.ts";

export const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
export const h = unhex;
export const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));
export const digest = (bytes: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(bytes).digest());

/** Base32 lowercase, no padding, by one big integer: an independent spelling from the witness. */
export function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = cat(prefix, digest(bytes));
  let n = BigInt(`0x${hex(octets)}`) << 2n;
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}

export const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
export const DID = "did:plc:research0000000000000000";
export const deliver = (record: Uint8Array, k: string, cid: string, more: Partial<Delivery> = {}): Delivery => ({
  did: DID,
  collection: COLLECTION,
  key: k,
  record,
  cid,
  ...more,
});
export const vector = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../../vectors/alg2/${path}`, import.meta.url)));
export const bstrHead = (n: number): string =>
  n < 24 ? (0x40 + n).toString(16) : n < 0x100 ? `58 ${n.toString(16).padStart(2, "0")}` : `59 ${n.toString(16).padStart(4, "0")}`;
export const PROFILE = "69 707265766965772e31";
export const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 ${PROFILE} 5820 ${K} 5820 ${A_REF} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
export const B_REF = "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36";

/** The members of a file, split by hand (16 §1). */
export function members(bytes: Uint8Array): Uint8Array[] {
  const lead = unhex("84" + tx("rhizomatic.file") + "02" + tx("preview.1"));
  assert.equal(hex(bytes.subarray(0, lead.length)), hex(lead));
  let at = lead.length;
  const head = (major: number): number => {
    assert.equal(bytes[at]! >> 5, major);
    const ai = bytes[at]! & 0x1f;
    at += 1;
    if (ai < 24) return ai;
    let x = 0;
    for (let i = 0; i < 1 << (ai - 24); i += 1) x = x * 256 + bytes[at++]!;
    return x;
  };
  const out: Uint8Array[] = [];
  for (let i = 0, count = head(4); i < count; i += 1) {
    const len = head(2);
    out.push(bytes.subarray(at, at + len));
    at += len;
  }
  assert.equal(at, bytes.length);
  return out;
}

/** The top-level items of one CBOR array, as hex, by a small test walker. */
export function arrayItems(h: string): string[] {
  const b = unhex(clean(h));
  const end = (at: number): number => {
    const x = b[at]!;
    const major = x >> 5;
    const info = x & 31;
    let n = info;
    let next = at + 1;
    if (info >= 24) {
      const w = 1 << (info - 24);
      n = 0;
      for (let i = 0; i < w; i += 1) n = n * 256 + b[next + i]!;
      next += w;
    }
    if (major === 2 || major === 3) return next + n;
    if (major === 4) {
      let y = next;
      for (let i = 0; i < n; i += 1) y = end(y);
      return y;
    }
    if (major === 6) return end(next);
    return next;
  };
  const x = b[0]!;
  assert.equal(x >> 5, 4, "an array");
  let n = x & 31;
  let at = 1;
  if (n >= 24) {
    const w = 1 << (n - 24);
    n = 0;
    for (let i = 0; i < w; i += 1) n = n * 256 + b[1 + i]!;
    at += w;
  }
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const e = end(at);
    out.push(hex(b.subarray(at, e)));
    at = e;
  }
  assert.equal(at, b.length);
  return out;
}

/** Concatenate whole items without separators: octets and SHA-256. */
export function concatenation(items: readonly string[]): readonly [number, string] {
  const h = createHash("sha256");
  let octets = 0;
  for (const x of items) {
    const b = unhex(x);
    octets += b.length;
    h.update(b);
  }
  return [octets, h.digest("hex")];
}

/** Concatenate without framing: [distinct, octets, SHA-256]. */
export const columnTotals = (items: readonly string[]): readonly [number, number, string] =>
  [new Set(items.map(clean)).size, ...concatenation(items)];
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
export const streamHex = (s: readonly number[]) => s.map((n) => {
  assert.ok(Number.isInteger(n) && n >= 0 && n < 256, "one octet per number");
  return n.toString(16).padStart(2, "0");
}).join("");
