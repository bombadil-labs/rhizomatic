// Slice 3.19 (docs/alg2/3-19-response.md): the individual check of one supplied strict response
// (spec/alg2/04-coverage.md §§1–4, 01 §§1–4, 02, 03 §§3–4, 05, 06 §§1, 3–4).
//
// Every body, request, typed response, receipt and observation below is assembled by a hand
// encoder written from 02 §1, 05 §§1–3 and 06 §§1–2, and every proof by a hand signer written
// from 02 §3 and 03 §§1–2 over node:crypto. Neither shares code with the witness. Each published
// length, Ref and digest is checked against the hand bytes before the witness sees them. Coverage
// comes from the landed 3.18 decision over real signed evidence. Each expected decision was
// derived by hand from 04 §§2–4 before running the witness; the reasoning is beside each case.

import assert from "node:assert/strict";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { decodeAssertion } from "../src/assertion.ts";
import { Coverage, decideCoverage, type RosterEntry } from "../src/coverage.ts";
import { runResponse as check } from "../src/internal/decisions.ts";
import { decodeRequest, type Request, responseType } from "../src/request.ts";
import {
  checkResponse,
  IndividualResponse,
  inspectResponse,
  isIndividualResponse,
  MAX_RESPONSE_CANDIDATE_OCTETS,
  MAX_RESPONSE_CANDIDATES,
  ResponseWork,
  rowEvidence,
} from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET, Work } from "../src/restricted.ts";
import { checkOperation, inspectValue, MAX_NODES, runOperation, ValueWork } from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// A hand encoder (02 §1, 05 §1). Hex strings in, hex strings out.

const clean = (s: string) => s.replace(/\s+/g, "");
const unhex = (s: string): Uint8Array => {
  const c = clean(s);
  assert.ok(/^([0-9a-f]{2})*$/.test(c), `bad hex: ${c.slice(0, 40)}`);
  return Uint8Array.from(Buffer.from(c, "hex"));
};
const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const sha = (b: Uint8Array | string): string =>
  createHash("sha256").update(typeof b === "string" ? unhex(b) : b).digest("hex");

function hd(major: number, n: number | bigint): string {
  const v = BigInt(n);
  const top = major << 5;
  const w = v < 24n ? 0 : v < 0x100n ? 1 : v < 0x10000n ? 2 : v < 0x100000000n ? 4 : 8;
  const first = (top | (w === 0 ? Number(v) : 24 + Math.log2(w))).toString(16).padStart(2, "0");
  return w === 0 ? first : first + v.toString(16).padStart(2 * w, "0");
}
const tx = (s: string) => {
  const b = Buffer.from(s, "utf8");
  return hd(3, b.length) + b.toString("hex");
};
const bs = (h: string) => hd(2, clean(h).length / 2) + clean(h);
const ar = (...items: string[]) => hd(4, items.length) + items.map(clean).join("");
function int(z: bigint | number): string {
  const n = BigInt(z);
  const a = n < 0n ? -1n - n : n;
  if (a < 1n << 64n) return hd(n < 0n ? 1 : 0, a);
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  return (n < 0n ? "c3" : "c2") + bs(m);
}
const NULL = "f6";
const CBOR = "application/cbor";
const COVERAGE = "rhizomatic.coverage";
const OBSERVATION = "rhizomatic.observation";

// Targets: one [variant, components...] array, the same in a body (02) and a typed payload (05).
const tg = {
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

type Ptr = readonly [role: string, target: string, context: string | null];
interface BodySpec {
  author?: string;
  authored?: bigint | null;
  lower?: bigint | null;
  upper?: bigint | null;
  pointers: readonly Ptr[];
}
const time = (t: bigint | null | undefined) => (t === null || t === undefined ? NULL : int(t));
/** 02 §1: [domain, 2, profile, author, authored, lower, upper, pointers]. */
const bodyHex = (s: BodySpec) =>
  ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(s.author ?? K), time(s.authored), time(s.lower), time(s.upper),
    ar(...s.pointers.map(([role, target, context]) => ar(tx(role), target, context === null ? NULL : tx(context)))));

// 05 §§1–3 types and payloads of the three row records and the index keys.
const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
const opt = (t: string) => ar("0b", t);
const HEADER_T = rec(["author", "07"], ["authored", opt("04")], ["generation", "01"], ["lower", opt("04")],
  ["profile", "02"], ["ref", "06"], ["upper", opt("04")]);
const POINTER_T = rec(["context", opt("02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"]);
const PROOF_T = rec(["proof", "03"], ["ref", "06"], ["signer", "07"]);
const REF_KEY_T = rec(["ref", "06"]);
const AUTHOR_KEY_T = rec(["author", "07"]);
const ALL_KEY_T = rec();
const LOCATION_KEY_T = rec(["locator", "02"], ["scheme", "02"]);
const INCOMING_T = {
  t: rec(["target", "0a"]),
  rt: rec(["role", "02"], ["target", "0a"]),
  ct: rec(["context", opt("02")], ["target", "0a"]),
  crt: rec(["context", opt("02")], ["role", "02"], ["target", "0a"]),
};
const optP = (x: string | null) => (x === null ? "80" : ar(x));
const ctxP = (c: string | null) => optP(c === null ? null : tx(c));
const timeP = (t: bigint | null | undefined) => optP(t === null || t === undefined ? null : int(t));
const refKey = (h: string) => ar(bs(h));
const authorKey = (k: string) => ar(bs(k));
const ALL_KEY = "80";
const locationKey = (locator: string, scheme: string) => ar(tx(locator), tx(scheme));
/** An incoming key payload: present fields in name order context, role, target. */
const incomingKey = (k: { context?: string | null; role?: string; target: string }) =>
  ar(...(k.context === undefined ? [] : [ctxP(k.context)]), ...(k.role === undefined ? [] : [tx(k.role)]), k.target);

/** A Header value from the body's own fields. Generation is Number(2) = [2, 1]. */
const header = (ref: string, s: BodySpec, over: Partial<{ generation: string; profile: string; author: string }> = {}) =>
  ar(bs(over.author ?? s.author ?? K), timeP(s.authored), over.generation ?? ar("02", "01"), timeP(s.lower),
    tx(over.profile ?? "preview.1"), bs(ref), timeP(s.upper));
const pointer = (context: string | null, position: bigint | number | string, ref: string, role: string, target: string) =>
  ar(ctxP(context), typeof position === "string" ? position : ar(int(position), "01"), bs(ref), tx(role), target);
const proofRow = (proof: string, ref: string, signer: string, media = CBOR) => ar(ar(tx(media), bs(proof)), bs(ref), bs(signer));
const row = (key: string, value: string) => ar(key, value);
/** One standalone typed Set of {key, value} records (05 §3). */
const response = (keyT: string, valueT: string, rows: string[]) =>
  "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", rec(["key", keyT], ["value", valueT])) + ar(...rows);

/** A request (06 §1) with explicit cutoffs [op, time, includeUntimed]. */
const qHex = (source: string, revision: string, boundary: string, at: bigint | null, index: string, keyT: string,
  key: string, cutoffs: readonly (readonly [number, bigint | number, boolean])[] = []) =>
  ar(tx("rhizomatic.request"), "02", tx("preview.1"), bs(source), bs(revision), bs(boundary),
    ar(...cutoffs.map(([op, t, inc]) => ar(hd(0, op), int(t), inc ? "f5" : "f4"))), at === null ? NULL : int(at), tx(index),
    ar(keyT, key));
/** source 53, revision 01, boundary 50 and history unless varied. */
const lab = (index: string, keyT: string, key: string, at: bigint | null = null,
  cutoffs: readonly (readonly [number, bigint | number, boolean])[] = []) => qHex("53", "01", "50", at, index, keyT, key, cutoffs);

// ---------------------------------------------------------------------------------------------
// A hand signer (02 §3, 03 §§1–2) over node:crypto Ed25519 with the RFC 8032 §7.1 test seeds.

const SEED_K = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const SEED_J = "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb";
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
const privateKey = (seed: string) =>
  createPrivateKey({ key: Buffer.from(`302e020100300506032b657004220420${seed}`, "hex"), format: "der", type: "pkcs8" });
const message = (key: string, ref: string) => unhex(ar(tx("rhizomatic.proof"), "02", tx("preview.1"), bs(key), bs(ref)));
const proofOf = (key: string, ref: string, signature: string) =>
  ar(tx("rhizomatic.signature"), "02", tx("preview.1"), bs(key), bs(ref), bs(signature));
function signBy(seed: string, body: Uint8Array): string {
  const key = seed === SEED_K ? K : J;
  const ref = sha(body);
  return proofOf(key, ref, hex(sign(null, message(key, ref), privateKey(seed))));
}
const ownerOf = (body: Uint8Array) => hex(body.subarray(35, 67));
const author = (body: Uint8Array) => unhex(signBy(ownerOf(body) === K ? SEED_K : SEED_J, body));

/** 06 §2: an assertion around one Bytes pointer of media application/cbor. */
const wrap = (by: string, role: string, inner: string) =>
  unhex(bodyHex({ author: by, pointers: [[role, tg.bytes(CBOR, inner), null]] }));
const receipt = (q: string, qual: string, answer: string | null) => ar(q, qual, answer === null ? NULL : bs(answer));
const observation = (q: string, k: string, token: string, members: string[]) =>
  ar(q, bs(k), bs(token), ar(...members.map(bs)));

// ---------------------------------------------------------------------------------------------
// Coverage from the landed 3.18 decision

const request = (h: string): Request => {
  const r = decodeRequest(unhex(h));
  assert.ok(r.ok, "fixture request");
  return r.request;
};
const entry = (issuer: string, observer: string, observation: Uint8Array): RosterEntry =>
  ({ issuer: unhex(issuer), pin: { observer: unhex(observer), observation: unhex(sha(observation)) } });

/** Decide coverage over exactly these bodies, each with its own author proof. */
function decided(q: string, roster: RosterEntry[], bodies: Uint8Array[]): Coverage {
  const held = new Map(bodies.map((b) => [sha(b), b] as const));
  const r = decideCoverage(request(q), roster, (ref) => {
    const b = held.get(hex(ref));
    return b === undefined ? null : { bodies: [b], proofs: [author(b)] };
  });
  assert.ok(r.ok, "fixture coverage");
  return r.coverage;
}
let tokens = 0;
/** K's receipt committing to answer (null: unavailable), observed by J under a fresh token and pin. */
function cover(q: string, answer: string | null, qual = "01"): Coverage {
  const z = wrap(K, COVERAGE, receipt(q, qual, answer));
  const p = wrap(J, OBSERVATION, observation(q, K, (++tokens).toString(16).padStart(4, "0"), [sha(z)]));
  return decided(q, [entry(K, J, p)], [z, p]);
}
/** Fresh complete coverage for exactly these response octets. */
const covering = (q: string, resp: string) => cover(q, sha(resp));

