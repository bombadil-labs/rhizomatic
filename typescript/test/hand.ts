// Shared fixtures for individual responses (3.19) and implied rows (3.21).
// Assemble bodies, requests, typed responses, receipts and observations from chapters 02, 05
// and 06. Sign proofs from 02 §3 and 03 §§1–2 over node:crypto. The only witness call turns
// hand bytes into a checked Request handle.

import assert from "node:assert/strict";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeRequest, type Request } from "../src/request.ts";

// A hand encoder (02 §1, 05 §1). Hex strings in, hex strings out.

export const clean = (s: string) => s.replace(/\s+/g, "");
export const unhex = (s: string): Uint8Array => {
  const c = clean(s);
  assert.ok(/^([0-9a-f]{2})*$/.test(c), `bad hex: ${c.slice(0, 40)}`);
  return Uint8Array.from(Buffer.from(c, "hex"));
};
export const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
export const sha = (b: Uint8Array | string): string =>
  createHash("sha256").update(typeof b === "string" ? unhex(b) : b).digest("hex");

export function hd(major: number, n: number | bigint): string {
  const v = BigInt(n);
  const top = major << 5;
  const w = v < 24n ? 0 : v < 0x100n ? 1 : v < 0x10000n ? 2 : v < 0x100000000n ? 4 : 8;
  const first = (top | (w === 0 ? Number(v) : 24 + Math.log2(w))).toString(16).padStart(2, "0");
  return w === 0 ? first : first + v.toString(16).padStart(2 * w, "0");
}
export const tx = (s: string) => {
  const b = Buffer.from(s, "utf8");
  return hd(3, b.length) + b.toString("hex");
};
export const bs = (h: string) => hd(2, clean(h).length / 2) + clean(h);
export const ar = (...items: string[]) => hd(4, items.length) + items.map(clean).join("");
export function int(z: bigint | number): string {
  const n = BigInt(z);
  const a = n < 0n ? -1n - n : n;
  if (a < 1n << 64n) return hd(n < 0n ? 1 : 0, a);
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  return (n < 0n ? "c3" : "c2") + bs(m);
}
export const NULL = "f6";
export const CBOR = "application/cbor";
export const COVERAGE = "rhizomatic.coverage";
export const OBSERVATION = "rhizomatic.observation";

// Targets: one [variant, components...] array, the same in a body (02) and a typed payload (05).
export const tg = {
  bool: (b: boolean) => ar("00", b ? "f5" : "f4"),
  num: (n: bigint | number, d: bigint | number) => ar("01", int(n), int(d)),
  text: (s: string) => ar("02", tx(s)),
  bytes: (media: string, h: string) => ar("03", tx(media), bs(h)),
  time: (t: bigint | number) => ar("04", int(t)),
  entity: (h: string) => ar("05", bs(h)),
  ref: (h: string) => ar("06", bs(h)),
  key: (h: string) => ar("07", bs(h)),
  ext: (s: string, l: string, v: string) => ar("08", tx(s), tx(l), tx(v)),
  occ: (h: string, p: bigint | number) => ar("09", bs(h), int(p)),
};

export type Ptr = readonly [role: string, target: string, context: string | null];
export interface BodySpec {
  author?: string;
  authored?: bigint | null;
  lower?: bigint | null;
  upper?: bigint | null;
  pointers: readonly Ptr[];
}
export const time = (t: bigint | null | undefined) => (t === null || t === undefined ? NULL : int(t));
/** 02 §1: [domain, 2, profile, author, authored, lower, upper, pointers]. */
export const bodyHex = (s: BodySpec) =>
  ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(s.author ?? K), time(s.authored), time(s.lower), time(s.upper),
    ar(...s.pointers.map(([role, target, context]) => ar(tx(role), target, context === null ? NULL : tx(context)))));

// 05 §§1–3 types and payloads of the three row records and the index keys.
export const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
export const opt = (t: string) => ar("0b", t);
export const HEADER_T = rec(["author", "07"], ["authored", opt("04")], ["generation", "01"], ["lower", opt("04")],
  ["profile", "02"], ["ref", "06"], ["upper", opt("04")]);
