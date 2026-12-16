// Slice 3.20 (docs/alg2/3-20-demands.md): identity and inventory across a fixed sequence of
// already demanded requests (spec/alg2/04-coverage.md §4, 06 §§1–4, 01 §4, 02, 03 §§3–4, 05 §§3–4).
//
// Every body, request, typed response, receipt and observation below is assembled by a hand
// encoder written from 02 §1, 05 §§1–3 and 06 §§1–2, and every proof by a hand signer written from
// 02 §3 and 03 §§1–2 over node:crypto. Neither shares code with the witness. Each published length
// and hash of coverage §7 is checked against the hand bytes before the witness sees them. Each
// expected joint decision was derived by hand from 04 §4 and the brief before running the
// witness; the derivation is in the comment beside each case.

import assert from "node:assert/strict";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { inspectCoverage, isCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import {
  compareDemands,
  type Demand,
  DEMAND_LIMITS,
  demandAt,
  demandCount,
  Demands,
  DemandsWork,
  isDemands,
} from "../src/demands.ts";
import { runJoint as joint, type Joint } from "../src/internal/decisions.ts";
import type { Limits } from "../src/internal/totals.ts";
import { decodeRequest, type Request } from "../src/request.ts";
import { inspectResponse, isIndividualResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";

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

const tg = {
  bool: (b: boolean) => ar("00", b ? "f5" : "f4"),
  num: (n: bigint | number, d: bigint | number) => ar("01", int(n), int(d)),
  entity: (h: string) => ar("05", bs(h)),
  ref: (h: string) => ar("06", bs(h)),
  ext: (s: string, l: string, v: string) => ar("08", tx(s), tx(l), tx(v)),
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

// 05 §§1–3 types and payloads of the row records and the index keys.
const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
const opt = (t: string) => ar("0b", t);
const HEADER_T = rec(["author", "07"], ["authored", opt("04")], ["generation", "01"], ["lower", opt("04")],
  ["profile", "02"], ["ref", "06"], ["upper", opt("04")]);
const POINTER_T = rec(["context", opt("02")], ["position", "01"], ["ref", "06"], ["role", "02"], ["target", "0a"]);
const PROOF_T = rec(["proof", "03"], ["ref", "06"], ["signer", "07"]);
const REF_KEY_T = rec(["ref", "06"]);
const AUTHOR_KEY_T = rec(["author", "07"]);
const LOCATION_KEY_T = rec(["locator", "02"], ["scheme", "02"]);
const INCOMING_RT = rec(["role", "02"], ["target", "0a"]);
const INCOMING_CRT = rec(["context", opt("02")], ["role", "02"], ["target", "0a"]);
const optP = (x: string | null) => (x === null ? "80" : ar(x));
const ctxP = (c: string | null) => optP(c === null ? null : tx(c));
const timeP = (t: bigint | null | undefined) => optP(t === null || t === undefined ? null : int(t));
const refKey = (h: string) => ar(bs(h));
const authorKey = (k: string) => ar(bs(k));
const locationKey = (locator: string, scheme: string) => ar(tx(locator), tx(scheme));

const header = (ref: string, s: BodySpec) =>
  ar(bs(s.author ?? K), timeP(s.authored), ar("02", "01"), timeP(s.lower), tx("preview.1"), bs(ref), timeP(s.upper));
const pointer = (context: string | null, position: number, ref: string, role: string, target: string) =>
  ar(ctxP(context), ar(int(position), "01"), bs(ref), tx(role), target);
const proofRow = (proof: string, ref: string, signer: string) => ar(ar(tx(CBOR), bs(proof)), bs(ref), bs(signer));
const row = (key: string, value: string) => ar(key, value);
/** One standalone typed Set of {key, value} records (05 §3). */
const response = (keyT: string, valueT: string, rows: string[]) =>
  "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + ar("0d", rec(["key", keyT], ["value", valueT])) + ar(...rows);

type Cut = readonly [number, bigint | number, boolean];
/** A request (06 §1). */
const qHex = (source: string, revision: string, boundary: string, at: bigint | null, index: string, keyT: string,
  key: string, cutoffs: readonly Cut[] = []) =>
  ar(tx("rhizomatic.request"), "02", tx("preview.1"), bs(source), bs(revision), bs(boundary),
    ar(...cutoffs.map(([op, t, inc]) => ar(hd(0, op), int(t), inc ? "f5" : "f4"))), at === null ? NULL : int(at), tx(index),
    ar(keyT, key));
/** source 53, revision 01, boundary 50 and history unless varied. */
const lab = (index: string, keyT: string, key: string, cutoffs: readonly Cut[] = []) =>
  qHex("53", "01", "50", null, index, keyT, key, cutoffs);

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
  unhex(bodyHex({ author: by, pointers: [[role, ar("03", tx(CBOR), bs(inner)), null]] }));
const receipt = (q: string, qual: string, answer: string | null) => ar(q, qual, answer === null ? NULL : bs(answer));
const observation = (q: string, k: string, token: string, members: string[]) =>
  ar(q, bs(k), bs(token), ar(...members.map(bs)));

// ---------------------------------------------------------------------------------------------
// Fixtures: assertion-bytes A and B, proofs P and Q, receipts §§1–2, typed-bytes §3, coverage §7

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

// D: receipts §1 q (body at A), H (typed-bytes §3), C and O (receipts §2).
const QD = lab("body", REF_KEY_T, refKey(a));
const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const EMPTY_H = response(REF_KEY_T, HEADER_T, []);
const C = wrap(K, COVERAGE, receipt(QD, "02", sha(H)));
const O = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C)]));
const C_HEX = `88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
  315820d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f7
  07511af6f6f68183737268697a6f6d617469632e636f76657261676583037061
  70706c69636174696f6e2f63626f72587d838a727268697a6f6d617469632e72
  6571756573740269707265766965772e3141534101415080f664626f64798282
  0e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18
  a2f5e8f42c897c365026550258200582d3b9e6092bc8e7bb1fc696af8e6170e3
  367b36306db54fc4722bafbd7c7df6`;
const O_HEX = `88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
  3158203d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12a
  f4660cf6f6f68183767268697a6f6d617469632e6f62736572766174696f6e83
  03706170706c69636174696f6e2f63626f7258a1848a727268697a6f6d617469
  632e726571756573740269707265766965772e3141534101415080f664626f64
  7982820e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0
  b5ca18a2f5e8f42c897c365026555820d75a980182b10ab7d54bfed3c964073a
  0ee172f3daa62325af021a68f707511a4107815820cf2e0f4546a22b0768e015
  f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2f6`;

// V: the same question with index pointers.
const QV = lab("pointers", REF_KEY_T, refKey(a));
const U2 = wrap(K, COVERAGE, receipt(QV, "02", null));
const Y2 = wrap(J, OBSERVATION, observation(QV, K, "10", [sha(U2)]));
const U1 = wrap(K, COVERAGE, receipt(QV, "01", null));
const Y1 = wrap(J, OBSERVATION, observation(QV, K, "11", [sha(U1)]));
/** A's pointers response: A's actual pointer at 0. */
const PA = response(REF_KEY_T, POINTER_T, [row(refKey(a), pointer(null, 0, a, "x", tg.bool(true)))]);
// D's question as a probe under another binding: Ux and Yx.
const UX = wrap(K, COVERAGE, receipt(QD, "02", null));
const YX = wrap(J, OBSERVATION, observation(QD, K, "30", [sha(UX)]));

// A correct key on the wrong row.
const AJ_SPEC: BodySpec = { author: J, pointers: A_SPEC.pointers };
const AJ = unhex(bodyHex(AJ_SPEC));
const aj = sha(AJ);
const L = "at://did:web:lab.example.com/org.example.run/Run-1";
const C1 = "bafyreibrrinou563wmcwy3rrrcoumvz47duhzjo2hrldvlnk2umipc6e24";
const X_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", `${L}x`, C1), null]] };
const X = unhex(bodyHex(X_SPEC));
const x = sha(X);
const Q_AUTHOR_K = lab("author", AUTHOR_KEY_T, authorKey(K));
const R_AUTHOR = response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(aj, AJ_SPEC))]);
const Q_POINTERS_B = lab("pointers", REF_KEY_T, refKey(b));
const R_POINTERS = response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, 0, a, "x", tg.bool(true)))]);
const Q_LOCATION = lab("location", LOCATION_KEY_T, locationKey(L, "at"));
const R_LOCATION = response(LOCATION_KEY_T, POINTER_T,
  [row(locationKey(L, "at"), pointer(null, 0, x, "observed", tg.ext("at", `${L}x`, C1)))]);
const Q_PROOF_A = lab("proof", REF_KEY_T, refKey(a));
const R_PROOF = response(REF_KEY_T, PROOF_T, [row(refKey(a), proofRow(Q, b, K))]);

const request = (h: string): Request => {
  const r = decodeRequest(unhex(h));
  assert.ok(r.ok, "fixture request");
  return r.request;
};