type Outcome = "ok" | "incomplete" | "identity-conflict";
function outcome(q: string, cov: Coverage, resp: string | null, candidates: (Uint8Array | string)[], meter?: ResponseWork): Outcome {
  const r = checkResponse(request(q), cov, resp === null ? null : unhex(resp),
    candidates.map((c) => (typeof c === "string" ? unhex(c) : c)), meter);
  return r.ok ? "ok" : r.reason;
}
function passed(q: string, cov: Coverage, resp: string, candidates: (Uint8Array | string)[], meter?: ResponseWork): IndividualResponse {
  const r = checkResponse(request(q), cov, unhex(resp), candidates.map((c) => (typeof c === "string" ? unhex(c) : c)), meter);
  assert.ok(r.ok, `expected an individually valid response, got ${r.ok ? "" : r.reason}`);
  return r.response;
}
/** Fresh coverage for these exact bytes, then the check. */
const fresh = (q: string, resp: string, candidates: (Uint8Array | string)[], meter?: ResponseWork) =>
  outcome(q, covering(q, resp), resp, candidates, meter);

/** The test seam for symbolic collisions (docs/alg2/3-19-response.md, evidence 4), as in 3.18. Each
 * accepted candidate and each pinned coverage body is compared at label(its Ref). Support is still
 * filed at the real recomputed Ref. It returns only the name of the outcome, never a result. */
function symbolic(q: string, cov: Coverage, resp: string | null, candidates: Uint8Array[], label: (ref: string) => string): Outcome {
  const out = check(request(q), cov, resp === null ? null : unhex(resp), candidates, new ResponseWork(), (ref) => unhex(label(hex(ref))));
  return out.kind === "checked" ? "ok" : out.kind;
}

// ---------------------------------------------------------------------------------------------
// Fixtures from assertion-bytes, proofs, at-references and the handoff

const A_HEX = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a f6 f6 f6 81 83 6178 82 00 f5 f6`;
const B_HEX = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a 20 00 0a 82 83 6178 83 01 22 05 f6
  83 62746f 82 05 4141 6163`;
const A_SPEC: BodySpec = { pointers: [["x", tg.bool(true), null]] };
const B_SPEC: BodySpec = { authored: -1n, lower: 0n, upper: 10n, pointers: [["x", tg.num(-3, 5), null], ["to", tg.entity("41"), "c"]] };
const A = unhex(bodyHex(A_SPEC));
const B = unhex(bodyHex(B_SPEC));
const a = sha(A);
const b = sha(B);
const PROOF_HEAD = "86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31";
const P = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${a}
  5840 7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4 bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
const Q = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${b}
  5840 8e05a96ba2c1ea74353b48af4af690eefbf840e70e708c1877bedbb1199c7de0 ece15344be83dfba9ce272eafb1d8b791b572622514517be666816c6ca30be04`);
const C = clean(`${PROOF_HEAD} 5820 ${J} 5820 ${a}
  5840 aff3b3f9c1570c06e4351f63409ca66f4c0729f17d1a5a588f92a5e0ba5a36f3 61985db3d4e2e17acc8855c5a7157fb1ea9a7008d82c61216704158ac2538409`);
const P2 = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${a}
  5840 ef4f62f8479733ad879cfaced3c89a9c39dd4fc795ef2efa1c3eafe4d729a081 ac5de3f1fcd441aca0106c4012275d1ccaa6f2187592b146be659b52587d900f`);

const L = "at://did:web:lab.example.com/org.example.run/Run-1";
const C1 = "bafyreibrrinou563wmcwy3rrrcoumvz47duhzjo2hrldvlnk2umipc6e24";
const C2 = "bafyreiayclge5hydkx2ww6erepqs64c25i63xmes5s3vr2wmlmy7e5lwkm";
const O1_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L, C1), null], ["elapsedMs", tg.num(1000, 1), null]] };
const O1 = unhex(bodyHex(O1_SPEC));
const o1 = sha(O1);
const O1_PROOF = clean(`${PROOF_HEAD} 5820 ${K} 5820 ${o1}
  5840 817dddba4ce134fe4a17179a858024e36154ea0425495f932c32bd908a93ea30 3b2e6e04c0dcfaf9c6e16d80b63f36ecc897c85d0c18502055e85be46a6c7906`);

const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
const file = (name: string) => new Uint8Array(readFileSync(new URL(`handoff/${name}`, VECTORS)));
const E_SPEC: BodySpec = { author: J, pointers: [["limitSeconds", tg.num(4, 5), null]] };
const E = unhex(bodyHex(E_SPEC));
const e = sha(E);
const mapping = (basis: string): BodySpec => ({ author: J, pointers: [["measurement", tg.ref(o1), null], ["budget", tg.ref(e), null], ["basis", tg.entity(basis), null]] });
const MA_SPEC = mapping("01");
const MB_SPEC = mapping("02");
const MA = unhex(bodyHex(MA_SPEC));
const MB = unhex(bodyHex(MB_SPEC));
const ma = sha(MA);
const mb = sha(MB);
const N_SPEC: BodySpec = { author: J, pointers: [["negates", tg.ref(mb), null]] };
const N = unhex(bodyHex(N_SPEC));
const n = sha(N);
const M_SPEC: BodySpec = { author: J, pointers: [["negates", tg.ref(n), null]] };
const M = unhex(bodyHex(M_SPEC));
const m = sha(M);