export const POINTER_T = rec(["context", opt("02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"]);
export const PROOF_T = rec(["proof", "03"], ["ref", "06"], ["signer", "07"]);
export const REF_KEY_T = rec(["ref", "06"]);
export const AUTHOR_KEY_T = rec(["author", "07"]);
export const ALL_KEY_T = rec();
export const LOCATION_KEY_T = rec(["locator", "02"], ["scheme", "02"]);
export const INCOMING_T = {
  t: rec(["target", "0a"]),
  rt: rec(["role", "02"], ["target", "0a"]),
  ct: rec(["context", opt("02")], ["target", "0a"]),
  crt: rec(["context", opt("02")], ["role", "02"], ["target", "0a"]),
};
export const optP = (x: string | null) => (x === null ? "80" : ar(x));
export const ctxP = (c: string | null) => optP(c === null ? null : tx(c));
export const timeP = (t: bigint | null | undefined) => optP(t === null || t === undefined ? null : int(t));
export const refKey = (h: string) => ar(bs(h));
export const authorKey = (k: string) => ar(bs(k));
export const ALL_KEY = "80";
export const locationKey = (locator: string, scheme: string) => ar(tx(locator), tx(scheme));
/** An incoming key payload: present fields in name order context, role, target. */
export const incomingKey = (k: { context?: string | null; role?: string; target: string }) =>
  ar(...(k.context === undefined ? [] : [ctxP(k.context)]), ...(k.role === undefined ? [] : [tx(k.role)]), k.target);

/** A Header value from the body's own fields. Generation is Number(2) = [2, 1]. */
export const header = (ref: string, s: BodySpec, over: Partial<{ generation: string; profile: string; author: string }> = {}) =>
  ar(bs(over.author ?? s.author ?? K), timeP(s.authored), over.generation ?? ar("02", "01"), timeP(s.lower),
    tx(over.profile ?? "preview.1"), bs(ref), timeP(s.upper));
export const pointer = (context: string | null, position: bigint | number | string, ref: string, role: string, target: string) =>
  ar(ctxP(context), typeof position === "string" ? position : ar(int(position), "01"), bs(ref), tx(role), target);
export const proofRow = (proof: string, ref: string, signer: string, media = CBOR) => ar(ar(tx(media), bs(proof)), bs(ref), bs(signer));
export const row = (key: string, value: string) => ar(key, value);
/** One standalone typed Set of {key, value} records (05 §3). */
export const response = (keyT: string, valueT: string, rows: string[]) =>
  "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", rec(["key", keyT], ["value", valueT])) + ar(...rows);

/** A request (06 §1) with explicit cutoffs [op, time, includeUntimed]. */
export const qHex = (source: string, revision: string, boundary: string, at: bigint | null, index: string, keyT: string,
  key: string, cutoffs: readonly (readonly [number, bigint | number, boolean])[] = []) =>
  ar(tx("rhizomatic.request"), "02", tx("preview.1"), bs(source), bs(revision), bs(boundary),
    ar(...cutoffs.map(([op, t, inc]) => ar(hd(0, op), int(t), inc ? "f5" : "f4"))), at === null ? NULL : int(at), tx(index),
    ar(keyT, key));
/** source 53, revision 01, boundary 50 and history unless varied. */
export const lab = (index: string, keyT: string, key: string, at: bigint | null = null,
  cutoffs: readonly (readonly [number, bigint | number, boolean])[] = []) => qHex("53", "01", "50", at, index, keyT, key, cutoffs);

// A hand signer (02 §3, 03 §§1–2) over node:crypto Ed25519 with the RFC 8032 §7.1 test seeds.

export const SEED_K = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
export const SEED_J = "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb";
export const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
export const J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
export const privateKey = (seed: string) =>
  createPrivateKey({ key: Buffer.from(`302e020100300506032b657004220420${seed}`, "hex"), format: "der", type: "pkcs8" });
export const message = (key: string, ref: string) => unhex(ar(tx("rhizomatic.proof"), "02", tx("preview.1"), bs(key), bs(ref)));
export const proofOf = (key: string, ref: string, signature: string) =>
  ar(tx("rhizomatic.signature"), "02", tx("preview.1"), bs(key), bs(ref), bs(signature));
export function signBy(seed: string, body: Uint8Array): string {
  const key = seed === SEED_K ? K : J;
  const ref = sha(body);
  return proofOf(key, ref, hex(sign(null, message(key, ref), privateKey(seed))));
}
export const ownerOf = (body: Uint8Array) => hex(body.subarray(35, 67));
export const author = (body: Uint8Array) => unhex(signBy(ownerOf(body) === K ? SEED_K : SEED_J, body));

/** 06 §2: an assertion around one Bytes pointer of media application/cbor. */
export const wrap = (by: string, role: string, inner: string) =>
  unhex(bodyHex({ author: by, pointers: [[role, tg.bytes(CBOR, inner), null]] }));
export const receipt = (q: string, qual: string, answer: string | null) => ar(q, qual, answer === null ? NULL : bs(answer));
export const observation = (q: string, k: string, token: string, members: string[]) =>
  ar(q, bs(k), bs(token), ar(...members.map(bs)));

// Fixtures from assertion-bytes, proofs, at-references and the handoff

export const A_HEX = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a f6 f6 f6 81 83 6178 82 00 f5 f6`;
export const B_HEX = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a 20 00 0a 82 83 6178 83 01 22 05 f6
  83 62746f 82 05 4141 6163`;
export const A_SPEC: BodySpec = { pointers: [["x", tg.bool(true), null]] };
export const B_SPEC: BodySpec = { authored: -1n, lower: 0n, upper: 10n, pointers: [["x", tg.num(-3, 5), null], ["to", tg.entity("41"), "c"]] };
export const A = unhex(bodyHex(A_SPEC));
export const B = unhex(bodyHex(B_SPEC));
export const a = sha(A);
export const b = sha(B);
export const PROOF_HEAD = "86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31";
export const P = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${a}
  5840 7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4 bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