// ---------------------------------------------------------------------------------------------
// Holdings, lookups and demands

interface Held { bodies: Uint8Array[]; proofs: Uint8Array[] }
/** A recording lookup over a fixed snapshot: each body at its Ref, each proof at the Ref in its slot. */
function holdings(bodies: Uint8Array[], proofs: Uint8Array[] = bodies.map(author)) {
  const held = new Map<string, Held>();
  const at = (r: string) => {
    let h = held.get(r);
    if (h === undefined) held.set(r, (h = { bodies: [], proofs: [] }));
    return h;
  };
  for (const body of bodies) at(sha(body)).bodies.push(body);
  for (const p of proofs) at(hex(p.subarray(69, 101))).proofs.push(p);
  const calls: string[] = [];
  const lookup: Lookup = (ref) => {
    const r = hex(ref);
    calls.push(r);
    const h = held.get(r);
    return h === undefined ? null : { bodies: [...h.bodies], proofs: [...h.proofs] };
  };
  return { lookup, calls, held };
}
type Holdings = ReturnType<typeof holdings>;

const pin = (issuer: string, observer: string, obs: Uint8Array | string | null): RosterEntry => ({
  issuer: unhex(issuer),
  pin: obs === null ? null : { observer: unhex(observer), observation: unhex(typeof obs === "string" ? obs : sha(obs)) },
});

interface Spec {
  readonly q: string;
  readonly roster: RosterEntry[];
  readonly h: Holdings;
}
const probe = (s: Spec): Demand => ({ mode: "probe", request: request(s.q), roster: s.roster, lookup: s.h.lookup });
const strict = (s: Spec, resp: string | null, candidates: Uint8Array[]): Demand => ({
  mode: "strict", request: request(s.q), roster: s.roster, lookup: s.h.lookup,
  response: resp === null ? null : unhex(resp), candidates,
});

let tokens = 0x100;
/** K's fresh receipt [q, qual, answer] observed by J under a fresh token, with its pin and holdings. */
function covered(q: string, qual: string, answer: string | null, extra: Uint8Array[] = []): Spec & { z: Uint8Array; o: Uint8Array } {
  const z = wrap(K, COVERAGE, receipt(q, qual, answer));
  const o = wrap(J, OBSERVATION, observation(q, K, (++tokens).toString(16).padStart(4, "0"), [sha(z)]));
  return { q, roster: [pin(K, J, o)], h: holdings([o, z, ...extra]), z, o };
}

/** D: strict, its own pin to O, O and C with author proofs, H and A. */
const dSpec = (bodies: Uint8Array[] = [O, C], proofs?: Uint8Array[]): Spec =>
  ({ q: QD, roster: [pin(K, J, O)], h: holdings(bodies, proofs ?? bodies.map(author)) });
const D = (resp: string | null = H, candidates: Uint8Array[] = [A], s: Spec = dSpec()) => strict(s, resp, candidates);
/** V: a probe of v, K observed by J through Y2 or Y1. */
const vSpec = (y: Uint8Array = Y2, bodies?: Uint8Array[], proofs?: Uint8Array[]): Spec => {
  const all = bodies ?? [y, y === Y2 ? U2 : U1];
  return { q: QV, roster: [pin(K, J, y)], h: holdings(all, proofs ?? all.map(author)) };
};
const V = (y: Uint8Array = Y2, s: Spec = vSpec(y)) => probe(s);

const outcome = (demands: Demand[], meter?: DemandsWork) => {
  const r = compareDemands(demands, meter);
  return r.ok ? "passed" : r.reason;
};
function passed(demands: Demand[], meter?: DemandsWork): Demands {
  const r = compareDemands(demands, meter);
  assert.ok(r.ok, `expected a passed comparison, got ${r.ok ? "" : r.reason}`);
  return r.demands;
}
/** Both demand orders give the same outcome. */
function both(demands: [Demand, Demand], expected: string) {
  assert.equal(outcome(demands), expected, "in order");
  assert.equal(outcome([demands[1], demands[0]]), expected, "reversed");
}
/** The joint comparison with the two named Refs identified at one symbolic address. */
const pair = (first: string, second: string) => (ref: Uint8Array) => (hex(ref) === second ? unhex(first) : new Uint8Array(ref));
function symbolic(demands: Demand[], first: string, second: string, meter = new DemandsWork()): Joint["outcome"] {
  return joint(demands, meter, pair(first, second)).outcome;
}
const summary = (r: Joint) => r.positions.map((p) => [
  p.mode,
  p.coverage.ok ? p.coverage.disposition : p.coverage.reason,
  p.response === null ? null : p.response.ok ? "valid" : p.response.reason,
]);

// ---------------------------------------------------------------------------------------------
// Evidence 1: coverage §7 derived independently

describe("coverage §7 fixtures", () => {
  test("D's q, H, C and O as published in receipts §§1–2 and typed-bytes §3", () => {
    assert.deepEqual([unhex(QD).length, sha(QD)], [89, "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b"]);
    assert.equal(hex(C), clean(C_HEX));
    assert.equal(hex(O), clean(O_HEX));
    assert.equal(sha(C), "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2");
    assert.equal(sha(O), "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d");
    assert.equal(sha(H), "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d");
    assert.equal(sha(EMPTY_H), "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948");
    assert.deepEqual([A.length, a], [78, "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655"]);
    assert.deepEqual([B.length, b], [89, "66c21fbb9063a8a18a406f9f546d392ebf10a2904658a5c0f19eab82b7cbbc36"]);
    assert.equal(P, hex(author(A)));
    assert.equal(Q, hex(author(B)));
  });

  test("all fourteen lengths and hashes of §7", () => {
    const table: [string, Uint8Array | string, number, string][] = [
      ["v", QV, 93, "4adaea22376c9a283625e2bae1dbab385d42f2f9081df3cb2549f9eaa41f9cf7"],
      ["U2", U2, 210, "5a7393e654a1ecb5dabd0e31755798caf87856787a0405f939bee0bc21e76cce"],
      ["Y2", Y2, 282, "6131253be1ac703d185212bea17ce03e34085f7e922447703bc51d05c5ded7e9"],
      ["U1", U1, 210, "ef15430398a1b93e92b763d7aee687dab1483c46498e463fcabf16febd643c34"],
      ["Y1", Y1, 282, "9125b9a84bbf9fe91ac4121c83f83759f8d1142a66fe2e59dbe4bd10dab187c7"],
      ["A's pointers response", PA, 184, "eb2b14e73c11aa4efa17ac76f3766ce22fc14aeb67657bf4c86e4119781513ae"],
      ["Ux", UX, 206, "33f26a74d6408cd188aac066ed86166c7e17275289129d86cd1b7ee4a1913d19"],
      ["Yx", YX, 278, "1afce2cd7b6032f935622b6d8570f5835b5eb67021e82f0961dc2c4dbb778f3f"],
      ["AJ", AJ, 78, "4b44cb244b5316e94b88b6c609f3a04f4c455d18b119676016e0ebdae0af2707"],
      ["author response", R_AUTHOR, 254, "e868e1705b3d70e83f428db6c8b4a8127a7e56f24867a24ab3f417d819308695"],
      ["pointers response", R_POINTERS, 184, "19c00f1b4d29561fb36e4966c5056616f0a201d8fe1bd09dcbeff0b81985e873"],
      ["X", X, 201, "3d647d56159a37b785945b105125ad39ccb78e5a67c3552911351f93cca53a1a"],
      ["location response", R_LOCATION, 341, "4c0be0d2ed9b7c48c8486398ec06bb515da5b212afdb8308d3d90866a3513798"],
      ["proof response", R_PROOF, 374, "665bf8972f3142f9050b009f0f43f902bc32c3affa3edab4b687439fff04b0dd"],
    ];
    for (const [name, item, octets, digest] of table) {
      const bytes = typeof item === "string" ? unhex(item) : item;
      assert.deepEqual([bytes.length, sha(bytes)], [octets, digest], name);
    }
  });
});