describe("hand bytes agree with the published fixtures", () => {
  test("A, B, O1, E, a, b, n and m: octets and Refs as published", () => {
    assert.equal(hex(A), clean(A_HEX));
    assert.equal(hex(B), clean(B_HEX));
    assert.deepEqual([A.length, a], [78, "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655"]);
    assert.deepEqual([B.length, b], [89, "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36"]);
    assert.deepEqual([O1.length, o1], [218, "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827"]);
    assert.equal(sha(O1_PROOF), "b8e2e50434277e7076c9e40a2446d4e0d79278597995c9ec7f7166bd8bd30b64");
    assert.equal(e, "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49");
    assert.equal(ma, "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86");
    assert.equal(mb, "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576");
    assert.equal(n, "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a");
    assert.equal(m, "0dcd1b9c3d5d9b908f57f7f9d2cb52a8da91c67804bf5304b317a3f6d14d4631");
    // The handoff files hold the same octets.
    for (const [name, body] of [["budget.cbor", E], ["a.cbor", MA], ["b.cbor", MB], ["n.cbor", N], ["m.cbor", M]] as const) {
      assert.equal(hex(file(name)), hex(body), name);
    }
    for (const [name, body] of [["a-proof.cbor", MA], ["b-proof.cbor", MB], ["n-proof.cbor", N], ["m-proof.cbor", M]] as const) {
      assert.equal(hex(file(name)), hex(author(body)), name);
    }
  });

  test("P, Q, C and P2: 167 octets each; P and Q are the deterministic author proofs", () => {
    for (const p of [P, Q, C, P2, O1_PROOF]) assert.equal(unhex(p).length, 167);
    assert.equal(P, hex(author(A)));
    assert.equal(Q, hex(author(B)));
    assert.equal(C, signBy(SEED_J, A));
    assert.equal(O1_PROOF, hex(author(O1)));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 1: coverage §6, the 21 responses at Withdraw

describe("coverage §6: what backs each response at Withdraw", () => {
  const withdrawal = readFileSync(new URL("handoff/withdrawal.cbor", VECTORS));
  // Transcription by hand, as in 3.18: split the file (16 §1) and recognize each body by prefix.
  function members(bytes: Uint8Array): Uint8Array[] {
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
  const prefix = (who: string, role: string) =>
    clean(ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(who), NULL, NULL, NULL, "81") + "83" + tx(role) + "83" + "03" + tx(CBOR));
  const all = members(withdrawal);
  const observations = new Map<string, Uint8Array>(); // by q hex
  const receipts = new Map<string, Uint8Array>(); // by Ref
  for (const x of all) {
    const h = hex(x);
    if (h.startsWith(prefix(J, OBSERVATION))) {
      const inner = h.slice(prefix(J, OBSERVATION).length + 4, -2);
      observations.set(inner.slice(2, -2 * 71), x);
    } else if (h.startsWith(prefix(K, COVERAGE))) receipts.set(sha(x), x);
  }
  // The evidence bodies of the export are in the file too.
  const bodies = new Set(all.map((x) => sha(x)));
  for (const r of [o1, e, ma, mb, n]) assert.ok(bodies.has(r), r);

  // The 21 questions in receipts §4 table order, built by hand: source ASCII, revision 02 for M.
  const src = { R: "52", E: "45", M: "4d", A: "41" } as const;
  type Comp = keyof typeof src;
  const q = (c: Comp, index: string, keyT: string, key: string) => qHex(src[c], c === "M" ? "02" : "01", "01", null, index, keyT, key);
  const inMeasure = (t: string) => incomingKey({ context: null, role: "measurement", target: tg.ref(t) });
  const inBudget = (t: string) => incomingKey({ context: null, role: "budget", target: tg.ref(t) });
  const negates = (t: string) => incomingKey({ role: "negates", target: tg.ref(t) });
  const headerRow = (r: string, s: BodySpec) => row(refKey(r), header(r, s));
  const ptr = (k: string, ctx: string | null, pos: number, r: string, role: string, target: string) => row(k, pointer(ctx, pos, r, role, target));
  const proof = (r: string, p: string, signer: string) => row(refKey(r), proofRow(p, r, signer));
  const H_EMPTY = response(REF_KEY_T, HEADER_T, []);
  const NEG_EMPTY = response(INCOMING_T.rt, POINTER_T, []);
  const PROOF_EMPTY = response(REF_KEY_T, PROOF_T, []);
  const [pa, pb, pn] = [author(MA), author(MB), author(N)].map(hex) as [string, string, string];

  interface Question {
    readonly q: string;
    readonly resp: string;
    readonly octets: number;
    readonly witnesses: Uint8Array[];
  }
  const QS: Question[] = [
    { q: q("R", "body", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, HEADER_T, [headerRow(o1, O1_SPEC)]), octets: 251, witnesses: [O1] },
    { q: q("R", "proof", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, PROOF_T, [proof(o1, O1_PROOF, K)]), octets: 374, witnesses: [O1] },
    {
      q: q("R", "pointers", REF_KEY_T, refKey(o1)),
      resp: response(REF_KEY_T, POINTER_T, [
        ptr(refKey(o1), null, 0, o1, "observed", tg.ext("at", L, C1)),
        ptr(refKey(o1), null, 1, o1, "elapsedMs", tg.num(1000, 1)),
      ]),
      octets: 397,
      witnesses: [O1],
    },
    { q: q("E", "pointers", REF_KEY_T, refKey(e)), resp: response(REF_KEY_T, POINTER_T, [ptr(refKey(e), null, 0, e, "limitSeconds", tg.num(4, 5))]), octets: 196, witnesses: [E] },
    // b precedes a by Ref (b6… < d3…), whatever the delivery order.
    {
      q: q("M", "incoming", INCOMING_T.crt, inMeasure(o1)),
      resp: response(INCOMING_T.crt, POINTER_T, [
        ptr(inMeasure(o1), null, 0, mb, "measurement", tg.ref(o1)),
        ptr(inMeasure(o1), null, 0, ma, "measurement", tg.ref(o1)),
      ]),
      octets: 402,
      witnesses: [MA, MB],
    },
    {
      q: q("M", "incoming", INCOMING_T.crt, inBudget(e)),
      resp: response(INCOMING_T.crt, POINTER_T, [
        ptr(inBudget(e), null, 1, mb, "budget", tg.ref(e)),
        ptr(inBudget(e), null, 1, ma, "budget", tg.ref(e)),
      ]),
      octets: 382,
      witnesses: [MA, MB],
    },
    { q: q("M", "body", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, HEADER_T, [headerRow(ma, MA_SPEC)]), octets: 251, witnesses: [MA] },
    { q: q("M", "proof", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, PROOF_T, [proof(ma, pa, J)]), octets: 374, witnesses: [MA] },
    { q: q("M", "body", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, HEADER_T, [headerRow(mb, MB_SPEC)]), octets: 251, witnesses: [MB] },
    { q: q("M", "proof", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, PROOF_T, [proof(mb, pb, J)]), octets: 374, witnesses: [MB] },
    { q: q("M", "body", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, HEADER_T, [headerRow(n, N_SPEC)]), octets: 251, witnesses: [N] },
    { q: q("M", "proof", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, PROOF_T, [proof(n, pn, J)]), octets: 374, witnesses: [N] },
    { q: q("M", "incoming", INCOMING_T.rt, negates(ma)), resp: NEG_EMPTY, octets: 114, witnesses: [] },
    {
      q: q("M", "incoming", INCOMING_T.rt, negates(mb)),
      resp: response(INCOMING_T.rt, POINTER_T, [ptr(negates(mb), null, 0, n, "negates", tg.ref(mb))]),
      octets: 243,
      witnesses: [N],
    },
    { q: q("M", "incoming", INCOMING_T.rt, negates(n)), resp: NEG_EMPTY, octets: 114, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, negates(ma)), resp: NEG_EMPTY, octets: 114, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, negates(mb)), resp: NEG_EMPTY, octets: 114, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, negates(n)), resp: NEG_EMPTY, octets: 114, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(mb)), resp: H_EMPTY, octets: 130, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(n)), resp: H_EMPTY, octets: 130, witnesses: [] },
    { q: q("A", "proof", REF_KEY_T, refKey(n)), resp: PROOF_EMPTY, octets: 82, witnesses: [] },
  ];
  // receipts §4, first table: the SHA-256 of each q, in order.
  const Q_DIGESTS = [
    "eda0adf7b8bf5b7e7e425cc8dac18a7f6c7b2328fafe9345650f6b3b13d570c6", "08c373d1b767878fda3c944b2f4fe57d338d17f55ec683ba9a6ecc91a00dea21",
    "b2e03e122a59c15ffdae6a6a83ebd3af0749e9148dd5adeae1050344619da17d", "66b84b048f886cea7aaddfc318c90ddf9d0d0fdc58aadc54ff72a5297b789679",
    "5bd8351c7e47bdfcc303f74b70ceab39d53e3ede4f58322316a1f9f0bbe70ff8", "b5f7656590094f85aa49df2995769d627fcf046720fe687ca6ca359c4b076c39",
    "e6fddfae351146bab3be378fb3c1cd63801ba821aa09db0b885e0e12640cc55b", "e5cff2b8d0f7b15db035ff4cddb18625da7658aec2746dd4722e0c21887fd6f0",
    "5b978ccfd84f051d187f7cdb57509ada8f1a37152d8c4bedb8e33ba15684fcbf", "5a338cf72faf9a4c615ab66554fef437bb78362c998bd2efeaa3a93b0dfb1a78",
    "2ec909e5389645f7730708b287a6aa2f562eb45edf9cf891a9cb79c87772f4a0", "c0fc5b2243d318124f16379cc14e53184a0097609775238b96ba7d6a82f195f6",
    "4d343e34df76144764a50378c006e486d3dbc2a0b96d037d80294fa8526caeaa", "05224f762ed32b64fa52d89a76b261f35ae3fbebcf5cd99a65a77143a8bf9658",
    "ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023", "73254cbd30da58078be6569c1ee561a1435f8ca796df917d023dbe83341e63f1",
    "c9527e62ade66d969aa50faedcd6858ad20d4e50988e174aea67d52de3ad1607", "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052",
    "37729d2f277622810623e422c0c5a2f2dc134f05336c87f9ed81fc9f417fe3f0", "75bedcb0d33b869ea11169448ca93ddb81ac9c793ee532e3a2f34c7b52204706",
    "0501deb296865adc6985d6e0a4e7badb2f755f17676a0cd08fb8d46636e0d8e3",
  ];
  // The evaluation carries the 42 coverage proofs (handoff §4).
  const evaluation = all.find((x) => sha(x) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492")!;
  const tail = evaluation.subarray(evaluation.length - (2 + 42 * 169));
  const proofs = new Map<string, Uint8Array>();
  for (let i = 0; i < 42; i += 1) {
    const p = tail.subarray(2 + i * 169 + 2, 2 + (i + 1) * 169);
    proofs.set(hex(p.subarray(69, 101)), p);
  }
  /** The real coverage of question i: the file's pinned observation, its receipt and both proofs. */
  function coverageOf(x: Question): { cov: Coverage; answer: string } {
    const o = observations.get(x.q)!;
    assert.ok(o, "the file holds an observation for q");
    const rc = receipts.get(hex(o.subarray(o.length - 33, o.length - 1)))!;
    const held = new Map([[sha(o), o], [sha(rc), rc]]);
    const r = decideCoverage(request(x.q), [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(o)) } }],
      (ref) => {
        const body = held.get(hex(ref));
        return body === undefined ? null : { bodies: [body], proofs: [proofs.get(hex(ref))!] };
      });
    assert.ok(r.ok);
    return { cov: r.coverage, answer: hex(rc.subarray(rc.length - 33, rc.length - 1)) };
  }
  const COV = QS.map(coverageOf);

  test("transcription: 21 hand questions, response octets and digests equal each receipt's commitment", () => {
    assert.deepEqual(QS.map((x) => sha(x.q)), Q_DIGESTS);
    // receipts §6: the 21 pinned observation Refs in this order.
    const pins = QS.map((x) => sha(observations.get(x.q)!)).join("");
    assert.deepEqual([unhex(pins).length, sha(pins)], [672, "dc40ac056310fb3baee6956cbb9f7b1cbdb5785fed0ba13e8d7eaee8c237b164"]);
    assert.deepEqual(QS.map((x) => unhex(x.resp).length), QS.map((x) => x.octets));
    assert.deepEqual(QS.map((x) => sha(x.resp)), COV.map((c) => c.answer));
    const all = unhex(QS.map((x) => x.resp).join(""));
    assert.deepEqual([all.length, sha(all)], [5_032, "d2708b6a292bab794997763f47d9c9ab57765616a2539fe94d895a33dd9c7eee"]);
    assert.equal(sha(QS[13]!.resp), "984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07");
    assert.equal(sha(NEG_EMPTY), "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768");
    assert.equal(sha(H_EMPTY), "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948");
    assert.equal(sha(PROOF_EMPTY), "76e5969c58effe6ab6a323d5c8e138e04d7fe508bcc111eb8e7575ff0eada416");
  });

  test("all 21 pass individually: 16 rows, four of them Proof rows, each against its own receipt", () => {
    const meter = new ResponseWork();
    let rows = 0;
    let proofRows = 0;
    QS.forEach((x, i) => {
      const r = passed(x.q, COV[i]!.cov, x.resp, x.witnesses, meter);
      const f = inspectResponse(r);
      assert.equal(hex(f.digest), COV[i]!.answer);
      assert.equal(hex(f.bytes), clean(x.resp));
      rows += f.rows;
      for (let j = 0; j < f.rows; j += 1) if (rowEvidence(r, j).proof !== null) proofRows += 1;
      assert.deepEqual(f.bodies.map((y) => hex(y.ref)).sort(), x.witnesses.map((w) => sha(w)).sort(), `question ${i}`);
    });
    assert.deepEqual([rows, proofRows], [16, 4]);
    assert.deepEqual([meter.rows, meter.proofs, meter.work.verifications, meter.retained], [16, 4, 4, 15]);
  });

  test("4 and 5: both positions of a and b lead back to the same two mapping acts", () => {
    for (const [i, position] of [[4, 0], [5, 1]] as const) {
      // Deliver a first: the result is still in Ref order, b then a.
      const r = passed(QS[i]!.q, COV[i]!.cov, QS[i]!.resp, [MA, MB]);
      const rows = [0, 1].map((j) => rowEvidence(r, j));
      assert.deepEqual(rows.map((x) => [hex(x.ref), x.position, x.proof]), [[mb, position, null], [ma, position, null]]);
      assert.deepEqual(rows.map((x) => hex(x.body)), [hex(MB), hex(MA)]);
      // Neither needs O1 or E, and without b the answer is not established.
      assert.equal(outcome(QS[i]!.q, COV[i]!.cov, QS[i]!.resp, [MA, O1, E]), "incomplete");
    }
  });

  test("13: one occurrence of n; a missing b body does not block it; withholding n is incomplete", () => {
    const x = QS[13]!;
    const r = passed(x.q, COV[13]!.cov, x.resp, [N]);
    assert.deepEqual([hex(rowEvidence(r, 0).ref), rowEvidence(r, 0).position], [n, 0]);
    assert.equal(outcome(x.q, COV[13]!.cov, x.resp, []), "incomplete");
    assert.equal(outcome(x.q, COV[13]!.cov, x.resp, [MB, MA]), "incomplete");
  });

  test("17: zero rows pass; removing the response is incomplete; 14's bytes work, 14's coverage does not", () => {
    const x = QS[17]!;
    const r = passed(x.q, COV[17]!.cov, x.resp, []);
    assert.deepEqual([inspectResponse(r).rows, inspectResponse(r).bodies.length], [0, 0]);
    assert.equal(outcome(x.q, COV[17]!.cov, null, []), "incomplete");
    assert.equal(outcome(x.q, COV[17]!.cov, QS[14]!.resp, []), "ok");
    assert.equal(outcome(x.q, COV[14]!.cov, x.resp, []), "incomplete");
    assert.throws(() => rowEvidence(r, 0), RangeError);
  });

  test("17 at Restore: one row needs m; old and new decisions cannot be exchanged", () => {
    const q17 = q("A", "incoming", INCOMING_T.rt, negates(n));
    const restore = qHex("41", "02", "01", null, "incoming", INCOMING_T.rt, negates(n));
    const resp = response(INCOMING_T.rt, POINTER_T, [row(negates(n), pointer(null, 0, m, "negates", tg.ref(n)))]);
    assert.deepEqual([unhex(resp).length, sha(resp)], [243, "6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2"]);
    const cov = covering(restore, resp);
    const r = passed(restore, cov, resp, [M]);
    assert.deepEqual([hex(rowEvidence(r, 0).ref), rowEvidence(r, 0).position], [m, 0]);
    assert.equal(outcome(restore, cov, resp, [N]), "incomplete"); // without m, n cannot back it
    assert.equal(outcome(q17, COV[17]!.cov, resp, [M]), "incomplete"); // old decision, new rows
    assert.equal(outcome(restore, cov, NEG_EMPTY, [M]), "incomplete"); // new decision, old rows
  });

  test("m beside the explicit empty answer for 17: still passes; m supports no row", () => {
    const r = passed(QS[17]!.q, COV[17]!.cov, NEG_EMPTY, [M]);
    assert.deepEqual([inspectResponse(r).rows, inspectResponse(r).bodies.length], [0, 0]);
  });

  test("a checked answer feeds a landed relational operation without being rebuilt", () => {
    const x = QS[4]!;
    const r = passed(x.q, COV[4]!.cov, x.resp, [MB, MA]);
    const { value } = inspectResponse(r);
    const op = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["field", ["row"], "value"], "ref"]]]]],
      [["R", "relation", responseType(request(x.q))]]);
    assert.ok(op.ok);
    const ran = runOperation(op.operation, [["R", value]]);
    assert.ok(ran.ok);
    const refs = inspectValue(ran.run.result).value as unknown as [string, { address: Uint8Array }][][];
    assert.deepEqual(refs.map((rr) => hex(rr[0]![1].address)), [mb, ma]);
  });

  test("every component holding delivered, reversed and repeated: same answers", () => {
    const holdings: Record<string, Uint8Array[]> = { R: [O1], E: [E], M: [MA, MB, N], A: [] };
    const comps: Comp[] = ["R", "R", "R", "E", "M", "M", "M", "M", "M", "M", "M", "M", "M", "M", "M", "A", "A", "A", "A", "A", "A"];
    QS.forEach((x, i) => {
      const h = holdings[comps[i]!]!;
      const delivered = [...h].reverse().concat(h);
      const r = passed(x.q, COV[i]!.cov, x.resp, delivered);
      assert.equal(inspectResponse(r).bodies.length, x.witnesses.length, `question ${i}`);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: the digest can agree with a bad row

const PTR_B0 = row(refKey(b), pointer(null, 0, b, "x", tg.num(-3, 5)));
const PTR_B1 = row(refKey(b), pointer("c", 1, b, "to", tg.entity("41")));
const Q_PTR_B = lab("pointers", REF_KEY_T, refKey(b));
const Q_BODY_A = lab("body", REF_KEY_T, refKey(a));
const Q_BODY_B = lab("body", REF_KEY_T, refKey(b));
const Q_PROOF_A = lab("proof", REF_KEY_T, refKey(a));
const Q_PROOF_B = lab("proof", REF_KEY_T, refKey(b));
const Q_AUTHOR_K = lab("author", AUTHOR_KEY_T, authorKey(K));
const Q_ALL = lab("all", ALL_KEY_T, ALL_KEY);
const Q_LOCATION = lab("location", LOCATION_KEY_T, locationKey(L, "at"));
const ENTITY_KEY = incomingKey({ target: tg.entity("41") });
const Q_INCOMING = lab("incoming", INCOMING_T.t, ENTITY_KEY);
const H_A = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const H_B = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]);
const E_HEADER = response(REF_KEY_T, HEADER_T, []);
const proofsOfA = (...ps: [string, string][]) => response(REF_KEY_T, PROOF_T, ps.map(([p, s]) => row(refKey(a), proofRow(p, a, s))));

describe("coverage §6: the digest can agree with a bad row", () => {
  const table: [string, string, string, number, string, Uint8Array[]][] = [
    ["pointers B", Q_PTR_B, response(REF_KEY_T, POINTER_T, [PTR_B0, PTR_B1]), 269,
      "c775e24701e8b63c830c7298dc497ee47c43aeb11df5297ff029dcbc0201a3e2", [B]],
    ["pointers B, partial", Q_PTR_B, response(REF_KEY_T, POINTER_T, [PTR_B0]), 185,
      "8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff", [B]],
    ["incoming Entity(41)", Q_INCOMING, response(INCOMING_T.t, POINTER_T, [row(ENTITY_KEY, pointer("c", 1, b, "to", tg.entity("41")))]), 161,
      "c87b463bd2f8f006108f32ba773e23df5b055ad21c069214e74c447266668fe6", [B]],
    ["author K", Q_AUTHOR_K, response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(a, A_SPEC)), row(authorKey(K), header(b, B_SPEC))]), 378,
      "421c9caf6598d076225412e0c8fd67de322535b92d4239b7f12e8ffb314c0f65", [A, B]],
    ["all, batch authorized", Q_ALL, response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(a, A_SPEC)), row(ALL_KEY, header(b, B_SPEC))]), 301,
      "f159afd560a5cbaedeca6654e9b6b6ea1d1cacc95769c2f0f0dea50a0dfa94cb", [A, B]],
    ["location (at, L)", Q_LOCATION, response(LOCATION_KEY_T, POINTER_T, [row(locationKey(L, "at"), pointer(null, 0, o1, "observed", tg.ext("at", L, C1)))]), 340,
      "bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5", [O1]],
    ["proof A: P", Q_PROOF_A, proofsOfA([P, K]), 374, "e554e4435c5769968028771ef50777f30bc8d94cb3a7c76c046967d013ab9b18", [A]],
    ["proof A: P, P2", Q_PROOF_A, proofsOfA([P, K], [P2, K]), 666, "214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2", [A]],
    ["proof A: C, P, P2", Q_PROOF_A, proofsOfA([C, J], [P, K], [P2, K]), 958, "d72109e5d850b807aa05b45b629fc5d8ed612a4cea35a4215ccd1930747259fc", [A]],
  ];
  for (const [name, q, resp, octets, digest, witnesses] of table) {
    test(`${name}: ${octets} octets as published; passes individually`, () => {
      assert.deepEqual([unhex(resp).length, sha(resp)], [octets, digest]);
      assert.equal(fresh(q, resp, witnesses), "ok");
    });
  }

  test("the partial pointers response passes here; position 1 is left to the consistency check", () => {
    const resp = response(REF_KEY_T, POINTER_T, [PTR_B0]);
    const r = passed(Q_PTR_B, covering(Q_PTR_B, resp), resp, [B]);
    assert.deepEqual([inspectResponse(r).rows, rowEvidence(r, 0).position], [1, 0]);
  });

  test("1: B's key on A's Header, A's Header for B, and B's authored time erased in the batch", () => {
    assert.equal(fresh(Q_BODY_A, response(REF_KEY_T, HEADER_T, [row(refKey(b), header(a, A_SPEC))]), [A, B]), "incomplete");
    assert.equal(fresh(Q_BODY_B, response(REF_KEY_T, HEADER_T, [row(refKey(b), header(a, A_SPEC))]), [A, B]), "incomplete");
    const erased = response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(a, A_SPEC)), row(ALL_KEY, header(b, { ...B_SPEC, authored: null }))]);
    assert.equal(fresh(Q_ALL, erased, [A, B]), "incomplete");
  });

  test("a wrong attached key on the second supported pointer refuses the entire answer", () => {
    // b sorts before a. Both positions and values are from B, so only the second key is wrong.
    const resp = response(REF_KEY_T, POINTER_T, [PTR_B0, row(refKey(a), pointer("c", 1, b, "to", tg.entity("41")))]);
    const meter = new ResponseWork();
    assert.deepEqual(checkResponse(request(Q_PTR_B), covering(Q_PTR_B, resp), unhex(resp), [B], meter),
      { ok: false, reason: "incomplete" });
    assert.deepEqual([meter.rows, meter.retained], [2, 0]);
  });

  test("2: position 0 with position 1's values; role x at an occurrence whose role is to", () => {
    assert.equal(fresh(Q_PTR_B, response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer("c", 0, b, "to", tg.entity("41")))]), [B]), "incomplete");
    const key = incomingKey({ context: "c", role: "x", target: tg.entity("41") });
    const q = lab("incoming", INCOMING_T.crt, key);
    assert.equal(fresh(q, response(INCOMING_T.crt, POINTER_T, [row(key, pointer("c", 1, b, "to", tg.entity("41")))]), [B]), "incomplete");
    assert.equal(fresh(q, response(INCOMING_T.crt, POINTER_T, [row(key, pointer("c", 1, b, "x", tg.entity("41")))]), [B]), "incomplete");
    assert.equal(fresh(q, response(INCOMING_T.crt, POINTER_T, []), [B]), "ok"); // the miss is a valid answer
  });

  test("3: O1 at L with version C2 in the row", () => {
    const resp = response(LOCATION_KEY_T, POINTER_T, [row(locationKey(L, "at"), pointer(null, 0, o1, "observed", tg.ext("at", L, C2)))]);
    assert.equal(fresh(Q_LOCATION, resp, [O1]), "incomplete");
  });

  test("4: K as C's signer, another media for P, and P with its last octet 07 as a verified row", () => {
    assert.equal(fresh(Q_PROOF_A, proofsOfA([C, K], [P, K], [P2, K]), [A]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, response(REF_KEY_T, PROOF_T, [row(refKey(a), proofRow(P, a, K, "application/octet-stream"))]), [A]), "incomplete");
    const bad = P.slice(0, -2) + "07";
    assert.equal(fresh(Q_PROOF_A, proofsOfA([bad, K]), [A]), "incomplete");
  });

  test("5: asked for A, B's key with B's Header and both bodies: 254 octets, incomplete", () => {
    const resp = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]);
    assert.deepEqual([unhex(resp).length, sha(resp)], [254, "26ea770389e96e010224a0d58483d5d711e50fd05e86dd38fcdcdcb5a6dc71c5"]);
    assert.equal(fresh(Q_BODY_A, resp, [A, B]), "incomplete");
  });

  test("6: P's row for A without A in the component, alone or beside B", () => {
    const resp = proofsOfA([P, K]);
    assert.equal(fresh(Q_PROOF_A, resp, []), "incomplete");
    assert.equal(fresh(Q_PROOF_A, resp, [B]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, resp, [A]), "ok");
  });

  // Case 7: K's observation S′ of J's silence is both coverage evidence and the only row's body.
  const q7 = Q_AUTHOR_K;
  const S7 = wrap(K, OBSERVATION, observation(q7, J, "11", []));
  const S7_SPEC: BodySpec = { pointers: [[OBSERVATION, tg.bytes(CBOR, observation(q7, J, "11", [])), null]] };
  const D7 = response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(sha(S7), S7_SPEC))]);
  const Z7 = wrap(K, COVERAGE, receipt(q7, "02", sha(D7)));
  const P7 = wrap(J, OBSERVATION, observation(q7, K, "12", [sha(Z7)]));
  const cov7 = () => decided(q7, [entry(K, J, P7), entry(J, K, S7)], [P7, Z7, S7]);

  test("7: the table of case 7 as published", () => {
    assert.deepEqual([unhex(q7).length, sha(q7)], [94, "f79507f848ea62fa7a9509d86c5eee7b35258990d1567064b654ea5c85bc619f"]);
    assert.deepEqual([S7.length, sha(S7)], [249, "2d8619a073fae7a9d66645182e63e9af1ae5647f9fd7a49d53a0a2819ffe3cbd"]);
    assert.deepEqual([unhex(D7).length, sha(D7)], [254, "4e800dd129fa3a7c8a018f44d86a44b8a1b062c6f7ed50ca28c532585626717d"]);
    assert.deepEqual([Z7.length, sha(Z7)], [244, "b7b031534eff8b73918839db08451066a0db590cbaeb56e2708bea49d46e0a0b"]);
    assert.deepEqual([P7.length, sha(P7)], [283, "3fe97630138ec4f6c85d96816249fbad7abce3b4f3c50ebd3fce7f4e2b2b9256"]);
    assert.equal(hex(S7), bodyHex(S7_SPEC));
  });

  test("7: complete with J silent; without S′ among the candidates incomplete, with it individually valid", () => {
    const cov = cov7();
    assert.equal(outcome(q7, cov, D7, []), "incomplete");
    assert.equal(outcome(q7, cov, D7, [Z7, P7]), "incomplete");
    const r = passed(q7, cov, D7, [S7]);
    assert.equal(hex(rowEvidence(r, 0).body), hex(S7));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: every field, position, variant, key shape and proof

describe("each Header field, each position and each Target variant", () => {
  test("wrong authored, lower and upper (absent, present or changed), generation, profile and author", () => {
    const edits: [string, string][] = [
      ["authored −2", header(b, { ...B_SPEC, authored: -2n })],
      ["authored absent", header(b, { ...B_SPEC, authored: null })],
      ["lower absent", header(b, { ...B_SPEC, lower: null })],
      ["lower 1", header(b, { ...B_SPEC, lower: 1n })],
      ["upper absent", header(b, { ...B_SPEC, upper: null })],
      ["upper 11", header(b, { ...B_SPEC, upper: 11n })],
      ["generation 3", header(b, B_SPEC, { generation: ar("03", "01") })],
      ["generation 4/2 cannot even decode", header(b, B_SPEC, { generation: ar("04", "02") })],
      ["profile preview.2", header(b, B_SPEC, { profile: "preview.2" })],
      ["author J", header(b, B_SPEC, { author: J })],
    ];
    assert.equal(fresh(Q_BODY_B, H_B, [B]), "ok");
    for (const [name, value] of edits) assert.equal(fresh(Q_BODY_B, response(REF_KEY_T, HEADER_T, [row(refKey(b), value)]), [B]), "incomplete", name);
    // An A that claims an authored time fails against the real A as well.
    assert.equal(fresh(Q_BODY_A, response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, { ...A_SPEC, authored: 0n }))]), [A]), "incomplete");
  });

  test("a matching Header and digest cannot establish a body with a contextual Bool", () => {
    // Chapter 01 §2 permits context only on Entity, Ref and Occurrence targets.
    const spec: BodySpec = { pointers: [["x", tg.bool(true), "c"]] };
    const body = unhex(bodyHex(spec));
    const ref = sha(body);
    const q = lab("body", REF_KEY_T, refKey(ref));
    const resp = response(REF_KEY_T, HEADER_T, [row(refKey(ref), header(ref, spec))]);
    const meter = new ResponseWork();
    assert.equal(fresh(q, resp, [body], meter), "incomplete");
    assert.deepEqual([meter.refused, meter.addresses, meter.retained], [1, 0, 0]);
    assert.equal(fresh(Q_BODY_A, H_A, [body, A]), "ok");
  });

  test("negative, fractional, huge and past-end positions", () => {
    const at = (position: string) => response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, position, b, "x", tg.num(-3, 5)))]);
    assert.equal(fresh(Q_PTR_B, at(ar(int(0), "01")), [B]), "ok");
    for (const [name, position] of [["−1", ar(int(-1), "01")], ["1/2", ar("01", "02")], ["2^64", ar(int(1n << 64n), "01")], ["2", ar(int(2), "01")]]) {
      assert.equal(fresh(Q_PTR_B, at(position!), [B]), "incomplete", name);
    }
  });

  test("Ref and Entity tags swapped on the same 32 octets, in both directions", () => {
    const R1_SPEC: BodySpec = { pointers: [["to", tg.ref(a), null]] };
    const E1_SPEC: BodySpec = { pointers: [["to", tg.entity(a), null]] };
    for (const [spec, right, wrong] of [[R1_SPEC, tg.ref(a), tg.entity(a)], [E1_SPEC, tg.entity(a), tg.ref(a)]] as const) {
      const body = unhex(bodyHex(spec));
      const r = sha(body);
      const q = lab("pointers", REF_KEY_T, refKey(r));
      const at = (target: string) => response(REF_KEY_T, POINTER_T, [row(refKey(r), pointer(null, 0, r, "to", target))]);
      assert.equal(fresh(q, at(right), [body]), "ok");
      assert.equal(fresh(q, at(wrong), [body]), "incomplete");
    }
  });

  test("one External field changed at a time: scheme, locator or version", () => {
    const q = lab("pointers", REF_KEY_T, refKey(o1));
    const rows = (target: string) => response(REF_KEY_T, POINTER_T, [
      row(refKey(o1), pointer(null, 0, o1, "observed", target)),
      row(refKey(o1), pointer(null, 1, o1, "elapsedMs", tg.num(1000, 1))),
    ]);
    assert.equal(fresh(q, rows(tg.ext("at", L, C1)), [O1]), "ok");
    for (const target of [tg.ext("AT", L, C1), tg.ext("at", `${L}x`, C1), tg.ext("at", L, C2)]) {
      assert.equal(fresh(q, rows(target), [O1]), "incomplete");
    }
  });

  test("all ten Target variants: each row passes, and a changed value of each variant fails", () => {
    const right = [tg.bool(true), tg.num(7, 2), tg.text("t"), tg.bytes("a/b", "01"), tg.time(5), tg.entity("41"), tg.ref(a), tg.key(K), tg.ext("s", "l", "v"), tg.occ(a, 0)];
    const wrong = [tg.bool(false), tg.num(7, 3), tg.text("u"), tg.bytes("a/b", "02"), tg.time(6), tg.entity("42"), tg.ref(b), tg.key(J), tg.ext("s", "l", "w"), tg.occ(a, 1)];
    const spec: BodySpec = { pointers: right.map((t) => ["v", t, null] as const) };
    const body = unhex(bodyHex(spec));
    const r = sha(body);
    const q = lab("pointers", REF_KEY_T, refKey(r));
    const rows = (targets: string[]) => response(REF_KEY_T, POINTER_T, targets.map((t, i) => row(refKey(r), pointer(null, i, r, "v", t))));
    const meter = new ResponseWork();
    const ok = passed(q, covering(q, rows(right)), rows(right), [body], meter);
    assert.deepEqual([inspectResponse(ok).rows, meter.positions, meter.decodes], [10, 10, 1]);
    for (let i = 0; i < 10; i += 1) {
      const targets = [...right];
      targets[i] = wrong[i]!;
      assert.equal(fresh(q, rows(targets), [body]), "incomplete", `variant ${i}`);
    }
  });

  test("both equal pointers of a repeated pair: each by its own position", () => {
    const spec: BodySpec = { pointers: [["x", tg.bool(true), null], ["x", tg.bool(true), null]] };
    const body = unhex(bodyHex(spec));
    const r = sha(body);
    const q = lab("pointers", REF_KEY_T, refKey(r));
    const rows = (...ps: number[]) => response(REF_KEY_T, POINTER_T, ps.map((p) => row(refKey(r), pointer(null, p, r, "x", tg.bool(true)))));
    const both = passed(q, covering(q, rows(0, 1)), rows(0, 1), [body]);
    assert.deepEqual([0, 1].map((j) => rowEvidence(both, j).position), [0, 1]);
    assert.equal(fresh(q, rows(1), [body]), "ok");
    assert.equal(fresh(q, rows(0, 2), [body]), "incomplete");
    const key = incomingKey({ role: "x", target: tg.bool(true) });
    const qi = lab("incoming", INCOMING_T.rt, key);
    const incoming = response(INCOMING_T.rt, POINTER_T, [0, 1].map((p) => row(key, pointer(null, p, r, "x", tg.bool(true)))));
    assert.equal(fresh(qi, incoming, [body]), "ok");
  });

  test("all four incoming key shapes at B's second occurrence; omitted context differs from explicit None", () => {
    const occurrence = pointer("c", 1, b, "to", tg.entity("41"));
    const shapes: [string, string, { context?: string | null; role?: string; target: string }, Outcome][] = [
      ["target", INCOMING_T.t, { target: tg.entity("41") }, "ok"],
      ["role, target", INCOMING_T.rt, { role: "to", target: tg.entity("41") }, "ok"],
      ["role x, target", INCOMING_T.rt, { role: "x", target: tg.entity("41") }, "incomplete"],
      ["context c, target", INCOMING_T.ct, { context: "c", target: tg.entity("41") }, "ok"],
      ["context None, target", INCOMING_T.ct, { context: null, target: tg.entity("41") }, "incomplete"],
      ["context d, target", INCOMING_T.ct, { context: "d", target: tg.entity("41") }, "incomplete"],
      ["context c, role to, target", INCOMING_T.crt, { context: "c", role: "to", target: tg.entity("41") }, "ok"],
      ["another target", INCOMING_T.t, { target: tg.entity("42") }, "incomplete"],
    ];
    for (const [name, keyT, k, expected] of shapes) {
      const key = incomingKey(k);
      const q = lab("incoming", keyT, key);
      assert.equal(fresh(q, response(keyT, POINTER_T, [row(key, occurrence)]), [B]), expected, name);
    }
  });

  test("an incoming row needs only its containing body: the target absent or excluded by time", () => {
    // B is valid on [0,10). At 10 it is excluded; the negating body has no bounds.
    const NB = unhex(bodyHex({ pointers: [["negates", tg.ref(b), null]] }));
    const key = incomingKey({ role: "negates", target: tg.ref(b) });
    const q = lab("incoming", INCOMING_T.rt, key, 10n);
    const resp = response(INCOMING_T.rt, POINTER_T, [row(key, pointer(null, 0, sha(NB), "negates", tg.ref(b)))]);
    const cov = covering(q, resp);
    assert.equal(outcome(q, cov, resp, [NB]), "ok");
    assert.equal(outcome(q, cov, resp, [NB, B]), "ok");
    // The containing body's own bounds decide.
    const NB2 = unhex(bodyHex({ upper: 10n, pointers: [["negates", tg.ref(b), null]] }));
    const resp2 = response(INCOMING_T.rt, POINTER_T, [row(key, pointer(null, 0, sha(NB2), "negates", tg.ref(b)))]);
    assert.equal(fresh(q, resp2, [NB2, B]), "incomplete");
  });

  test("proofs: bad signer, wrong body, invalid signature; a co-signature alone passes", () => {
    assert.equal(fresh(Q_PROOF_A, proofsOfA([C, K]), [A]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, proofsOfA([Q, K]), [A, B]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, proofsOfA([P.slice(0, -2) + "07", K]), [A]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, proofsOfA([C, J]), [A]), "ok");
  });

  test("C, P and P2: three verifications, one decode of A and one retained body", () => {
    const resp = proofsOfA([C, J], [P, K], [P2, K]);
    const meter = new ResponseWork();
    const r = passed(Q_PROOF_A, covering(Q_PROOF_A, resp), resp, [A], meter);
    assert.deepEqual([meter.work.verifications, meter.decodes, meter.retained, meter.proofs], [3, 1, 1, 3]);
    rowEvidence(r, 1).proof!.fill(0);
    rowEvidence(r, 1).ref.fill(0);
    assert.equal(hex(rowEvidence(r, 1).ref), a);
    assert.deepEqual([0, 1, 2].map((j) => hex(rowEvidence(r, j).proof!)), [C, P, P2]);
    assert.deepEqual(inspectResponse(r).bodies.map((x) => hex(x.bytes)), [hex(A)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: coverage §§1, 3 and 5, cutoffs, order and ownership

describe("coverage §1: the strict-read column for one request", () => {
  const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
  test("published H and E", () => {
    assert.deepEqual([unhex(H).length, sha(H)], [251, "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d"]);
    assert.deepEqual([unhex(E_HEADER).length, sha(E_HEADER)], [130, "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948"]);
  });
  test("hit, miss and retry: H, E and H", () => {
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(H)), H, [A]), "ok");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(E_HEADER)), E_HEADER, []), "ok");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(H)), H, [A, A]), "ok");
  });
  test("omitted-empty, lost-body, lost-row, extra-row, outage and wrong digest: incomplete", () => {
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(E_HEADER)), null, []), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(H)), H, []), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(H)), E_HEADER, [A]), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(E_HEADER)), H, [A]), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, null), null, [A]), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, null), H, [A]), "incomplete");
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, "00".repeat(32)), H, [A]), "incomplete");
  });
  test("corroboration: two issuers committing to H give the same answer", () => {
    const zk = wrap(K, COVERAGE, receipt(Q_BODY_A, "01", sha(H)));
    const zj = wrap(J, COVERAGE, receipt(Q_BODY_A, "01", sha(H)));
    const pk = wrap(J, OBSERVATION, observation(Q_BODY_A, K, "31", [sha(zk)]));
    const pj = wrap(K, OBSERVATION, observation(Q_BODY_A, J, "32", [sha(zj)]));
    const cov = decided(Q_BODY_A, [entry(K, J, pk), entry(J, K, pj)], [zk, zj, pk, pj]);
    assert.equal(outcome(Q_BODY_A, cov, H, [A]), "ok");
  });
  test("a wrong type, even when empty, and a duplicate or descending wire set, each with its own commitment", () => {
    const wrongType = response(REF_KEY_T, POINTER_T, []);
    assert.equal(fresh(Q_BODY_A, wrongType, []), "incomplete");
    assert.equal(fresh(Q_PTR_B, response(REF_KEY_T, POINTER_T, [PTR_B0, PTR_B0]), [B]), "incomplete");
    assert.equal(fresh(Q_PTR_B, response(REF_KEY_T, POINTER_T, [PTR_B1, PTR_B0]), [B]), "incomplete");
    assert.equal(fresh(Q_PTR_B, "00", [B]), "incomplete");
  });
});

