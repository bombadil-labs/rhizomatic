// Raw CBOR pieces of the AT and proof tests.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { COLLECTION, type Delivery } from "../../src/at.ts";
import { bs, hd, hex, K, tx, unhex } from "../hand.ts";

export const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
export const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
export const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));
export const digest = (bytes: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(bytes).digest());
export const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

/** Base32 lowercase, no padding, by one big integer: an independent spelling from the witness. */
export function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = cat(prefix, digest(bytes));
  let n = BigInt(`0x${hx(octets)}`) << 2n;
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}

export function int(z: bigint): string {
  const a = z < 0n ? -1n - z : z;
  if (a < 1n << 64n) return hd(z < 0n ? 1 : 0, a);
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  return (z < 0n ? "c3" : "c2") + bs(m);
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
export const A_KEY = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
export const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 ${PROFILE} 5820 ${K} 5820 ${A_KEY} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
export const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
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