describe("coverage §7 one inventory, two questions", () => {
  test("D and V under Y2 pass in both orders: H and A through D, U2 through the probe; the counts", () => {
    // Derivation: D is complete with qualification 2 committing to H, and H's one row is A's
    // Header. V's only issuer K reports [v, 2, null]: unavailable with qualification 2. Both
    // share source 53, revision 01, boundary 50: one inventory, 2 = 2. No body repeats an
    // address. Work: D looks up O and C, V looks up Y2 and U2 (4 lookups, 4 author
    // verifications; H is a body row, so no proof row). Addresses O, C, A, Y2, U2 (5).
    // Candidates: O, its proof, C, its proof, A, Y2, its proof, U2, its proof (9). Octets:
    // 89 + 93 (both q) + 278 + 167 + 239 + 167 (D's coverage) + 251 (H) + 78 (A)
    // + 282 + 167 + 210 + 167 (V's coverage) = 2,188.
    assert.equal(89 + 93 + 278 + 167 + 239 + 167 + 251 + 78 + 282 + 167 + 210 + 167, 2_188);
    for (const order of [[0, 1], [1, 0]] as const) {
      const meter = new DemandsWork();
      const demands = [D(), V()];
      const result = passed([demands[order[0]]!, demands[order[1]]!], meter);
      assert.deepEqual(
        [meter.demands, meter.inventories, meter.lookups, meter.verifications, meter.addresses, meter.candidates, meter.octets],
        [2, 1, 4, 4, 5, 9, 2_188],
      );
      assert.equal(demandCount(result), 2);
      const d = demandAt(result, order[0]);
      const v = demandAt(result, order[1]);
      assert.equal(d.mode, "strict");
      assert.equal(v.mode, "probe");
      assert.ok(d.mode === "strict");
      const rf = inspectResponse(d.response);
      assert.equal(hex(rf.bytes), clean(H));
      assert.equal(hex(rowEvidence(d.response, 0).body), hex(A));
      assert.equal(inspectCoverage(d.coverage).disposition, "complete");
      const vf = inspectCoverage(v.coverage);
      assert.deepEqual([vf.disposition, vf.qualification, vf.digest], ["unavailable", 2, null]);
      assert.equal(hex(vf.issuers[0]!.receipt!.bytes), hex(U2));
      // The probe takes no pointer rows even though A is present: no response, no row.
      assert.equal(Object.hasOwn(v, "response"), false);
    }
  });

  test("V under Y1 alone establishes unavailability; with D it is incomplete in both orders", () => {
    assert.equal(outcome([V(Y1)]), "passed");
    both([D(), V(Y1)], "incomplete");
  });

  test("inventory variations of V under Y1 (vectors table), in both orders", () => {
    // Each row is derived by hand: the same (source, revision, boundary) as D with qualification
    // 1 against D's 2 is incomplete; any other inventory has no partner and passes.
    const v1 = (q: string) => probe(covered(q, "01", null));
    both([probe(dSpec()), V(Y1)], "incomplete"); // also make D a probe
    both([D(), v1(lab("pointers", REF_KEY_T, refKey(b)))], "incomplete"); // V at the Ref of B
    both([D(), v1(lab("pointers", REF_KEY_T, refKey(a), [[3, 0, false]]))], "incomplete"); // cutoff
    both([D(), v1(qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a)))], "passed"); // source
    both([D(), v1(qHex("53", "02", "50", null, "pointers", REF_KEY_T, refKey(a)))], "passed"); // revision
    both([D(), v1(qHex("53", "01", "51", null, "pointers", REF_KEY_T, refKey(a)))], "passed"); // boundary
  });

  test("equal concatenations of raw coordinates are different inventories: 53|0102 and 5301|02 pass", () => {
    const qd = qHex("53", "0102", "50", null, "body", REF_KEY_T, refKey(a));
    const dd = strict(covered(qd, "02", sha(H)), H, [A]);
    const vv = probe(covered(qHex("5301", "02", "50", null, "pointers", REF_KEY_T, refKey(a)), "01", null));
    both([dd, vv], "passed");
  });

  test("V strict with a complete receipt for A's pointer at 0: qualification 2 passes, 1 is incomplete", () => {
    const vs = (qual: string) => strict(covered(QV, qual, sha(PA)), PA, [A]);
    both([D(), vs("02")], "passed");
    both([D(), vs("01")], "incomplete");
    // The rows of both are right: each passes alone.
    assert.equal(outcome([vs("01")]), "passed");
  });

  test("D's question again as a probe under another binding: complete and unavailable both kept", () => {
    // Same q, independent pins (O and Yx): D complete, the probe unavailable, both qualification 2.
    const px = { q: QD, roster: [pin(K, J, YX)], h: holdings([YX, UX]) };
    const meter = new DemandsWork();
    const result = passed([D(), probe(px)], meter);
    const [dp, pp] = [demandAt(result, 0), demandAt(result, 1)];
    assert.equal(inspectCoverage(dp.coverage).disposition, "complete");
    assert.equal(inspectCoverage(pp.coverage).disposition, "unavailable");
    assert.equal(hex(inspectCoverage(pp.coverage).issuers[0]!.observation.bytes), hex(YX));
    assert.equal(meter.lookups, 4); // no reuse across positions, even for equal q
    // Only the probe's receipt changes to qualification 1, with fresh evidence: incomplete.
    both([D(), probe(covered(QD, "01", null))], "incomplete");
  });

  test("the probe commits to the empty answer E: both complete, each digest kept", () => {
    const pe = covered(QD, "02", sha(EMPTY_H));
    const result = passed([D(), probe(pe)]);
    assert.equal(hex(inspectCoverage(demandAt(result, 0).coverage).digest!), sha(H));
    assert.equal(hex(inspectCoverage(demandAt(result, 1).coverage).digest!), sha(EMPTY_H));
  });

  test("a complete probe with qualification 0 at another key against 1 and against 2", () => {
    const q0 = lab("body", REF_KEY_T, refKey(b));
    const p0 = probe(covered(q0, "00", sha(response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]))));
    assert.equal(outcome([p0]), "passed");
    both([p0, V(Y1)], "incomplete"); // 0 against 1
    both([p0, D()], "incomplete"); // 0 against 2
  });

  test("an unrelated inventory between two disagreeing demands", () => {
    const other = probe(covered(qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a)), "01", null));
    const meter = new DemandsWork();
    assert.equal(outcome([D(), other, V(Y1)], meter), "incomplete");
    assert.equal(meter.inventories, 2);
    assert.equal(outcome([D(), other]), "passed");
  });

  test("the internal step keeps every individual result on a semantic refusal; the public call only the reason", () => {
    // D with V under Y1: D's row leads to A; V's Coverage is unavailable with qualification 1.
    const r1 = joint([D(), V(Y1)], new DemandsWork());
    assert.equal(r1.outcome, "incomplete");
    assert.deepEqual(summary(r1), [["strict", "complete", "valid"], ["probe", "unavailable", null]]);
    const d1 = r1.positions[0]!;
    assert.ok(d1.response !== null && d1.response.ok);
    assert.equal(hex(rowEvidence(d1.response.response, 0).ref), a);
    const v1 = r1.positions[1]!;
    assert.ok(v1.coverage.ok && v1.coverage.coverage !== null);
    assert.equal(inspectCoverage(v1.coverage.coverage).qualification, 1);
    assert.deepEqual(compareDemands([D(), V(Y1)]), { ok: false, reason: "incomplete" });

    // D with V lacking J's proof on Y2: D's row is kept and V's coverage failed.
    const noJ = () => V(Y2, vSpec(Y2, [Y2, U2], [author(U2)]));
    const r2 = joint([D(), noJ()], new DemandsWork());
    assert.deepEqual(summary(r2), [["strict", "complete", "valid"], ["probe", "incomplete", null]]);
    assert.deepEqual(compareDemands([D(), noJ()]), { ok: false, reason: "incomplete" });

    // D without H keeps D's Coverage and marks its response failed, beside V's success.
    const r3 = joint([D(null), V()], new DemandsWork());
    assert.deepEqual(summary(r3), [["strict", "complete", "incomplete"], ["probe", "unavailable", null]]);
    const d3 = r3.positions[0]!;
    assert.ok(d3.coverage.ok && isCoverage(d3.coverage.coverage));
    assert.deepEqual(compareDemands([D(null), V()]), { ok: false, reason: "incomplete" });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: how far does a conflict travel?

describe("coverage §7 how far a conflict travels", () => {
  // Each derivation: the pair conflicts only if both bodies were encountered, that is accepted at
  // a demanded coverage address the traversal reached, or accepted as a strict candidate.
  // The last column is the original outcome without the collision.
  const cases: [string, () => [Demand, Demand], string, string, string, string][] = [
    ["none", () => [D(), V()], a, sha(U2), "identity-conflict", "passed"],
    // Y2 is reached but unauthenticated, so its list is never followed: U2 never encountered.
    ["omit J's proof on Y2 (A, U2)", () => [D(), V(Y2, vSpec(Y2, [Y2, U2], [author(U2)]))], a, sha(U2), "incomplete", "incomplete"],
    ["omit J's proof on Y2 (A, Y2)", () => [D(), V(Y2, vSpec(Y2, [Y2, U2], [author(U2)]))], a, sha(Y2), "identity-conflict", "incomplete"],
    ["omit K's proof on U2", () => [D(), V(Y2, vSpec(Y2, [Y2, U2], [author(Y2)]))], a, sha(U2), "identity-conflict", "incomplete"],
    // B fails the expected address check at U2's lookup: never encountered.
    ["B alone at the lookup for U2", () => {
      const s = vSpec(Y2, [Y2], [author(Y2)]);
      s.h.held.set(sha(U2), { bodies: [B], proofs: [] });
      return [D(), V(Y2, s)];
    }, a, b, "incomplete", "incomplete"],
    // B is an ordinary assertion at the demanded address: encountered, not an observation.
    ["B pinned in place of Y2", () => [D(), probe({ q: QV, roster: [pin(K, J, B)], h: holdings([B]) })], a, b, "identity-conflict", "incomplete"],
    ["omit H, still supply A", () => [D(null), V()], a, sha(Y2), "identity-conflict", "incomplete"],
    ["H replaced by the typed empty set", () => [D(EMPTY_H), V()], a, sha(Y2), "identity-conflict", "incomplete"],
    ["D's pin removed, A supplied", () => [strict({ q: QD, roster: [pin(K, J, null)], h: holdings([O, C]) }, H, [A]), V()], a, sha(U2), "identity-conflict", "incomplete"],
    // A key naming A supplies no body.
    ["D's pin kept, O and A withheld", () => [D(H, [], dSpec([C])), V()], a, sha(U2), "incomplete", "incomplete"],
    ["D as a probe", () => [probe(dSpec()), V()], sha(C), sha(U2), "identity-conflict", "passed"],
    ["Y1 in place of Y2", () => [D(), V(Y1)], sha(O), sha(U1), "identity-conflict", "incomplete"],
  ];
  for (const [name, make, first, second, expected, original] of cases) {
    test(`${name}: ${expected}, in both orders`, () => {
      const [d, v] = make();
      assert.equal(symbolic([d, v], first, second), expected);
      const [d2, v2] = make();
      assert.equal(symbolic([v2, d2], first, second), expected);
      // Without the collision the original outcome stands, in both orders.
      const [d3, v3] = make();
      assert.equal(outcome([d3, v3]), original);
      const [d4, v4] = make();
      assert.equal(outcome([v4, d4]), original);
    });
  }

  test("exact reached addresses: Y2 without J's proof is never followed; withheld O stops D", () => {
    const s = vSpec(Y2, [Y2, U2], [author(U2)]);
    const ds = dSpec([C]);
    joint([D(H, [], ds), V(Y2, s)], new DemandsWork(), pair(a, sha(U2)));
    assert.deepEqual(s.h.calls, [sha(Y2)]);
    assert.deepEqual(ds.h.calls, [sha(O)]);
    const full = vSpec();
    const dfull = dSpec();
    joint([D(H, [A], dfull), V(Y2, full)], new DemandsWork(), pair(a, sha(U2)));
    assert.deepEqual([dfull.h.calls, full.h.calls], [[sha(O), sha(C)], [sha(Y2), sha(U2)]]);
    // B offered at U2's lookup is reached there and refused; B pinned is the only lookup.
    const bAtU2 = vSpec(Y2, [Y2], [author(Y2)]);
    bAtU2.h.held.set(sha(U2), { bodies: [B], proofs: [] });
    joint([D(), V(Y2, bAtU2)], new DemandsWork(), pair(a, b));
    assert.deepEqual(bAtU2.h.calls, [sha(Y2), sha(U2)]);
    const pinned = holdings([B]);
    joint([D(), probe({ q: QV, roster: [pin(K, J, B)], h: pinned })], new DemandsWork(), pair(a, b));
    assert.deepEqual(pinned.calls, [b]);
  });

  test("within one demand: K's proof on C omitted; pin removed; pin removed with A and B", () => {
    assert.equal(symbolic([D(H, [A], dSpec([O, C], [author(O)]))], a, sha(C)), "identity-conflict");
    const noPin = (cands: Uint8Array[]) => strict({ q: QD, roster: [pin(K, J, null)], h: holdings([O, C]) }, H, cands);
    assert.equal(symbolic([noPin([A])], a, sha(C)), "incomplete");
    assert.equal(symbolic([noPin([A, B])], a, b), "identity-conflict");
    assert.equal(symbolic([noPin([B, A])], a, b), "identity-conflict");
  });

  // Two strict demands: D and the partial pointers answer for B in source 54.
  const QB54 = qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(b));
  const PARTIAL = response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, 0, b, "x", tg.num(-3, 5)))]);
  test("two strict demands, A and B identified: conflict, even with both responses or both pins missing", () => {
    assert.deepEqual([unhex(PARTIAL).length, sha(PARTIAL)], [185, "8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff"]);
    const sb = () => covered(QB54, "02", sha(PARTIAL));
    assert.equal(outcome([D(), strict(sb(), PARTIAL, [B])]), "passed");
    assert.equal(symbolic([D(), strict(sb(), PARTIAL, [B])], a, b), "identity-conflict");
    assert.equal(symbolic([D(null), strict(sb(), null, [B])], a, b), "identity-conflict");
    const unpinned = (s: Spec): Spec => ({ ...s, roster: [pin(K, J, null)] });
    assert.equal(symbolic([D(H, [A], unpinned(dSpec())), strict(unpinned(sb()), PARTIAL, [B])], a, b), "identity-conflict");
    // A covered empty response for an absent body, B still supplied as unused evidence.
    const qx = qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(x));
    const empty = response(REF_KEY_T, POINTER_T, []);
    const se = () => strict(covered(qx, "02", sha(empty)), empty, [B]);
    assert.equal(symbolic([D(), se()], a, b), "identity-conflict");
    const result = passed([D(), se()]);
    const s1 = demandAt(result, 1);
    assert.ok(s1.mode === "strict");
    assert.equal(inspectResponse(s1.response).rows, 0); // the unused B adds no row
  });

  test("a proof request for A holding A only for D is incomplete; supplying A for both passes", () => {
    const qp = qHex("54", "01", "50", null, "proof", REF_KEY_T, refKey(a));
    const rp = response(REF_KEY_T, PROOF_T, [row(refKey(a), proofRow(P, a, K))]);
    assert.deepEqual([unhex(rp).length, sha(rp)], [374, "e554e4435c5769968028771ef50777f30bc8d94cb3a7c76c046967d013ab9b18"]);
    const sp = (cands: Uint8Array[]) => strict(covered(qp, "02", sha(rp)), rp, cands);
    both([D(), sp([])], "incomplete");
    const r = joint([D(), sp([])], new DemandsWork());
    assert.deepEqual(summary(r), [["strict", "complete", "valid"], ["strict", "complete", "incomplete"]]);
    both([D(), sp([A])], "passed");
  });

  test("three demands: an early inventory disagreement and a later collision", () => {
    const later = () => covered(qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a)), "02", null);
    const s = later();
    assert.equal(outcome([D(), V(Y1), probe(s)]), "incomplete");
    const s2 = later();
    assert.equal(symbolic([D(), V(Y1), probe(s2)], a, sha(s2.z)), "identity-conflict");
  });

  test("a conflict inside one lookup wins through the 3.18 seam, in both arrival orders", () => {
    // U1 and U2 delivered together at U2's address, filed there by the traversal seam: two
    // unequal accepted bodies at one address inside one lookup. V refuses identity-conflict.
    for (const bodies of [[U2, U1], [U1, U2]]) {
      const s = vSpec(Y2, [Y2], [author(Y2)]);
      s.h.held.set(sha(U2), { bodies, proofs: [author(U2)] });
      const seam = { position: 1, label: (ref: Uint8Array) => (hex(ref) === sha(U1) ? unhex(sha(U2)) : new Uint8Array(ref)) };
      const r = joint([D(), V(Y2, s)], new DemandsWork(), null, DEMAND_LIMITS, seam);
      assert.equal(r.outcome, "identity-conflict");
      assert.deepEqual(r.positions, []);
    }
  });

  test("an out-of-time strict candidate is still encountered", () => {
    // Body at B with a cutoff (> 0) excluding B's authored −1, committed to the empty answer.
    const qb = lab("body", REF_KEY_T, refKey(b), [[4, 0, false]]);
    const sb = () => strict(covered(qb, "02", sha(EMPTY_H)), EMPTY_H, [B]);
    assert.equal(outcome([D(), V(), sb()]), "passed");
    assert.equal(symbolic([D(), V(), sb()], b, sha(U2)), "identity-conflict");
  });

  test("a symbolic comparison never returns joint or individual handles", () => {
    const r = joint([D(), V()], new DemandsWork(), pair(a, sha(U2)));
    assert.equal(r.outcome, "identity-conflict");
    assert.equal(Object.hasOwn(r, "demands"), false);
    assert.deepEqual(r.positions, []);
    const control = joint([D(), V()], new DemandsWork(), (ref) => ref);
    assert.deepEqual(control, { outcome: "passed", positions: [] });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: the 21 Withdraw demands together

describe("all 21 Withdraw demands together", () => {
  const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
  const withdrawal = readFileSync(new URL("handoff/withdrawal.cbor", VECTORS));
  function members(bytes: Uint8Array): Uint8Array[] {
    const lead = unhex("84" + tx("rhizomatic.file") + "02" + tx("preview.1"));
    assert.equal(hex(bytes.subarray(0, lead.length)), hex(lead));
    let at = lead.length;
    const head = (major: number): number => {
      assert.equal(bytes[at]! >> 5, major);
      const ai = bytes[at]! & 0x1f;
      at += 1;
      if (ai < 24) return ai;
      let n = 0;
      for (let i = 0; i < 1 << (ai - 24); i += 1) n = n * 256 + bytes[at++]!;
      return n;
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
  const observations = new Map<string, Uint8Array>();
  const receipts = new Map<string, Uint8Array>();
  for (const body of all) {
    const h = hex(body);
    if (h.startsWith(prefix(J, OBSERVATION))) {
      const inner = h.slice(prefix(J, OBSERVATION).length + 4, -2);
      observations.set(inner.slice(2, -2 * 71), body);
    } else if (h.startsWith(prefix(K, COVERAGE))) receipts.set(sha(body), body);
  }
  const evaluation = all.find((body) => sha(body) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492")!;
  const tail = evaluation.subarray(evaluation.length - (2 + 42 * 169));
  const proofs = new Map<string, Uint8Array>();
  for (let i = 0; i < 42; i += 1) {
    const p = tail.subarray(2 + i * 169 + 2, 2 + (i + 1) * 169);
    proofs.set(hex(p.subarray(69, 101)), p);
  }

  // The handoff bodies (handoff §1) and the 21 questions (receipts §4) in table order.
  const L1 = "at://did:web:lab.example.com/org.example.run/Run-1";
  const O1_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L1, C1), null], ["elapsedMs", tg.num(1000, 1), null]] };
  const O1 = unhex(bodyHex(O1_SPEC));
  const o1 = sha(O1);
  const O1_PROOF = hex(author(O1));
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
  const src = { R: "52", E: "45", M: "4d", A: "41" } as const;
  type Comp = keyof typeof src;
  const q = (c: Comp, index: string, keyT: string, key: string) => qHex(src[c], c === "M" ? "02" : "01", "01", null, index, keyT, key);
  const inc = (role: string, t: string) => ar(ctxP(null), tx(role), tg.ref(t));
  const neg = (t: string) => ar(tx("negates"), tg.ref(t));
  const hr = (r: string, s: BodySpec) => row(refKey(r), header(r, s));
  const pr = (r: string, p: string, signer: string) => row(refKey(r), proofRow(p, r, signer));
  const NEG_EMPTY = response(INCOMING_RT, POINTER_T, []);
  const PROOF_EMPTY = response(REF_KEY_T, PROOF_T, []);
  const [pa, pb, pn] = [author(MA), author(MB), author(N)].map(hex) as [string, string, string];
  const QS: { q: string; resp: string; witnesses: Uint8Array[] }[] = [
    { q: q("R", "body", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, HEADER_T, [hr(o1, O1_SPEC)]), witnesses: [O1] },
    { q: q("R", "proof", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, PROOF_T, [pr(o1, O1_PROOF, K)]), witnesses: [O1] },
    { q: q("R", "pointers", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, POINTER_T, [
      row(refKey(o1), pointer(null, 0, o1, "observed", tg.ext("at", L1, C1))),
      row(refKey(o1), pointer(null, 1, o1, "elapsedMs", tg.num(1000, 1)))]), witnesses: [O1] },
    { q: q("E", "pointers", REF_KEY_T, refKey(e)), resp: response(REF_KEY_T, POINTER_T, [row(refKey(e), pointer(null, 0, e, "limitSeconds", tg.num(4, 5)))]), witnesses: [E] },
    { q: q("M", "incoming", INCOMING_CRT, inc("measurement", o1)), resp: response(INCOMING_CRT, POINTER_T, [
      row(inc("measurement", o1), pointer(null, 0, mb, "measurement", tg.ref(o1))),
      row(inc("measurement", o1), pointer(null, 0, ma, "measurement", tg.ref(o1)))]), witnesses: [MA, MB] },
    { q: q("M", "incoming", INCOMING_CRT, inc("budget", e)), resp: response(INCOMING_CRT, POINTER_T, [
      row(inc("budget", e), pointer(null, 1, mb, "budget", tg.ref(e))),
      row(inc("budget", e), pointer(null, 1, ma, "budget", tg.ref(e)))]), witnesses: [MA, MB] },
    { q: q("M", "body", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, HEADER_T, [hr(ma, MA_SPEC)]), witnesses: [MA] },
    { q: q("M", "proof", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, PROOF_T, [pr(ma, pa, J)]), witnesses: [MA] },
    { q: q("M", "body", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, HEADER_T, [hr(mb, MB_SPEC)]), witnesses: [MB] },
    { q: q("M", "proof", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, PROOF_T, [pr(mb, pb, J)]), witnesses: [MB] },
    { q: q("M", "body", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, HEADER_T, [hr(n, N_SPEC)]), witnesses: [N] },
    { q: q("M", "proof", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, PROOF_T, [pr(n, pn, J)]), witnesses: [N] },
    { q: q("M", "incoming", INCOMING_RT, neg(ma)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("M", "incoming", INCOMING_RT, neg(mb)), resp: response(INCOMING_RT, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]), witnesses: [N] },
    { q: q("M", "incoming", INCOMING_RT, neg(n)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_RT, neg(ma)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_RT, neg(mb)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_RT, neg(n)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(mb)), resp: EMPTY_H, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(n)), resp: EMPTY_H, witnesses: [] },
    { q: q("A", "proof", REF_KEY_T, refKey(n)), resp: PROOF_EMPTY, witnesses: [] },
  ];
  /** The stipulated coverage of question i: its file observation, its receipt and both proofs. */
  function demand(i: number, mode: "probe" | "strict" = "strict", withhold: "response" | "observation-proof" | null = null): Demand {
    const x = QS[i]!;
    const o = observations.get(x.q)!;
    const rc = receipts.get(hex(o.subarray(o.length - 33, o.length - 1)))!;
    const held = new Map([[sha(o), o], [sha(rc), rc]]);
    const lookup: Lookup = (ref) => {
      const body = held.get(hex(ref));
      if (body === undefined) return null;
      const omit = withhold === "observation-proof" && body === o;
      return { bodies: [body], proofs: omit ? [] : [proofs.get(hex(ref))!] };
    };
    const base = { request: request(x.q), roster: [pin(K, J, o)], lookup };
    if (mode === "probe") return { mode, ...base };
    return { mode, ...base, response: withhold === "response" ? null : unhex(x.resp), candidates: x.witnesses };
  }
  const table = () => QS.map((_, i) => demand(i));

  test("transcription: 21 hand questions and the file's coverage; the octet total by hand", () => {
    // Octets by hand: the 21 q, 18,339 of coverage (receipts §6), 5,032 of responses (coverage §6)
    // and 15 supporting body deliveries: O1 three times, E, a and b twice each in 4 and 5 and once
    // each in 6–9, n three times.
    assert.equal(o1, "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827");
    const qOctets = QS.reduce((s, y) => s + unhex(y.q).length, 0);
    const deliveries = QS.flatMap((y) => y.witnesses);
    assert.equal(deliveries.length, 15);
    const bodyOctets = deliveries.reduce((s, w) => s + w.length, 0);
    const respOctets = QS.reduce((s, y) => s + unhex(y.resp).length, 0);
    assert.equal(respOctets, 5_032);
    assert.equal(qOctets + 18_339 + respOctets + bodyOctets, 27_993);
    for (const y of QS) assert.ok(observations.has(y.q));
  });

  test("table order and reversed: 16 rows, 15 deliveries, five supporting bodies, 47 addresses, four inventories", () => {
    for (const reversed of [false, true]) {
      const demands = table();
      if (reversed) demands.reverse();
      const meter = new DemandsWork();
      const result = passed(demands, meter);
      let rows = 0;
      const supporting = new Set<string>();
      for (let i = 0; i < demandCount(result); i += 1) {
        const entry = demandAt(result, i);
        assert.ok(entry.mode === "strict");
        const f = inspectResponse(entry.response);
        rows += f.rows;
        for (const body of f.bodies) supporting.add(hex(body.ref));
      }
      assert.deepEqual([rows, meter.response.candidates, supporting.size], [16, 15, 5]);
      assert.deepEqual(
        [meter.addresses, meter.inventories, meter.lookups, meter.verifications, meter.octets],
        [47, 4, 42, 46, 27_993],
      );
    }
  });

  test("withhold just response 17: incomplete though coverage succeeds; as a probe it passes", () => {
    const demands = table();
    demands[17] = demand(17, "strict", "response");
    const r = joint(demands, new DemandsWork());
    assert.equal(r.outcome, "incomplete");
    assert.deepEqual(summary(r)[17], ["strict", "complete", "incomplete"]);
    demands[17] = demand(17, "probe");
    assert.equal(outcome(demands), "passed");
  });

  test("withhold 17's observation proof: incomplete even as a probe, later lookups kept", () => {
    const demands = table();
    demands[17] = demand(17, "probe", "observation-proof");
    const meter = new DemandsWork();
    assert.equal(outcome(demands, meter), "incomplete");
    // Only 17's receipt is never reached: 41 lookups, 18–20 included.
    assert.equal(meter.lookups, 41);
    const r = joint(demands, new DemandsWork());
    assert.deepEqual(summary(r).slice(17), [
      ["probe", "incomplete", null], ["strict", "complete", "valid"], ["strict", "complete", "valid"], ["strict", "complete", "valid"],
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: correct keys on wrong rows, repeated q, ownership and host failures

describe("a correct key on the wrong row", () => {
  // Each response is individually invalid: the attached key is the requested key, but the row's
  // own value answers another key. Controls under the matching request pass.
  const cases: [string, string, string, Uint8Array[], string, string][] = [
    ["author K returns AJ's Header", Q_AUTHOR_K, R_AUTHOR, [A, B, AJ],
      lab("author", AUTHOR_KEY_T, authorKey(J)), response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(J), header(aj, AJ_SPEC))])],
    ["pointers at B returns A's pointer", Q_POINTERS_B, R_POINTERS, [A, B], QV, PA],
    ["location (at, L) returns X's pointer", Q_LOCATION, R_LOCATION, [A, B, X],
      lab("location", LOCATION_KEY_T, locationKey(`${L}x`, "at")),
      response(LOCATION_KEY_T, POINTER_T, [row(locationKey(`${L}x`, "at"), pointer(null, 0, x, "observed", tg.ext("at", `${L}x`, C1)))])],
    ["proof at A returns Q", Q_PROOF_A, R_PROOF, [A, B],
      lab("proof", REF_KEY_T, refKey(b)), response(REF_KEY_T, PROOF_T, [row(refKey(b), proofRow(Q, b, K))])],
  ];
  for (const [name, q, resp, cands, control, controlResp] of cases) {
    test(`${name}: incomplete; the matching request passes`, () => {
      const r = joint([strict(covered(q, "02", sha(resp)), resp, cands)], new DemandsWork());
      assert.deepEqual(summary(r), [["strict", "complete", "incomplete"]]);
      assert.equal(r.outcome, "incomplete");
      assert.equal(outcome([strict(covered(control, "02", sha(controlResp)), controlResp, cands)]), "passed");
    });
  }
});

describe("repeated q with separate trust inputs (receipts §6)", () => {
  const N_REF = "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a";
  const QA = qHex("41", "01", "01", null, "incoming", INCOMING_RT, ar(tx("negates"), tg.ref(N_REF)));
  const DE = "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768";
  const Z = wrap(K, COVERAGE, receipt(QA, "01", DE));
  const PP = wrap(J, OBSERVATION, observation(QA, K, "01", [sha(Z)]));
  const SJ = wrap(K, OBSERVATION, observation(QA, J, "11", []));

  test("P alone and P with SJ: both pass and keep both rosters", () => {
    assert.equal(sha(SJ), "ed82b9b76d454eba08db087026baca9793bd903fcf1fcd55a3291b1213d060aa");
    const one = probe({ q: QA, roster: [pin(K, J, PP)], h: holdings([PP, Z]) });
    const two = probe({ q: QA, roster: [pin(K, J, PP), pin(J, K, SJ)], h: holdings([PP, Z, SJ]) });
    const result = passed([one, two]);
    const issuers = [0, 1].map((i) => inspectCoverage(demandAt(result, i).coverage).issuers.map((y) => hex(y.issuer)));
    assert.deepEqual(issuers, [[K], [J, K]]);
  });

  test("Z's proof withheld from one delivery: the other delivery cannot repair it", () => {
    const missing = probe({ q: QA, roster: [pin(K, J, PP)], h: holdings([PP, Z], [author(PP)]) });
    const full = probe({ q: QA, roster: [pin(K, J, PP)], h: holdings([PP, Z]) });
    const r = joint([full, missing], new DemandsWork());
    assert.deepEqual(summary(r), [["probe", "complete", null], ["probe", "incomplete", null]]);
    assert.equal(outcome([missing, probe({ q: QA, roster: [pin(K, J, PP)], h: holdings([PP, Z]) })]), "incomplete");
  });
});

describe("ownership, handles and host failures", () => {
  test("zero demands pass with zero results and no lookups", () => {
    const meter = new DemandsWork();
    const result = passed([], meter);
    assert.equal(demandCount(result), 0);
    assert.deepEqual([meter.demands, meter.lookups, meter.octets], [0, 0, 0]);
    assert.throws(() => demandAt(result, 0), RangeError);
  });

  test("poisoned strict getters on a probe are never read", () => {
    const s = vSpec();
    const poisoned = {
      mode: "probe", request: request(QV), roster: s.roster, lookup: s.h.lookup,
      get response(): never { throw new Error("read a probe's response"); },
      get candidates(): never { throw new Error("read a probe's candidates"); },
    } as unknown as Demand;
    assert.equal(outcome([D(), poisoned]), "passed");
  });

  test("each slot and field is read once, the whole input before any lookup", () => {
    const reads = new Map<string, number>();
    let lookups = 0;
    const watch = <T extends object>(target: T, path: string): T => new Proxy(target, {
      get(t, k, r) {
        const key = `${path}.${String(k)}`;
        if (typeof k === "string") reads.set(key, (reads.get(key) ?? 0) + 1);
        const v = Reflect.get(t, k, r);
        return typeof v === "object" && v !== null && !(v instanceof Uint8Array) && !isCoverage(v) && !(k === "request")
          ? watch(v as object, key) : v;
      },
    });
    const d = dSpec();
    const v = vSpec();
    const count = (h: Holdings): Lookup => (ref) => {
      lookups += 1;
      return h.lookup(ref);
    };
    const input = [
      { mode: "strict", request: request(QD), roster: d.roster, lookup: count(d.h), response: unhex(H), candidates: [A] },
      { mode: "probe", request: request(QV), roster: v.roster, lookup: count(v.h) },
    ];
    let before = -1;
    const lastField = new Proxy(input[1]!, { get(t, k, r) { if (k === "lookup") before = lookups; return Reflect.get(t, k, r); } });
    const watched = watch([input[0]!, lastField], "d");
    assert.equal(outcome(watched as unknown as Demand[]), "passed");
    assert.equal(before, 0);
    for (const [k, nReads] of reads) {
      if (/\.(length|\d+|mode|request|roster|lookup|response|candidates|issuer|pin|observer|observation)$/.test(k)) assert.equal(nReads, 1, k);
    }
  });

  test("a candidates getter cannot change the response already supplied", () => {
    const response = unhex(H);
    const input: Demand = {
      ...D(), mode: "strict", response,
      get candidates() { response.fill(0); return [A]; },
    };
    const entry = demandAt(passed([input]), 0);
    assert.ok(entry.mode === "strict");
    assert.equal(hex(inspectResponse(entry.response).bytes), clean(H));
  });

  test("a response size stop precedes access to the candidates field", () => {
    const input: Demand = {
      ...D(), mode: "strict", response: unhex(H),
      get candidates(): never { throw new Error("read past the limit"); },
    };
    assert.throws(() => joint([input], new DemandsWork(), null, { ...DEMAND_LIMITS, octets: 89 }), ExecutionLimit);
  });

  test("a shadowed response meter getter cannot run during snapshot or comparison", () => {
    const meter = new DemandsWork();
    Object.defineProperty(meter.response, "value", { get() { throw new Error("public getter"); } });
    assert.equal(outcome([D(), V()], meter), "passed");
  });

  test("a lookup changing later pins and response bytes, and replies changed later, change nothing", () => {
    const v = vSpec();
    const d = dSpec();
    const resp = unhex(H);
    const candidate = new Uint8Array(A);
    let reply: { bodies: Uint8Array[]; proofs: Uint8Array[] } | null = null;
    const lookup: Lookup = (ref) => {
      // During the first demand's lookups, damage the second's pin, response and candidate.
      v.roster[0]!.pin!.observation.fill(0);
      resp.fill(0);
      candidate.fill(0);
      if (reply !== null) {
        reply.bodies.length = 0;
        reply.bodies.push(B);
      }
      const r = d.h.lookup(ref);
      reply = r === null ? null : { bodies: [...r.bodies], proofs: [...r.proofs] };
      return reply;
    };
    const demands: Demand[] = [
      { mode: "strict", request: request(QD), roster: d.roster, lookup, response: resp, candidates: [candidate] },
      V(Y2, v),
    ];
    const result = passed(demands);
    const e0 = demandAt(result, 0);
    assert.ok(e0.mode === "strict");
    assert.equal(hex(inspectResponse(e0.response).bytes), clean(H));
    // Returned copies are fresh: damaging one changes no later inspection.
    inspectResponse(e0.response).bytes.fill(0);
    inspectCoverage(e0.coverage).issuers[0]!.observation.bytes.fill(0);
    assert.equal(hex(inspectResponse(e0.response).bytes), clean(H));
    assert.equal(hex(inspectCoverage(e0.coverage).issuers[0]!.observation.bytes), hex(O));
    assert.equal(demandAt(result, 0), e0); // direct access to the same immutable entry
    assert.throws(() => { (e0 as { mode: string }).mode = "probe"; }, TypeError);
  });

  test("bad handles and malformed inputs throw TypeError; bad positions RangeError", () => {
    const good = passed([V()]);
    assert.throws(() => compareDemands([V()], {} as DemandsWork), TypeError);
    assert.throws(() => compareDemands({} as Demand[]), TypeError);
    assert.throws(() => compareDemands([{ ...V(), mode: "strictish" } as unknown as Demand]), TypeError);
    assert.throws(() => compareDemands([{ ...V(), request: unhex(QV) } as unknown as Demand]), TypeError);
    assert.throws(() => compareDemands([{ ...V(), lookup: null } as unknown as Demand]), TypeError);
    assert.throws(() => compareDemands([{ ...D(), response: "H" } as unknown as Demand]), TypeError);
    assert.throws(() => compareDemands([{ ...D(), candidates: [H] } as unknown as Demand]), TypeError);
    assert.throws(() => compareDemands([null as unknown as Demand]), TypeError);
    assert.throws(() => demandCount({} as Demands), TypeError);
    assert.throws(() => demandAt(Object.create(Demands.prototype) as Demands, 0), TypeError);
    for (const bad of [-1, 1, 0.5, Number.NaN, "0"]) assert.throws(() => demandAt(good, bad as number), RangeError);
    // A forged meter is refused before any field or lookup is read.
    let touched = false;
    const spy = new Proxy([V()], { get(t, k, r) { touched = true; return Reflect.get(t, k, r); } });
    assert.throws(() => compareDemands(spy, Object.create(DemandsWork.prototype) as DemandsWork), TypeError);
    assert.equal(touched, false);
  });

  test("a nested call from a lookup is independent; a reused meter accumulates", () => {
    const meter = new DemandsWork();
    let inner: string | null = null;
    const d = dSpec();
    const lookup: Lookup = (ref) => {
      if (inner === null) inner = outcome([V(Y1), D()], meter); // nested, same meter, own limits and indexes
      return d.h.lookup(ref);
    };
    const demands: Demand[] = [{ mode: "strict", request: request(QD), roster: d.roster, lookup, response: unhex(H), candidates: [A] }, V()];
    assert.equal(outcome(demands, meter), "passed");
    assert.equal(inner, "incomplete");
    assert.deepEqual([meter.demands, meter.lookups], [4, 8]);
    assert.equal(outcome([D(), V()], meter), "passed");
    // Inventories: the nested pair shares one, each outer pair one more.
    assert.deepEqual([meter.demands, meter.lookups, meter.inventories], [6, 12, 3]);
  });

  test("an exception after a semantic failure escapes unchanged", () => {
    const boom = new Error("provider down");
    const failing = probe({ q: QV, roster: [pin(K, J, Y2)], h: { lookup: () => { throw boom; }, calls: [], held: new Map() } });
    assert.throws(() => compareDemands([strict({ q: QD, roster: [pin(K, J, null)], h: holdings([]) }, H, [A]), failing]), (e) => e === boom);
    assert.throws(() => joint([D(), V(Y1), failing], new DemandsWork()), (e) => e === boom);
  });

  test("a passed comparison exposes checked handles usable as they are", () => {
    const result = passed([D(), V()]);
    const e0 = demandAt(result, 0);
    assert.ok(e0.mode === "strict" && isIndividualResponse(e0.response) && isCoverage(e0.coverage));
    const f = inspectResponse(e0.response);
    assert.equal(f.rows, 1);
    assert.equal(inspectCoverage(e0.coverage).request, e0.request);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: aggregate limits

describe("aggregate limits", () => {
  const empty = (q = QV): Demand => ({ mode: "probe", request: request(q), roster: [], lookup: () => assert.fail("no lookup") });
  const key = (i: number) => {
    const k = new Uint8Array(32);
    k[28] = (i >>> 24) & 0xff;
    k[29] = (i >>> 16) & 0xff;
    k[30] = (i >>> 8) & 0xff;
    k[31] = i & 0xff;
    return k;
  };
  const missing = (n: number, from = 0): RosterEntry[] => Array.from({ length: n }, (_, i) => ({ issuer: key(from + i), pin: null }));

  test("the published limits", () => {
    assert.deepEqual({ ...DEMAND_LIMITS }, { demands: 1_024, rosters: 4_096, members: 65_536, candidates: 4_096, octets: 16_777_216 });
  });

  test("demands: 1,024 fit; 1,025 stop before any entry is read", () => {
    assert.equal(outcome(Array.from({ length: 1_024 }, () => empty())), "incomplete");
    let read = false;
    const over = new Proxy(Array.from({ length: 1_025 }, () => empty()), {
      get(t, k, r) { if (k === "0") read = true; return Reflect.get(t, k, r); },
    });
    assert.throws(() => compareDemands(over), ExecutionLimit);
    assert.equal(read, false);
  });

  test("roster entries: 4 × 1,024 missing pins fit; one more stops before the fifth roster's entries", () => {
    const rosters = (last: number) => [0, 1, 2, 3, 4].slice(0, last === 0 ? 4 : 5).map((i): Demand => ({
      mode: "probe", request: request(QV), roster: missing(i === 4 ? last : 1_024, i * 2_000), lookup: () => assert.fail(),
    }));
    const meter = new DemandsWork();
    assert.equal(outcome(rosters(0), meter), "incomplete");
    assert.equal(meter.rosters, 4_096);
    const demands = rosters(1);
    let read = false;
    demands[4] = { ...demands[4]!, roster: new Proxy(missing(1, 9_000), { get(t, k, r) { if (k === "0") read = true; return Reflect.get(t, k, r); } }) };
    assert.throws(() => compareDemands(demands), ExecutionLimit);
    assert.equal(read, false);
  });

  // An eligible observation listing n absent Refs, with its own pin and holdings.
  function listing(n: number, token: string): { demand: Demand; calls: string[] } {
    const refs = Array.from({ length: n }, (_, i) => hex(key(i + 1)));
    const o = wrap(J, OBSERVATION, observation(QV, K, token, refs));
    const h = holdings([o]);
    return { demand: probe({ q: QV, roster: [pin(K, J, o)], h }), calls: h.calls };
  }

  test("members: lists of 1 and 65,535 fit; 1 and 65,536 stop before following the second list", () => {
    const meter = new DemandsWork();
    const first = listing(1, "a1");
    const fits = listing(65_535, "a2");
    assert.equal(outcome([first.demand, fits.demand], meter), "incomplete");
    assert.deepEqual([meter.members, meter.lookups], [65_536, 65_538]);
    const again = listing(1, "a3");
    const over = listing(65_536, "a4");
    assert.throws(() => compareDemands([again.demand, over.demand]), ExecutionLimit);
    assert.equal(over.calls.length, 1); // only the observation itself
  });

  test("candidates: 2,048 strict and 2,048 coverage proofs fit; one more stops before the reply's entries", () => {
    const run = (proofs: number) => {
      let read = false;
      const reply = { bodies: [] as Uint8Array[], proofs: new Proxy(Array.from({ length: proofs }, () => new Uint8Array(0)),
        { get(t, k, r) { if (k === "0") read = true; return Reflect.get(t, k, r); } }) };
      const demands: Demand[] = [
        { mode: "strict", request: request(QD), roster: [pin(K, J, null)], lookup: () => assert.fail(), response: null,
          candidates: Array.from({ length: 2_048 }, () => new Uint8Array(0)) },
        { mode: "probe", request: request(QV), roster: [pin(K, J, Y2)], lookup: () => reply },
      ];
      return { demands, read: () => read };
    };
    const meter = new DemandsWork();
    assert.equal(outcome(run(2_048).demands, meter), "incomplete");
    assert.equal(meter.candidates, 4_096);
    const over = run(2_049);
    assert.throws(() => compareDemands(over.demands), ExecutionLimit);
    assert.equal(over.read(), false);
  });

  test("octets: a strict candidate and a coverage body fill 16,777,216 with both q; one more octet stops before the copy", () => {
    const qs = unhex(QD).length + unhex(QV).length;
    const first = 8_000_000;
    const run = (rest: number) => [
      { mode: "strict", request: request(QD), roster: [pin(K, J, null)], lookup: () => assert.fail(), response: null,
        candidates: [new Uint8Array(first)] },
      { mode: "probe", request: request(QV), roster: [pin(K, J, Y2)], lookup: () => ({ bodies: [new Uint8Array(rest)], proofs: [] }) },
    ] as Demand[];
    const meter = new DemandsWork();
    assert.equal(outcome(run(16_777_216 - qs - first), meter), "incomplete");
    assert.equal(meter.octets, 16_777_216);
    const m2 = new DemandsWork();
    assert.throws(() => compareDemands(run(16_777_216 - qs - first + 1), m2), ExecutionLimit);
    // The over-long body was charged first and never copied: only the first candidate, the
    // unpinned issuer (32) and the second roster's issuer, observer and observation (96).
    assert.equal(m2.work.copied, first + 32 + 96);
  });

  // X(w) = 256^(w−1) has w magnitude octets. The pair is reduced: a power of two over an odd number.
  const XW = (w: number) => 1n << BigInt(8 * (w - 1));
  const wide = (wn: number, wd: number) => unhex(bodyHex({ pointers: [["x", tg.num(XW(wn), XW(wd) + 1n), null]] }));
  const uncovered = (body: Uint8Array): Demand =>
    ({ mode: "strict", request: request(QD), roster: [pin(K, J, null)], lookup: () => assert.fail(), response: null, candidates: [body] });

  test("fraction budget: 1,023 × 1,025 in a separate uncovered demand leaves one unit for H in D; 1,024 × 1,024 stops", () => {
    const meter = new DemandsWork();
    assert.equal(outcome([uncovered(wide(1_023, 1_025)), D()], meter), "incomplete");
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    const r = joint([uncovered(wide(1_023, 1_025)), D()], new DemandsWork());
    assert.deepEqual(summary(r), [["strict", "incomplete", "incomplete"], ["strict", "complete", "valid"]]);
    const m2 = new DemandsWork();
    assert.throws(() => compareDemands([uncovered(wide(1_024, 1_024)), D()], m2), ExecutionLimit);
    assert.equal(m2.work.fractions, FRACTION_BUDGET);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test is small and runs alone; the reset faults use small
// private ceilings on the same accounting path, identical for control and mutant.

describe("named faults", () => {
  const tiny = (over: Partial<Limits>): Limits => ({ ...DEMAND_LIMITS, ...over });
  const missing2 = (from: number): RosterEntry[] => [0, 1].map((i) => {
    const k = new Uint8Array(32);
    k[31] = from + i;
    return { issuer: k, pin: null };
  });

  test("fault: dropping encounters on failed coverage", () => {
    // V fails (an extra issuer has a missing pin), yet Y2 and U2 were reached and authenticated.
    const s = vSpec();
    const v = probe({ ...s, roster: [...s.roster, pin(J, K, null)] });
    assert.equal(symbolic([D(), v], a, sha(U2)), "identity-conflict");
  });

  test("fault: skipping candidates without a response", () => {
    assert.equal(symbolic([D(null), V()], a, sha(Y2)), "identity-conflict");
  });

  test("fault: ignoring a reached unauthenticated body", () => {
    assert.equal(symbolic([D(), V(Y2, vSpec(Y2, [Y2, U2], [author(Y2)]))], a, sha(U2)), "identity-conflict");
  });

  test("fault: ending at the first disagreement", () => {
    const s = covered(qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a)), "02", null);
    assert.equal(symbolic([D(), V(Y1), probe(s)], a, sha(s.z)), "identity-conflict");
  });

  test("fault: comparing bodies only between different demands", () => {
    assert.equal(symbolic([D(H, [A], dSpec([O, C], [author(O)]))], a, sha(C)), "identity-conflict");
  });

  test("fault: discarding an individual success after a joint refusal", () => {
    const r = joint([D(), V(Y1)], new DemandsWork());
    assert.equal(r.outcome, "incomplete");
    assert.equal(r.positions.length, 2);
    const p = r.positions[0]!;
    assert.ok(p.response !== null && p.response.ok && isIndividualResponse(p.response.response));
  });

  test("fault: lending a body across demands", () => {
    const qp = qHex("54", "01", "50", null, "proof", REF_KEY_T, refKey(a));
    const rp = response(REF_KEY_T, PROOF_T, [row(refKey(a), proofRow(P, a, K))]);
    assert.equal(outcome([D(), strict(covered(qp, "02", sha(rp)), rp, [])]), "incomplete");
  });

  test("fault: reusing coverage by q alone", () => {
    const px = probe({ q: QD, roster: [pin(K, J, YX)], h: holdings([YX, UX]) });
    const result = passed([D(), px]);
    assert.equal(inspectCoverage(demandAt(result, 1).coverage).disposition, "unavailable");
  });

  test("fault: reading rows on a probe", () => {
    const s = vSpec();
    const poisoned = {
      mode: "probe", request: request(QV), roster: s.roster, lookup: s.h.lookup,
      get response(): never { throw new Error("read a probe's response"); },
      get candidates(): never { throw new Error("read a probe's candidates"); },
    } as unknown as Demand;
    assert.equal(outcome([poisoned]), "passed");
  });

  test("fault: requiring one disposition or digest per q across demands", () => {
    const px = probe({ q: QD, roster: [pin(K, J, YX)], h: holdings([YX, UX]) });
    assert.equal(outcome([D(), px]), "passed");
    assert.equal(outcome([D(), probe(covered(QD, "02", sha(EMPTY_H)))]), "passed");
  });

  test("fault: ignoring unavailable qualifications", () => {
    const q0 = lab("body", REF_KEY_T, refKey(b));
    assert.equal(outcome([probe(covered(q0, "00", sha(EMPTY_H))), V(Y1)]), "incomplete");
  });

  test("fault: treating unknown as a wildcard", () => {
    const q0 = lab("body", REF_KEY_T, refKey(b));
    assert.equal(outcome([probe(covered(q0, "00", sha(EMPTY_H))), D()]), "incomplete");
  });

  test("fault: including cutoffs in inventory identity", () => {
    assert.equal(outcome([D(), probe(covered(lab("pointers", REF_KEY_T, refKey(a), [[3, 0, false]]), "01", null))]), "incomplete");
  });

  test("fault: concatenating coordinates without boundaries", () => {
    const qd = qHex("53", "0102", "50", null, "body", REF_KEY_T, refKey(a));
    const vv = probe(covered(qHex("5301", "02", "50", null, "pointers", REF_KEY_T, refKey(a)), "01", null));
    assert.equal(outcome([strict(covered(qd, "02", sha(H)), H, [A]), vv]), "passed");
  });

  test("fault: resetting the joint roster count between demands", () => {
    const limits = tiny({ rosters: 3 });
    const demands: Demand[] = [0, 2].map((from) => ({ mode: "probe", request: request(QV), roster: missing2(from), lookup: () => assert.fail() }));
    assert.throws(() => joint(demands, new DemandsWork(), null, limits), ExecutionLimit);
  });

  test("fault: resetting the joint member count between demands", () => {
    const limits = tiny({ members: 3 });
    const list = (token: string) => {
      const o = wrap(J, OBSERVATION, observation(QV, K, token, [hex(new Uint8Array(32).fill(1)), hex(new Uint8Array(32).fill(2))]));
      return probe({ q: QV, roster: [pin(K, J, o)], h: holdings([o]) });
    };
    assert.throws(() => joint([list("b1"), list("b2")], new DemandsWork(), null, limits), ExecutionLimit);
  });

  test("fault: resetting the joint candidate count between demands", () => {
    const limits = tiny({ candidates: 3 });
    const two = (): Demand => ({ mode: "strict", request: request(QD), roster: [], lookup: () => assert.fail(), response: null,
      candidates: [new Uint8Array(0), new Uint8Array(0)] });
    assert.throws(() => joint([two(), two()], new DemandsWork(), null, limits), ExecutionLimit);
  });

  test("fault: resetting the joint octet count between demands", () => {
    const limits = tiny({ octets: 89 + 93 + 10 });
    const one = (q: string): Demand => ({ mode: "strict", request: request(q), roster: [], lookup: () => assert.fail(), response: null,
      candidates: [new Uint8Array(6)] });
    assert.throws(() => joint([one(QD), one(QV)], new DemandsWork(), null, limits), ExecutionLimit);
  });

  test("fault: resetting fraction work between demands", () => {
    const body = unhex(bodyHex({ pointers: [["x", tg.num(1n << 8184n, (1n << 8184n) + 1n), null]] }));
    const uncovered: Demand = { mode: "strict", request: request(QD), roster: [], lookup: () => assert.fail(), response: null, candidates: [body] };
    assert.throws(() => compareDemands([uncovered, D()]), ExecutionLimit);
  });

  const single = (q: string, resp: string, cands: Uint8Array[]) =>
    joint([strict(covered(q, "02", sha(resp)), resp, cands)], new DemandsWork()).outcome;
  test("fault: omitting the author key check", () => {
    assert.equal(single(Q_AUTHOR_K, R_AUTHOR, [A, B, AJ]), "incomplete");
  });
  test("fault: omitting the pointers key check", () => {
    assert.equal(single(Q_POINTERS_B, R_POINTERS, [A, B]), "incomplete");
  });
  test("fault: omitting the location key check", () => {
    assert.equal(single(Q_LOCATION, R_LOCATION, [A, B, X]), "incomplete");
  });
  test("fault: omitting the proof key check", () => {
    assert.equal(single(Q_PROOF_A, R_PROOF, [A, B]), "incomplete");
  });
});