describe("coverage §3: exact keys and time in component Run", () => {
  const PTRS = response(REF_KEY_T, POINTER_T, [PTR_B0, PTR_B1]);
  const PTRS_EMPTY = response(REF_KEY_T, POINTER_T, []);
  test("batch, unconstrained, lower and history pass with rows; misses pass empty", () => {
    assert.equal(fresh(Q_ALL, response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(b, B_SPEC))]), [B]), "ok");
    assert.equal(fresh(Q_INCOMING, response(INCOMING_T.t, POINTER_T, [row(ENTITY_KEY, pointer("c", 1, b, "to", tg.entity("41")))]), [B]), "ok");
    assert.equal(fresh(lab("pointers", REF_KEY_T, refKey(b), 0n), PTRS, [B]), "ok");
    assert.equal(fresh(Q_PTR_B, PTRS, [B]), "ok");
    const none = incomingKey({ context: null, target: tg.entity("41") });
    assert.equal(fresh(lab("incoming", INCOMING_T.ct, none), response(INCOMING_T.ct, POINTER_T, []), [B]), "ok");
    const same = incomingKey({ context: "c", role: "x", target: tg.entity("41") });
    assert.equal(fresh(lab("incoming", INCOMING_T.crt, same), response(INCOMING_T.crt, POINTER_T, []), [B]), "ok");
  });
  test("upper, inbound and authored: the empty answer passes and B's rows are refused", () => {
    const upper = lab("pointers", REF_KEY_T, refKey(b), 10n);
    assert.equal(fresh(upper, PTRS_EMPTY, [B]), "ok");
    assert.equal(fresh(upper, PTRS, [B]), "incomplete");
    const inbound = lab("incoming", INCOMING_T.t, ENTITY_KEY, 10n);
    assert.equal(fresh(inbound, response(INCOMING_T.t, POINTER_T, []), [B]), "ok");
    assert.equal(fresh(inbound, response(INCOMING_T.t, POINTER_T, [row(ENTITY_KEY, pointer("c", 1, b, "to", tg.entity("41")))]), [B]), "incomplete");
    const authored = lab("body", REF_KEY_T, refKey(b), null, [[3, 0, false]]);
    assert.equal(fresh(authored, E_HEADER, [B]), "ok");
    assert.equal(fresh(authored, H_B, [B]), "incomplete");
  });
  test("different-request: the unconstrained coverage cannot answer explicit None", () => {
    const resp = response(INCOMING_T.t, POINTER_T, [row(ENTITY_KEY, pointer("c", 1, b, "to", tg.entity("41")))]);
    const none = lab("incoming", INCOMING_T.ct, incomingKey({ context: null, target: tg.entity("41") }));
    assert.equal(outcome(none, covering(Q_INCOMING, resp), resp, [B]), "incomplete");
  });
});