export const Q = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${b}
  5840 8e05a96ba2c1ea74353b48af4af690eefbf840e70e708c1877bedbb1199c7de0 ece15344be83dfba9ce272eafb1d8b791b572622514517be666816c6ca30be04`);
export const C = clean(`${PROOF_HEAD} 5820 ${J} 5820 ${a}
  5840 aff3b3f9c1570c06e4351f63409ca66f4c0729f17d1a5a588f92a5e0ba5a36f3 61985db3d4e2e17acc8855c5a7157fb1ea9a7008d82c61216704158ac2538409`);
export const P2 = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${a}
  5840 ef4f62f8479733ad879cfaced3c89a9c39dd4fc795ef2efa1c3eafe4d729a081 ac5de3f1fcd441aca0106c4012275d1ccaa6f2187592b146be659b52587d900f`);

export const L = "at://did:web:lab.example.com/org.example.run/Run-1";
export const C1 = "bafyreibrrinou563wmcwy3rrrcoumvz47duhzjo2hrldvlnk2umipc6e24";
export const C2 = "bafyreiayclge5hydkx2ww6erepqs64c25i63xmes5s3vr2wmlmy7e5lwkm";
export const O1_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L, C1), null], ["elapsedMs", tg.num(1000, 1), null]] };
export const O1 = unhex(bodyHex(O1_SPEC));
export const o1 = sha(O1);
export const O1_PROOF = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${o1}
  5840 817dddba4ce134fe4a17179a858024e36154ea0425495f932c32bd908a93ea30 3b2e6e04c0dcfaf9c6e16d80b63f36ecc897c85d0c18502055e85be46a6c7906`);

export const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
export const file = (name: string) => new Uint8Array(readFileSync(new URL(`handoff/${name}`, VECTORS)));
export const E_SPEC: BodySpec = { author: J, pointers: [["limitSeconds", tg.num(4, 5), null]] };
export const E = unhex(bodyHex(E_SPEC));
export const e = sha(E);
export const mapping = (basis: string): BodySpec => ({ author: J, pointers: [["measurement", tg.ref(o1), null], ["budget", tg.ref(e), null], ["basis", tg.entity(basis), null]] });
export const MA_SPEC = mapping("01");
export const MB_SPEC = mapping("02");
export const MA = unhex(bodyHex(MA_SPEC));
export const MB = unhex(bodyHex(MB_SPEC));
export const ma = sha(MA);
export const mb = sha(MB);
export const N_SPEC: BodySpec = { author: J, pointers: [["negates", tg.ref(mb), null]] };
export const N = unhex(bodyHex(N_SPEC));
export const n = sha(N);
export const M_SPEC: BodySpec = { author: J, pointers: [["negates", tg.ref(n), null]] };
export const M = unhex(bodyHex(M_SPEC));
export const m = sha(M);

export const request = (h: string): Request => {
  const r = decodeRequest(unhex(h));
  assert.ok(r.ok, "fixture request");
  return r.request;
};

/**
 * The withdrawal file transcribed by hand, as in 3.20–3.22: split the file (16 §1), recognize
 * each observation by J and receipt by K by prefix, and take the 42 author proofs from the tail
 * of the evaluation body. Observations are keyed by the hex of their q, receipts and proofs by
 * the hex of the Ref they belong to.
 */
export function withdrawalEvidence() {
  const bytes = new Uint8Array(readFileSync(new URL("handoff/withdrawal.cbor", VECTORS)));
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
  const members: Uint8Array[] = [];
  for (let i = 0, count = head(4); i < count; i += 1) {
    const len = head(2);
    members.push(bytes.subarray(at, at + len));
    at += len;
  }
  assert.equal(at, bytes.length);
  const prefix = (who: string, role: string) =>
    clean(ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(who), NULL, NULL, NULL, "81") + "83" + tx(role) + "83" + "03" + tx(CBOR));
  const observations = new Map<string, Uint8Array>();
  const receipts = new Map<string, Uint8Array>();
  for (const body of members) {
    const h = hex(body);
    if (h.startsWith(prefix(J, OBSERVATION))) {
      const inner = h.slice(prefix(J, OBSERVATION).length + 4, -2);
      observations.set(inner.slice(2, -2 * 71), body);
    } else if (h.startsWith(prefix(K, COVERAGE))) receipts.set(sha(body), body);
  }
  const evaluation = members.find((body) => sha(body) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492")!;
  const tail = evaluation.subarray(evaluation.length - (2 + 42 * 169));
  const proofs = new Map<string, Uint8Array>();
  for (let i = 0; i < 42; i += 1) {
    const p = tail.subarray(2 + i * 169 + 2, 2 + (i + 1) * 169);
    proofs.set(hex(p.subarray(69, 101)), p);
  }
  return { observations, receipts, proofs };
}