describe("cutoffs, validity and proof exclusion", () => {
  test("all five ops at, below and above B's authored time −1", () => {
    const holds = [(t: bigint) => -1n < t, (t: bigint) => -1n <= t, (t: bigint) => -1n === t, (t: bigint) => -1n >= t, (t: bigint) => -1n > t];
    for (let op = 0; op < 5; op += 1) {
      for (const t of [-2n, -1n, 0n]) {
        const q = lab("body", REF_KEY_T, refKey(b), null, [[op, t, false]]);
        assert.equal(fresh(q, H_B, [B]), holds[op]!(t) ? "ok" : "incomplete", `op ${op} at ${t}`);
      }
    }
  });
  test("untimed A: includeUntimed true passes, false fails, and both together fail", () => {
    const q = (cs: [number, number, boolean][]) => lab("body", REF_KEY_T, refKey(a), null, cs);
    assert.equal(fresh(q([[3, 0, true]]), H_A, [A]), "ok");
    assert.equal(fresh(q([[3, 0, false]]), H_A, [A]), "incomplete");
    assert.equal(fresh(q([[1, 5, true], [3, 0, false]]), H_A, [A]), "incomplete");
    assert.equal(fresh(q([[1, 5, true], [3, 0, true]]), H_A, [A]), "ok");
  });
  test("conflicting and tightest bounds", () => {
    const q = (cs: [number, number, boolean][]) => lab("body", REF_KEY_T, refKey(b), null, cs);
    assert.equal(fresh(q([[1, -2, false], [3, 0, false]]), H_B, [B]), "incomplete");
    assert.equal(fresh(q([[1, -1, false], [1, 5, false], [3, -3, false], [3, -1, false]]), H_B, [B]), "ok");
    assert.equal(fresh(q([[1, -1, false], [3, -1, false], [4, -1, false]]), H_B, [B]), "incomplete");
    assert.equal(fresh(q([[0, 0, false], [2, -1, false]]), H_B, [B]), "ok");
  });
  test("both validity boundaries of B's [0,10), and history", () => {
    for (const [at, expected] of [[-1n, "incomplete"], [0n, "ok"], [9n, "ok"], [10n, "incomplete"]] as const) {
      assert.equal(fresh(lab("body", REF_KEY_T, refKey(b), at), H_B, [B]), expected, `at ${at}`);
    }
    assert.equal(fresh(Q_BODY_B, H_B, [B]), "ok");
  });
  test("a Proof row is excluded with its body", () => {
    const resp = response(REF_KEY_T, PROOF_T, [row(refKey(b), proofRow(Q, b, K))]);
    assert.equal(fresh(lab("proof", REF_KEY_T, refKey(b), 9n), resp, [B]), "ok");
    assert.equal(fresh(lab("proof", REF_KEY_T, refKey(b), 10n), resp, [B]), "incomplete");
    assert.equal(fresh(lab("proof", REF_KEY_T, refKey(b), null, [[3, 0, false]]), resp, [B]), "incomplete");
    assert.equal(fresh(Q_PROOF_B, resp, [B]), "ok");
  });
});

describe("coverage §5: proofs and receipt changes", () => {
  test("P, then P and P2, then C, P and P2; dropping P2 under the three-row receipt; an invalid proof row", () => {
    const three = proofsOfA([C, J], [P, K], [P2, K]);
    const cov = covering(Q_PROOF_A, three);
    assert.equal(outcome(Q_PROOF_A, cov, three, [A]), "ok");
    assert.equal(outcome(Q_PROOF_A, cov, proofsOfA([C, J], [P, K]), [A]), "incomplete");
    assert.equal(fresh(Q_PROOF_A, proofsOfA([P, K], [P.slice(0, -2) + "07", K]), [A]), "incomplete");
  });
  test("A alone and P alone in separate components: both empty answers pass; P cannot back a row without A", () => {
    const empty = response(REF_KEY_T, PROOF_T, []);
    assert.equal(fresh(Q_PROOF_A, empty, [A]), "ok");
    assert.equal(fresh(Q_PROOF_A, empty, []), "ok");
    assert.equal(fresh(Q_PROOF_A, proofsOfA([P, K]), []), "incomplete");
  });
});

describe("order, repetition, ownership and handles", () => {
  const AUTH = response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(a, A_SPEC)), row(authorKey(K), header(b, B_SPEC))]);

  test("reversed and repeated deliveries: the same result; repeats compared, never filed twice", () => {
    const cov = covering(Q_AUTHOR_K, AUTH);
    const meter = new ResponseWork();
    const r = passed(Q_AUTHOR_K, cov, AUTH, [B, A, B, A], meter);
    assert.deepEqual([meter.candidates, meter.repeats, meter.addresses, meter.decodes, meter.retained], [4, 2, 2, 4, 2]);
    assert.deepEqual([0, 1].map((j) => hex(rowEvidence(r, j).ref)), [a, b]);
    assert.deepEqual(inspectResponse(r).bodies.map((x) => hex(x.ref)), [a, b]);
  });

  test("mutating inputs, returned copies and inspections changes nothing later", () => {
    const resp = unhex(AUTH);
    const cands = [new Uint8Array(A), new Uint8Array(B)];
    const r = checkResponse(request(Q_AUTHOR_K), covering(Q_AUTHOR_K, AUTH), resp, cands);
    assert.ok(r.ok);
    resp.fill(0);
    for (const c of cands) c.fill(0);
    const f = inspectResponse(r.response);
    f.bytes.fill(0);
    f.digest.fill(0);
    f.bodies[0]!.bytes.fill(0);
    rowEvidence(r.response, 0).body.fill(0);
    assert.equal(hex(inspectResponse(r.response).bytes), clean(AUTH));
    assert.equal(hex(inspectResponse(r.response).digest), sha(AUTH));
    assert.equal(hex(rowEvidence(r.response, 0).body), hex(A));
    assert.equal(hex(rowEvidence(r.response, 1).body), hex(B));
  });

  test("a later getter editing an earlier view, the response or the meter changes nothing", () => {
    const resp = unhex(AUTH);
    const first = new Uint8Array(A);
    const meter = new ResponseWork();
    const work = meter.work;
    const cands: Uint8Array[] = [first];
    Object.defineProperty(cands, 1, {
      get: () => {
        first.fill(0);
        resp.fill(0);
        Object.defineProperties(meter, {
          value: { value: new ValueWork() },
          work: { value: new Work() },
        });
        return new Uint8Array(B);
      },
    });
    Object.defineProperty(cands, "length", { value: 2 });
    assert.ok(checkResponse(request(Q_AUTHOR_K), covering(Q_AUTHOR_K, AUTH), resp, cands, meter).ok);
    // The Number in B and the two Header generations all charge the original meter.
    assert.equal(work.fractions, 3);
  });

  test("each caller slot is read once, the response before any candidate", () => {
    const reads = new Map<PropertyKey, number>();
    const resp = unhex(AUTH);
    const inner = [new Uint8Array(A), new Uint8Array(B)];
    const proxy = new Proxy(inner, {
      get(target, key, receiver) {
        reads.set(key, (reads.get(key) ?? 0) + 1);
        if (key === "0") resp.fill(0); // too late: the response was copied first
        return Reflect.get(target, key, receiver);
      },
    });
    assert.ok(checkResponse(request(Q_AUTHOR_K), covering(Q_AUTHOR_K, AUTH), resp, proxy).ok);
    assert.deepEqual([reads.get("length"), reads.get("0"), reads.get("1")], [1, 1, 1]);
  });

  test("shadowed lengths, shared memory and offset views use the real extent", () => {
    const cov = covering(Q_AUTHOR_K, AUTH);
    const shadow = new Uint8Array(A);
    Object.defineProperty(shadow, "length", { value: 1 });
    class Short extends Uint8Array { override get length() { return 3; } }
    const sub = new Short(B);
    const sharedResp = new Uint8Array(new SharedArrayBuffer(unhex(AUTH).length + 8), 4, unhex(AUTH).length);
    sharedResp.set(unhex(AUTH));
    const backing = new Uint8Array(A.length + B.length + 6);
    backing.set(A, 3);
    backing.set(B, 3 + A.length + 1);
    const offA = backing.subarray(3, 3 + A.length);
    const offB = new Uint8Array(backing.buffer, 3 + A.length + 1, B.length);
    assert.ok(checkResponse(request(Q_AUTHOR_K), cov, unhex(AUTH), [shadow, sub]).ok);
    assert.ok(checkResponse(request(Q_AUTHOR_K), cov, sharedResp, [offA, offB]).ok);
  });

  test("forged handles and malformed host inputs throw TypeError; bad positions throw RangeError", () => {
    const cov = covering(Q_AUTHOR_K, AUTH);
    const q = request(Q_AUTHOR_K);
    const resp = unhex(AUTH);
    assert.throws(() => checkResponse({} as Request, cov, resp, [A]), TypeError);
    assert.throws(() => checkResponse(q, {} as Coverage, resp, [A]), TypeError);
    assert.throws(() => checkResponse(q, Object.create(Coverage.prototype), resp, [A]), TypeError);
    assert.throws(() => checkResponse(q, cov, resp, [A], {} as ResponseWork), TypeError);
    assert.throws(() => checkResponse(q, cov, hex(resp) as unknown as Uint8Array, [A]), TypeError);
    assert.throws(() => checkResponse(q, cov, undefined as unknown as null, [A]), TypeError);
    assert.throws(() => checkResponse(q, cov, resp, A as unknown as Uint8Array[]), TypeError);
    assert.throws(() => checkResponse(q, cov, resp, [hex(A)] as unknown as Uint8Array[]), TypeError);
    assert.throws(() => checkResponse(q, cov, resp, [A.buffer] as unknown as Uint8Array[]), TypeError);
    assert.throws(() => new ResponseWork({} as ValueWork), TypeError);
    assert.throws(() => inspectResponse(Object.create(IndividualResponse.prototype)), TypeError);
    assert.throws(() => rowEvidence({} as IndividualResponse, 0), TypeError);
    assert.equal(isIndividualResponse({}), false);
    const r = passed(Q_AUTHOR_K, cov, AUTH, [A, B]);
    assert.ok(isIndividualResponse(r));
    for (const bad of [-1, 2, 0.5, Number.NaN, Infinity, "0", 1n, null]) {
      assert.throws(() => rowEvidence(r, bad as number), RangeError, String(bad));
    }
  });

  test("a reused meter accumulates; each call's ceilings start afresh", () => {
    const cov = covering(Q_AUTHOR_K, AUTH);
    const meter = new ResponseWork();
    const empties = Array.from({ length: MAX_RESPONSE_CANDIDATES - 2 }, () => new Uint8Array(0));
    for (let i = 0; i < 3; i += 1) passed(Q_AUTHOR_K, cov, AUTH, [A, B, ...empties], meter);
    assert.deepEqual([meter.candidates, meter.refused, meter.rows, meter.retained], [3 * 4_096, 3 * 4_094, 6, 6]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: symbolic collisions through the real comparison

describe("symbolic collisions", () => {
  // X is an unrelated accepted body. The label files it at another body's address.
  const X = unhex(bodyHex({ pointers: [["y", tg.bool(false), null]] }));
  const Y = unhex(bodyHex({ pointers: [["y", tg.bool(true), null]] }));
  const at = (from: string, to: string) => (ref: string) => (ref === from ? to : ref);
  const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
  const cov = covering(Q_BODY_A, H);

  test("both arrival orders at a supporting body", () => {
    assert.equal(symbolic(Q_BODY_A, cov, H, [A, X], at(sha(X), a)), "identity-conflict");
    assert.equal(symbolic(Q_BODY_A, cov, H, [X, A], at(sha(X), a)), "identity-conflict");
  });
  test("an unused body beside a committed empty answer", () => {
    const ce = covering(Q_BODY_A, E_HEADER);
    assert.equal(symbolic(Q_BODY_A, ce, E_HEADER, [X, Y], at(sha(Y), sha(X))), "identity-conflict");
    assert.equal(symbolic(Q_BODY_A, ce, E_HEADER, [X, Y], (r) => r), "ok");
  });
  test("a coverage body: the pinned observation or its receipt", () => {
    // Recover the coverage bodies' Refs from the decision itself.
    const z = wrap(K, COVERAGE, receipt(Q_BODY_A, "01", sha(H)));
    const p = wrap(J, OBSERVATION, observation(Q_BODY_A, K, "7777", [sha(z)]));
    const c = decided(Q_BODY_A, [entry(K, J, p)], [z, p]);
    assert.equal(symbolic(Q_BODY_A, c, H, [A, X], at(sha(X), sha(z))), "identity-conflict");
    assert.equal(symbolic(Q_BODY_A, c, H, [A, X], at(sha(X), sha(p))), "identity-conflict");
    // Equal bytes at a coverage address are no conflict.
    assert.equal(symbolic(Q_BODY_A, c, H, [A, z, p], (r) => r), "ok");
  });
  test("a missing response or a bad digest: the conflict still wins", () => {
    assert.equal(symbolic(Q_BODY_A, cov, null, [A, X], at(sha(X), a)), "identity-conflict");
    assert.equal(symbolic(Q_BODY_A, cov, E_HEADER, [A, X], at(sha(X), a)), "identity-conflict");
    assert.equal(symbolic(Q_BODY_A, cover(Q_BODY_A, null), H, [X, A], at(sha(X), a)), "identity-conflict");
  });
  test("a label alone cannot supply a body: X labeled as A backs no row", () => {
    assert.equal(symbolic(Q_BODY_A, cov, H, [X], at(sha(X), a)), "incomplete");
    assert.equal(symbolic(Q_BODY_A, cov, H, [X, X], at(sha(X), a)), "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: local ceilings, exactly and one over

describe("local ceilings", () => {
  const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
  test("4,096 candidates fit: A once and empty strings; one more stops before any entry is read", () => {
    assert.equal(MAX_RESPONSE_CANDIDATES, 4_096);
    const cov = covering(Q_BODY_A, H);
    const meter = new ResponseWork();
    const fits = [A, ...Array.from({ length: 4_095 }, () => new Uint8Array(0))];
    passed(Q_BODY_A, cov, H, fits, meter);
    assert.deepEqual([meter.candidates, meter.refused, meter.decodes], [4_096, 4_095, 4_096]);
    const over = [A, ...Array.from({ length: 4_096 }, () => new Uint8Array(0))];
    Object.defineProperty(over, 0, { get: () => assert.fail("read after the count") });
    assert.throws(() => checkResponse(request(Q_BODY_A), cov, unhex(H), over), ExecutionLimit);
  });

  test("a response above 16,777,216 octets stops before any candidate is read", () => {
    const cov = covering(Q_BODY_A, H);
    const cands = [A];
    Object.defineProperty(cands, 0, { get: () => assert.fail("read a candidate") });
    assert.throws(() => checkResponse(request(Q_BODY_A), cov, new Uint8Array(16_777_217), cands), ExecutionLimit);
    assert.equal(outcome(Q_BODY_A, cov, "00".repeat(16), [A]), "incomplete");
  });

  test("16,777,216 candidate octets fit with A and 16,777,138 zeros; one more octet stops", () => {
    assert.equal(MAX_RESPONSE_CANDIDATE_OCTETS, 16_777_216);
    const cov = covering(Q_BODY_A, H);
    const meter = new ResponseWork();
    passed(Q_BODY_A, cov, H, [A, new Uint8Array(16_777_216 - 78)], meter);
    assert.deepEqual([meter.octets, meter.refused], [16_777_216, 1]);
    const tail = [A, new Uint8Array(16_777_216 - 77)];
    assert.throws(() => checkResponse(request(Q_BODY_A), cov, unhex(H), tail), ExecutionLimit);
  });

  // X(w) = 256^(w−1) has w magnitude octets. The pair is reduced: a power of two over an odd number.
  const X = (w: number) => 1n << BigInt(8 * (w - 1));
  const wide = (wn: number, wd: number) => {
    const spec: BodySpec = { pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] };
    return { spec, body: unhex(bodyHex(spec)) };
  };

  test("fraction budget: a body of 1,048,575 units and its Header's 1 fit; at 1,024 × 1,024 the Header stops", () => {
    const fits = wide(1_023, 1_025);
    const r = sha(fits.body);
    const q = lab("body", REF_KEY_T, refKey(r));
    const resp = response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, fits.spec))]);
    const meter = new ResponseWork();
    passed(q, covering(q, resp), resp, [fits.body], meter);
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    // A caller reusing the meter keeps its charges: the same body now stops.
    assert.throws(() => checkResponse(request(q), covering(q, resp), unhex(resp), [fits.body], meter), ExecutionLimit);

    const stops = wide(1_024, 1_024);
    const s = sha(stops.body);
    const qs = lab("body", REF_KEY_T, refKey(s));
    const rs = response(REF_KEY_T, HEADER_T, [row(refKey(s), header(s, stops.spec))]);
    const alone = new Work();
    assert.ok(decodeAssertion(stops.body, undefined, alone).ok); // the body fits on its own
    assert.equal(alone.fractions, FRACTION_BUDGET);
    const m2 = new ResponseWork();
    assert.throws(() => checkResponse(request(qs), covering(qs, rs), unhex(rs), [stops.body], m2), ExecutionLimit);
    assert.deepEqual([m2.work.fractions, m2.decodes, m2.rows], [FRACTION_BUDGET, 1, 0]);
  });

  test("a body that fits on its own stops a pointers response that copies its Number", () => {
    const fits = wide(1_023, 1_025);
    const r = sha(fits.body);
    const q = lab("pointers", REF_KEY_T, refKey(r));
    const resp = response(REF_KEY_T, POINTER_T, [row(refKey(r), pointer(null, 0, r, "x", tg.num(X(1_023), X(1_025) + 1n)))]);
    const meter = new ResponseWork();
    assert.throws(() => checkResponse(request(q), covering(q, resp), unhex(resp), [fits.body], meter), ExecutionLimit);
    assert.equal(meter.rows, 0);
    // Half the widths: body and row each pay 262,144, the position 1.
    const half = wide(512, 512);
    const h = sha(half.body);
    const qh = lab("pointers", REF_KEY_T, refKey(h));
    const rh = response(REF_KEY_T, POINTER_T, [row(refKey(h), pointer(null, 0, h, "x", tg.num(X(512), X(512) + 1n)))]);
    const mh = new ResponseWork();
    passed(qh, covering(qh, rh), rh, [half.body], mh);
    assert.equal(mh.work.fractions, 2 * 512 * 512 + 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: counted work

describe("work", () => {
  test("4,096 copies of A's pointer: one decode, one retained body and 4,096 direct position checks", () => {
    const spec: BodySpec = { pointers: Array.from({ length: 4_096 }, () => ["x", tg.bool(true), null] as const) };
    const body = unhex(bodyHex(spec));
    const r = sha(body);
    const q = lab("pointers", REF_KEY_T, refKey(r));
    const resp = response(REF_KEY_T, POINTER_T, Array.from({ length: 4_096 }, (_, i) => row(refKey(r), pointer(null, i, r, "x", tg.bool(true)))));
    assert.deepEqual([body.length, unhex(resp).length], [28_745, 335_698]);
    const meter = new ResponseWork();
    const ok = passed(q, covering(q, resp), resp, [body], meter);
    assert.deepEqual(
      [meter.decodes, meter.retained, meter.positions, meter.rows, meter.times, meter.hashes],
      [1, 1, 4_096, 4_096, 1, 2],
    ); // hashes: the body's Ref and the response digest
    for (const j of [0, 1, 23, 24, 255, 256, 4_095]) assert.equal(rowEvidence(ok, j).position, j);
  });

  test("256 distinct inclusive lower cutoffs and 256 unsigned Headers: each cutoff reduced once, each body checked once", () => {
    const cutoffs = Array.from({ length: 256 }, (_, i) => [3, i, false] as const);
    const q = lab("author", AUTHOR_KEY_T, authorKey(K), null, cutoffs);
    const specs: BodySpec[] = Array.from({ length: 256 }, (_, i) => ({ authored: 1_000n + BigInt(i), pointers: [["x", tg.bool(true), null]] }));
    const bodies = specs.map((s) => unhex(bodyHex(s)));
    // Headers sort by authored time: every other field but ref is equal and authored comes first.
    const resp = response(AUTHOR_KEY_T, HEADER_T, specs.map((s, i) => row(authorKey(K), header(sha(bodies[i]!), s))));
    const meter = new ResponseWork();
    passed(q, covering(q, resp), resp, bodies, meter);
    assert.deepEqual([meter.cutoffs, meter.times, meter.rows, meter.decodes, meter.retained], [256, 256, 256, 256, 256]);
  });

  test("on paper: the node limit bounds Proof verifications per response at 9,361", () => {
    // A Proof response decodes under one 65,536-node allowance for its type and payload together.
    // Measure the nodes of 0, 1 and 2 rows: the type and Set cost a fixed amount, each row a fixed step.
    const nodes = (rows: string[]) => {
      const vw = new ValueWork();
      const resp = response(REF_KEY_T, PROOF_T, rows);
      const before = vw.typeNodes + vw.valueNodes;
      const r = passed(Q_PROOF_A, covering(Q_PROOF_A, resp), resp, [A], new ResponseWork(vw));
      assert.ok(r);
      return vw.typeNodes + vw.valueNodes - before;
    };
    const n0 = nodes([]);
    const n1 = nodes([row(refKey(a), proofRow(P, a, K))]);
    const n2 = nodes([row(refKey(a), proofRow(P, a, K)), row(refKey(a), proofRow(P2, a, K))]);
    const step = n2 - n1;
    assert.equal(n1 - n0, step);
    // The expected type is also built once from q (8 type nodes), outside the decode allowance.
    const typeNodes = 8;
    const fixedInDecode = n0 - typeNodes;
    assert.deepEqual([step, fixedInDecode], [7, 9]);
    // Each row is a record of key {ref} and value {proof, ref, signer}: 7 nodes. The decode holds
    // the 8 type nodes and the Set: 9. So at most ⌊(65,536 − 9) / 7⌋ = 9,361 rows, one verification
    // each. The octet ceiling allows more: each Proof row takes 292 octets, ⌊16,777,216 / 292⌋ ≫ 9,361.
    assert.equal(Math.floor((MAX_NODES - fixedInDecode) / step), 9_361);
    assert.equal(unhex(row(refKey(a), proofRow(P, a, K))).length, 292);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 7: named faults. Each test catches one named mutant and passes alone on the original.

describe("named faults", () => {
  const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);

  test("fault: accepting missing as empty", () => {
    assert.equal(outcome(Q_BODY_A, cover(Q_BODY_A, sha(E_HEADER)), null, []), "incomplete");
  });

  test("fault: ignoring q on an empty answer", () => {
    const qa = lab("incoming", INCOMING_T.rt, incomingKey({ role: "negates", target: tg.ref(a) }));
    const qb = lab("incoming", INCOMING_T.rt, incomingKey({ role: "negates", target: tg.ref(b) }));
    const empty = response(INCOMING_T.rt, POINTER_T, []);
    assert.equal(outcome(qb, covering(qa, empty), empty, []), "incomplete");
  });

  test("fault: relying on the digest without checking the attached key", () => {
    assert.equal(fresh(Q_BODY_A, response(REF_KEY_T, HEADER_T, [row(refKey(b), header(a, A_SPEC))]), [A, B]), "incomplete");
  });

  test("fault: checking a row only against its own attached key", () => {
    assert.equal(fresh(Q_BODY_A, response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]), [A, B]), "incomplete");
  });

  test("fault: taking a coverage body as a row witness", () => {
    const q7 = Q_AUTHOR_K;
    const s = wrap(K, OBSERVATION, observation(q7, J, "11", []));
    const d = response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(sha(s), { pointers: [[OBSERVATION, tg.bytes(CBOR, observation(q7, J, "11", [])), null]] }))]);
    const z = wrap(K, COVERAGE, receipt(q7, "02", sha(d)));
    const p = wrap(J, OBSERVATION, observation(q7, K, "12", [sha(z)]));
    assert.equal(outcome(q7, decided(q7, [entry(K, J, p), entry(J, K, s)], [p, z, s]), d, []), "incomplete");
  });

  test("fault: accepting a verified proof without its body in the component", () => {
    assert.equal(fresh(Q_PROOF_A, proofsOfA([P, K]), [B]), "incomplete");
  });

  test("fault: taking any matching position", () => {
    assert.equal(fresh(Q_PTR_B, response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer("c", 0, b, "to", tg.entity("41")))]), [B]), "incomplete");
  });

  test("fault: ignoring an omitted versus explicit context", () => {
    const key = incomingKey({ context: null, target: tg.entity("41") });
    const q = lab("incoming", INCOMING_T.ct, key);
    assert.equal(fresh(q, response(INCOMING_T.ct, POINTER_T, [row(key, pointer("c", 1, b, "to", tg.entity("41")))]), [B]), "incomplete");
  });

  test("fault: losing the External version", () => {
    const resp = response(LOCATION_KEY_T, POINTER_T, [row(locationKey(L, "at"), pointer(null, 0, o1, "observed", tg.ext("at", L, C2)))]);
    assert.equal(fresh(Q_LOCATION, resp, [O1]), "incomplete");
  });

  test("fault: checking validity on the target", () => {
    const NB = unhex(bodyHex({ pointers: [["negates", tg.ref(b), null]] }));
    const key = incomingKey({ role: "negates", target: tg.ref(b) });
    const q = lab("incoming", INCOMING_T.rt, key, 10n);
    const resp = response(INCOMING_T.rt, POINTER_T, [row(key, pointer(null, 0, sha(NB), "negates", tg.ref(b)))]);
    assert.equal(fresh(q, resp, [NB, B]), "ok");
  });

  test("fault: accepting a bad signature", () => {
    assert.equal(fresh(Q_PROOF_A, proofsOfA([P.slice(0, -2) + "07", K]), [A]), "incomplete");
  });

  test("fault: requiring the author as proof signer", () => {
    assert.equal(fresh(Q_PROOF_A, proofsOfA([C, J]), [A]), "ok");
  });

  test("fault: ignoring a conflict after a failed response", () => {
    const X = unhex(bodyHex({ pointers: [["y", tg.bool(false), null]] }));
    const label = (r: string) => (r === sha(X) ? a : r);
    assert.equal(symbolic(Q_BODY_A, covering(Q_BODY_A, H), null, [A, X], label), "identity-conflict");
  });

  test("fault: resetting fraction work before the response", () => {
    const spec: BodySpec = { pointers: [["x", tg.num(1n << 8184n, (1n << 8184n) + 1n), null]] };
    const body = unhex(bodyHex(spec));
    const r = sha(body);
    const q = lab("body", REF_KEY_T, refKey(r));
    const resp = response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, spec))]);
    assert.throws(() => checkResponse(request(q), covering(q, resp), unhex(resp), [body]), ExecutionLimit);
  });
});
