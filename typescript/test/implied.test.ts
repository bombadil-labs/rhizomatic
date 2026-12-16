// Slice 3.21 (docs/alg2/3-21-implied.md): which missing rows can a reader prove? The row test of
// spec/alg2/04-coverage.md §4 ("Consistency and refusal") over the fixed demands of 3.20.
//
// Every body, request, typed response, receipt, observation and proof comes from the hand encoder
// and signer in ./hand.ts (02 §1, 02 §3, 03 §§1–2, 05 §§1–3, 06 §§1–2), which share no code with
// the witness. Each published length and hash of coverage §8 is checked against the hand bytes
// first. Each expected decision was derived by hand from 04 §4 and the brief before running the
// witness: for one strict answer S at key k in scope g, the implied set I is every row at k that
// a body supporting a row of a strict answer in g, or a verified proof of a Proof row there,
// establishes. The answer fails when S lacks a member of I. The derivation is beside each case.
// Every case first passes the 3.20 comparison through genuine handles with real author proofs.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import {
  checkImplied, compareDemands, type Demand, demandAt, demandCount, Demands, DemandsWork, ImpliedWork,
} from "../src/demands.ts";
import { runImplied } from "../src/internal/decisions.ts";
import { inspectRequest, makeRequest, requestScope } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { FRACTION_BUDGET } from "../src/restricted.ts";
import {
  A, A_SPEC, ALL_KEY, ALL_KEY_T, AUTHOR_KEY_T, B, B_SPEC, C, C1, C2, CBOR, COVERAGE, E, HEADER_T, INCOMING_T,
  J, K, L, LOCATION_KEY_T, M, MA, MA_SPEC, MB, MB_SPEC, M_SPEC, N, N_SPEC, NULL, O1, O1_PROOF, O1_SPEC, OBSERVATION, P, P2, POINTER_T,
  PROOF_T, REF_KEY_T, a, ar, author, authorKey, b, bodyHex, bs, clean, ctxP, e, header, hex, incomingKey,
  lab, locationKey, m, ma, mb, n, o1, observation, pointer, proofRow, qHex, receipt, refKey, request, response,
  row, sha, tg, tx, unhex, wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Demands with fresh coverage. Each call is its own binding: a fresh token, pin and receipt.

let tokens = 0x2100;
const token = () => (++tokens).toString(16).padStart(4, "0");

/** A recording lookup over a fixed snapshot: each body at its Ref with its author proof. */
function holdings(bodies: Uint8Array[], proofs: Uint8Array[] = bodies.map(author)) {
  const held = new Map<string, { bodies: Uint8Array[]; proofs: Uint8Array[] }>();
  const at = (r: string) => {
    let h = held.get(r);
    if (h === undefined) held.set(r, (h = { bodies: [], proofs: [] }));
    return h;
  };
  for (const body of bodies) at(sha(body)).bodies.push(body);
  for (const p of proofs) at(hex(p.subarray(69, 101))).proofs.push(p);
  const calls: string[] = [];
  const lookup: Lookup = (ref) => {
    calls.push(hex(ref));
    const h = held.get(hex(ref));
    return h === undefined ? null : { bodies: [...h.bodies], proofs: [...h.proofs] };
  };
  return { lookup, calls };
}

const pin = (issuer: string, observer: string, obs: Uint8Array): RosterEntry =>
  ({ issuer: unhex(issuer), pin: { observer: unhex(observer), observation: unhex(sha(obs)) } });

/** All lookups of this file, to prove that no lookup runs after 3.20. */
const allCalls: string[][] = [];

/** issuer's fresh receipt [q, qual, answer], observed by the other key under a fresh token. */
function coverage(q: string, qual: string, answer: string | null, issuer = K) {
  const observer = issuer === K ? J : K;
  const z = wrap(issuer, COVERAGE, receipt(q, qual, answer));
  const o = wrap(observer, OBSERVATION, observation(q, issuer, token(), [sha(z)]));
  const h = holdings([o, z]);
  allCalls.push(h.calls);
  return { roster: [pin(issuer, observer, o)], lookup: h.lookup };
}

interface Opts { readonly qual?: string; readonly issuer?: string }
/** A strict demand whose fresh complete receipt commits to resp. */
const strict = (q: string, resp: string, candidates: Uint8Array[] = [], o: Opts = {}): Demand =>
  ({ mode: "strict", request: request(q), ...coverage(q, o.qual ?? "02", sha(resp), o.issuer), response: unhex(resp), candidates });
/** A probe: complete with the digest of answer, or unavailable for null. */
const probe = (q: string, answer: string | null, o: Opts = {}): Demand =>
  ({ mode: "probe", request: request(q), ...coverage(q, o.qual ?? "02", answer === null ? null : sha(answer), o.issuer) });

type Decision = "passed" | "incomplete";
/** 3.20 must pass first. Then the row test; success must hand back the same handle. */
function decide(demands: Demand[], meter = new DemandsWork()): Decision {
  const r = compareDemands(demands, meter);
  assert.ok(r.ok, `the 3.20 comparison must pass first, got ${r.ok ? "" : r.reason}`);
  const i = checkImplied(r.demands, meter);
  if (i.ok) {
    assert.equal(i.demands, r.demands, "the original handle");
    return "passed";
  }
  assert.deepEqual(i, { ok: false, reason: "incomplete" }, "only the reason");
  return i.reason;
}
/** The same decision in input order and reversed. */
function both(demands: Demand[], expected: Decision) {
  assert.equal(decide(demands), expected, "in order");
  assert.equal(decide([...demands].reverse()), expected, "reversed");
}
function passed(demands: Demand[], meter = new DemandsWork()): Demands {
  const r = compareDemands(demands, meter);
  assert.ok(r.ok);
  return r.demands;
}

// ---------------------------------------------------------------------------------------------
// Canonical row order by hand (01 §1, 05 §2): records compare field values in ascending name
// order. Pointer: context (None first, then Text by UTF-8 octets), position, ref, role, target.
// Header: author, authored, generation, lower, profile, ref, upper. Proof: proof Bytes (media,
// then contents), ref, signer.

const utf8 = (s: string) => Buffer.from(s, "utf8");
const octets = (h: string) => Buffer.from(h, "hex");
const optCmp = <T>(x: T | null, y: T | null, f: (u: T, v: T) => number) =>
  x === null ? (y === null ? 0 : -1) : y === null ? 1 : f(x, y);
const num = (x: bigint, y: bigint) => (x < y ? -1 : x > y ? 1 : 0);

interface Ptr { readonly context: string | null; readonly position: number; readonly ref: string; readonly role: string; readonly target: string }
const ptrCmp = (x: Ptr, y: Ptr) =>
  optCmp(x.context, y.context, (u, v) => Buffer.compare(utf8(u), utf8(v))) || x.position - y.position ||
  Buffer.compare(octets(x.ref), octets(y.ref)) || Buffer.compare(utf8(x.role), utf8(y.role)) ||
  assert.fail("two rows differ only in target");
/** A pointer answer at key in canonical order. */
const pointers = (keyT: string, key: string, rows: Ptr[]) =>
  response(keyT, POINTER_T, [...rows].sort(ptrCmp).map((p) => row(key, pointer(p.context, p.position, p.ref, p.role, p.target))));

interface Hdr { readonly ref: string; readonly spec: BodySpec }
const hdrCmp = (x: Hdr, y: Hdr) =>
  Buffer.compare(octets(x.spec.author ?? K), octets(y.spec.author ?? K)) ||
  optCmp(x.spec.authored ?? null, y.spec.authored ?? null, num) || optCmp(x.spec.lower ?? null, y.spec.lower ?? null, num) ||
  Buffer.compare(octets(x.ref), octets(y.ref)) || optCmp(x.spec.upper ?? null, y.spec.upper ?? null, num);
const headers = (keyT: string, key: string, rows: Hdr[]) =>
  response(keyT, HEADER_T, [...rows].sort(hdrCmp).map((h) => row(key, header(h.ref, h.spec))));

/** Proof rows of one body: equal media and 167-octet contents, so contents order decides. */
const proofs = (ref: string, rows: [proof: string, signer: string][]) =>
  response(REF_KEY_T, PROOF_T, [...rows].sort((x, y) => Buffer.compare(octets(x[0]), octets(y[0])))
    .map(([p, s]) => row(refKey(ref), proofRow(p, ref, s))));

// ---------------------------------------------------------------------------------------------
// Coverage §8 fixtures

// T claims K, no times. R = Ref(a), N = Entity with the same 32 octets.
const R = tg.ref(a);
const NT = tg.entity(a);
const T_SPEC: BodySpec = {
  pointers: [["x", R, null], ["x", R, "c"], ["y", R, null], ["x", R, null], ["x", NT, null], ["y", R, "d"]],
};
const T = unhex(bodyHex(T_SPEC));
const t = sha(T);
const tp = (...positions: number[]): Ptr[] =>
  positions.map((i) => ({ context: T_SPEC.pointers[i]![2], position: i, ref: t, role: T_SPEC.pointers[i]![0], target: T_SPEC.pointers[i]![1] }));

const K_R = incomingKey({ target: R });
const K_RX = incomingKey({ role: "x", target: R });
const K_RN = incomingKey({ context: null, target: R });
const K_RXN = incomingKey({ context: null, role: "x", target: R });
const K_RXC = incomingKey({ context: "c", role: "x", target: R });
const K_RYC = incomingKey({ context: "c", role: "y", target: R });
const K_N = incomingKey({ target: NT });

const NINE = {
  body: { q: lab("body", REF_KEY_T, refKey(t)), resp: headers(REF_KEY_T, refKey(t), [{ ref: t, spec: T_SPEC }]) },
  pointers: { q: lab("pointers", REF_KEY_T, refKey(t)), resp: pointers(REF_KEY_T, refKey(t), tp(0, 1, 2, 3, 4, 5)) },
  r: { q: lab("incoming", INCOMING_T.t, K_R), resp: pointers(INCOMING_T.t, K_R, tp(0, 1, 2, 3, 5)) },
  rx: { q: lab("incoming", INCOMING_T.rt, K_RX), resp: pointers(INCOMING_T.rt, K_RX, tp(0, 1, 3)) },
  rn: { q: lab("incoming", INCOMING_T.ct, K_RN), resp: pointers(INCOMING_T.ct, K_RN, tp(0, 2, 3)) },
  rxn: { q: lab("incoming", INCOMING_T.crt, K_RXN), resp: pointers(INCOMING_T.crt, K_RXN, tp(0, 3)) },
  rxc: { q: lab("incoming", INCOMING_T.crt, K_RXC), resp: pointers(INCOMING_T.crt, K_RXC, tp(1)) },
  ryc: { q: lab("incoming", INCOMING_T.crt, K_RYC), resp: pointers(INCOMING_T.crt, K_RYC, []) },
  n: { q: lab("incoming", INCOMING_T.t, K_N), resp: pointers(INCOMING_T.t, K_N, tp(4)) },
};
type Nine = keyof typeof NINE;
const NAMES = Object.keys(NINE) as Nine[];
/** One of the nine as a strict demand; T supports every nonempty answer. */
const nine = (k: Nine, resp = NINE[k].resp, candidates = resp === NINE.ryc.resp && k === "ryc" ? [] : [T]) =>
  strict(NINE[k].q, resp, candidates);
const PARTIAL_RXN = pointers(INCOMING_T.crt, K_RXN, tp(0));
const EMPTY_CRT = pointers(INCOMING_T.crt, K_RXN, []);

// The handoff's counter-withdrawal m in the archive, and its incoming answer at n.
const qA = (index: string, keyT: string, key: string, revision = "01", cutoffs: readonly (readonly [number, number, boolean])[] = [],
  source = "41", boundary = "01") => qHex(source, revision, boundary, null, index, keyT, key, cutoffs);
const NEG_N = ar(tx("negates"), tg.ref(n));
const BODY_M = headers(REF_KEY_T, refKey(m), [{ ref: m, spec: M_SPEC }]);
const NEG_N_M = pointers(INCOMING_T.rt, NEG_N, [{ context: null, position: 0, ref: m, role: "negates", target: tg.ref(n) }]);

// The two versions at L (at-references §1). O2 replaces C1 by C2 and 1000 by 1100.
const O2_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L, C2), null], ["elapsedMs", tg.num(1100, 1), null]] };
const O2 = unhex(bodyHex(O2_SPEC));
const o2 = sha(O2);
const LOC = locationKey(L, "at");
const Q_LOC = lab("location", LOCATION_KEY_T, LOC);
const LOC_O1 = pointers(LOCATION_KEY_T, LOC, [{ context: null, position: 0, ref: o1, role: "observed", target: tg.ext("at", L, C1) }]);
const LOC_BOTH = pointers(LOCATION_KEY_T, LOC, [
  { context: null, position: 0, ref: o1, role: "observed", target: tg.ext("at", L, C1) },
  { context: null, position: 0, ref: o2, role: "observed", target: tg.ext("at", L, C2) },
]);

describe("coverage §8: all fifteen lengths and hashes by hand", () => {
  test("T and the eleven standalone responses, both location responses, body m and incoming negates n", () => {
    const table: [string, Uint8Array | string, number, string][] = [
      ["T", T, 313, "3b0bba3f1abf4d319ffc8266c193021e24e25be30633d4ce174a5936672bff23"],
      ["body T", NINE.body.resp, 251, "1127f5acf5f2ffc1a58042b178d8e610a131c085b70a5b2f6510777afc0f9e7e"],
      ["pointers T", NINE.pointers.resp, 786, "992803ac048beb469628039dc73dcbc850202516e09b3c2636b514f19df6b1f3"],
      ["R", NINE.r.resp, 686, "1ff61b267b0a468efb28880eb99913c3a788fdc4bbe1ac0e167ba03aecf6a64d"],
      ["R and x", NINE.rx.resp, 467, "78c5d607b192f801d78f83a23207db7b14adbea37b550d8077677f6f4cdaa8d2"],
      ["R and None", NINE.rn.resp, 467, "9b0077cc3e056392a0b4cddbc6147e6bc5de4e919d4423040ee1a097b05ebc61"],
      ["R, x and None", NINE.rxn.resp, 362, "0c56f9cfc6398c85d5c2e656230f0f3c5f242b814a61ad2edddbb7d73904c2af"],
      ["R, x and c", NINE.rxc.resp, 248, "7e14c4ae871dc3d7a10554c691639746272d349f77c3ba81b01d7469a377c134"],
      ["R, y and c", NINE.ryc.resp, 126, "d70fd52f899a680e857f219188af5c51cb77a5f82c12ec0152db99b596bb0bf4"],
      ["Entity", NINE.n.resp, 222, "ba76756b8ae8ad032fae46ea5e23e70c41a2d968979a10aace716d6306e6d701"],
      ["R, x and None, partial", PARTIAL_RXN, 244, "b2080d42a5a96d85f8b461ca39d60264bc4d1bb17819c3c13826fe6e845f40f9"],
      ["location O1 only", LOC_O1, 340, "bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5"],
      ["location both versions", LOC_BOTH, 563, "3bf4dcda5009ffd5012e0d22cb8bf9a4db9f888b3e85e0a7f4bde2f9db2b853c"],
      ["archive body m", BODY_M, 251, "86ab774c86b0e5ad8a76ca74cba30b444849915c4771414ec098362ae4ee1fc0"],
      ["archive incoming negates n", NEG_N_M, 243, "6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2"],
    ];
    assert.equal(table.length, 15);
    for (const [name, item, len, digest] of table) {
      const bytes = typeof item === "string" ? unhex(item) : item;
      assert.deepEqual([bytes.length, sha(bytes)], [len, digest], name);
    }
    // O2's Ref as published, and the order O2 before O1 by Ref.
    assert.equal(o2, "45320c5935381eb58f165f9d7d1e351d70ef561decbf7f0f286f2b0a6b472c4f");
    assert.equal(hex(M), hex(new Uint8Array(readFileSync(new URL("../../vectors/alg2/handoff/m.cbor", import.meta.url)))));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 1: two positions with the same pointer

describe("coverage §8: two positions with the same pointer", () => {
  test("all nine agree in both orders: 22 rows, eight uses of T, one T, six positions visited", () => {
    // By hand: each of the nine answers is exactly the rows T implies at its key. Uses: eight
    // nonempty answers, each with T as its one supporting body. One scope, nine questions. Only
    // incoming questions here, in all four forms, so each of T's six positions is visited once
    // and gives four lookups. Matches: 5 + 1 (target), 3 (role), 3 (context), 2 + 1 + 0 (both).
    for (const reversed of [false, true]) {
      const demands = NAMES.map((k) => nine(k));
      if (reversed) demands.reverse();
      const meter = new DemandsWork();
      const result = passed(demands, meter);
      let rows = 0;
      for (let i = 0; i < demandCount(result); i += 1) {
        const entry = demandAt(result, i);
        assert.ok(entry.mode === "strict");
        rows += inspectResponse(entry.response).rows;
      }
      assert.equal(rows, 22);
      const r = checkImplied(result, meter);
      assert.ok(r.ok);
      assert.equal(r.demands, result);
      const w = meter.implied;
      assert.deepEqual(
        [w.positions, w.scopes, w.questions, w.uses, w.bodies, w.visits, w.lookups, w.increments, w.proofRows, w.proofs],
        [9, 1, 9, 8, 1, 6, 24, 15, 0, 0],
      );
      // The original checked rows: both copies, at positions 0 and 3, trace back to T.
      const at = NAMES.indexOf("rxn");
      const entry = demandAt(result, reversed ? 8 - at : at);
      assert.ok(entry.mode === "strict");
      assert.deepEqual([0, 1].map((j) => rowEvidence(entry.response, j).position), [0, 3]);
      for (const j of [0, 1]) {
        assert.equal(hex(rowEvidence(entry.response, j).ref), t);
        assert.equal(hex(rowEvidence(entry.response, j).body), hex(T));
      }
    }
  });

  test("R, x and None with 0 alone is incomplete even as the only question; empty alone passes with T unused", () => {
    // By hand: T supports the row at 0, so T implies 0 and 3 at this key; 3 is missing. An empty
    // answer has no witness, and the unused candidate T supports nothing.
    both([nine("rxn", PARTIAL_RXN)], "incomplete");
    assert.equal(decide([nine("rxn", EMPTY_CRT, [T])]), "passed");
    assert.equal(decide([nine("rxn", EMPTY_CRT, [])]), "passed");
  });

  test("the empty answer beside the Entity answer: incomplete; the Entity answer as a probe passes", () => {
    // By hand: the row at 4 establishes T, which implies 0 and 3 at R, x, None. A probe supplies
    // no rows and no witnesses, even with the same complete receipt.
    both([nine("rxn", EMPTY_CRT, [T]), nine("n")], "incomplete");
    both([nine("rxn", EMPTY_CRT, [T]), probe(NINE.n.q, NINE.n.resp)], "passed");
  });

  test("the eighth answer stays empty; adding an empty body(a) answer to the nine passes", () => {
    // By hand: T uses role y and context Some("c") only on different positions. No pointer at R
    // establishes the body at a, so body(a) implies nothing.
    const bodyA = strict(lab("body", REF_KEY_T, refKey(a)), response(REF_KEY_T, HEADER_T, []));
    both([...NAMES.map((k) => nine(k)), bodyA], "passed");
  });
});

// ---------------------------------------------------------------------------------------------
// Equal counts, different evidence

const Q_ALL = lab("all", ALL_KEY_T, ALL_KEY);
const Q_AUTHOR = lab("author", AUTHOR_KEY_T, authorKey(K));
const Q_BODY_A = lab("body", REF_KEY_T, refKey(a));
const Q_BODY_B = lab("body", REF_KEY_T, refKey(b));
const Q_PROOF_A = lab("proof", REF_KEY_T, refKey(a));
const Q_PTRS_A = lab("pointers", REF_KEY_T, refKey(a));
const Q_PTRS_B = lab("pointers", REF_KEY_T, refKey(b));
const HA = { ref: a, spec: A_SPEC };
const HB = { ref: b, spec: B_SPEC };
const ALL_A = headers(ALL_KEY_T, ALL_KEY, [HA]);
const ALL_B = headers(ALL_KEY_T, ALL_KEY, [HB]);
const ALL_AB = headers(ALL_KEY_T, ALL_KEY, [HA, HB]);
const AUTHOR_A = headers(AUTHOR_KEY_T, authorKey(K), [HA]);
const AUTHOR_AB = headers(AUTHOR_KEY_T, authorKey(K), [HA, HB]);
const BODY_A = headers(REF_KEY_T, refKey(a), [HA]);
const BODY_B = headers(REF_KEY_T, refKey(b), [HB]);
const EMPTY_BODY = response(REF_KEY_T, HEADER_T, []);
const EMPTY_PROOF = response(REF_KEY_T, PROOF_T, []);
const EMPTY_PTRS = response(REF_KEY_T, POINTER_T, []);
const PTRS_A = pointers(REF_KEY_T, refKey(a), [{ context: null, position: 0, ref: a, role: "x", target: tg.bool(true) }]);
const B_PTRS = B_SPEC.pointers.map(([role, target, context], i): Ptr => ({ context, position: i, ref: b, role, target }));
const PTRS_B = pointers(REF_KEY_T, refKey(b), B_PTRS);
const PTRS_B0 = pointers(REF_KEY_T, refKey(b), B_PTRS.slice(0, 1));
const PR_P = proofs(a, [[P, K]]);
const PR_P2 = proofs(a, [[P2, K]]);
const PR_PP2 = proofs(a, [[P, K], [P2, K]]);
const PR_C = proofs(a, [[C, J]]);
const PR_CPP2 = proofs(a, [[C, J], [P, K], [P2, K]]);

describe("coverage §8: equal counts, different evidence", () => {
  test("the published proof answers", () => {
    assert.deepEqual([unhex(PR_P).length, sha(PR_P)], [374, "e554e4435c5769968028771ef50777f30bc8d94cb3a7c76c046967d013ab9b18"]);
    assert.deepEqual([unhex(PR_PP2).length, sha(PR_PP2)], [666, "214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2"]);
    assert.deepEqual([unhex(PR_CPP2).length, sha(PR_CPP2)], [958, "d72109e5d850b807aa05b45b629fc5d8ed612a4cea35a4215ccd1930747259fc"]);
    assert.deepEqual([unhex(ALL_AB).length, sha(ALL_AB)], [301, "f159afd560a5cbaedeca6654e9b6b6ea1d1cacc95769c2f0f0dea50a0dfa94cb"]);
    assert.deepEqual([unhex(AUTHOR_AB).length, sha(AUTHOR_AB)], [378, "421c9caf6598d076225412e0c8fd67de322535b92d4239b7f12e8ffb314c0f65"]);
    assert.deepEqual([unhex(PTRS_B).length, sha(PTRS_B)], [269, "c775e24701e8b63c830c7298dc497ee47c43aeb11df5297ff029dcbc0201a3e2"]);
    assert.deepEqual([unhex(PTRS_B0).length, sha(PTRS_B0)], [185, "8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff"]);
  });

  // [name, demands, expected, passing control]. Each derivation is in the name: the witness on one
  // side implies a row the other side lacks.
  const rows: [string, () => Demand[], Decision, () => Demand[]][] = [
    ["all with A only, all with B only: each lacks the other Header",
      () => [strict(Q_ALL, ALL_A, [A]), strict(Q_ALL, ALL_B, [B])], "incomplete",
      () => [strict(Q_ALL, ALL_AB, [A, B]), strict(Q_ALL, ALL_AB, [A, B])]],
    ["author K with A only, body B with B: B claims K too",
      () => [strict(Q_AUTHOR, AUTHOR_A, [A]), strict(Q_BODY_B, BODY_B, [B])], "incomplete",
      () => [strict(Q_AUTHOR, AUTHOR_AB, [A, B]), strict(Q_BODY_B, BODY_B, [B])]],
    ["body A with A, proof A empty: A alone establishes no proof",
      () => [strict(Q_BODY_A, BODY_A, [A]), strict(Q_PROOF_A, EMPTY_PROOF)], "passed",
      () => [strict(Q_BODY_A, BODY_A, [A]), strict(Q_PROOF_A, EMPTY_PROOF)]],
    ["proof A with P only, proof A with P2 only: two proofs by K, one missing on each side",
      () => [strict(Q_PROOF_A, PR_P, [A]), strict(Q_PROOF_A, PR_P2, [A])], "incomplete",
      () => [strict(Q_PROOF_A, PR_PP2, [A]), strict(Q_PROOF_A, PR_PP2, [A])]],
    ["proof A with P and P2, proof A with C, P and P2: the first omits J's co-signature C",
      () => [strict(Q_PROOF_A, PR_PP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A])], "incomplete",
      () => [strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A])]],
    ["proof A with C alone, body A empty: even a co-signature row needs A",
      () => [strict(Q_PROOF_A, PR_C, [A]), strict(Q_BODY_A, EMPTY_BODY)], "incomplete",
      () => [strict(Q_PROOF_A, PR_C, [A]), strict(Q_BODY_A, BODY_A, [A])]],
    ["proof A with C, P and P2 twice, body A with A: three distinct proofs, one body",
      () => [strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_BODY_A, BODY_A, [A])], "passed",
      () => [strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_BODY_A, BODY_A, [A])]],
  ];
  for (const [name, demands, expected, control] of rows) {
    test(`${name}: ${expected}, in both orders; control passes`, () => {
      both(demands(), expected);
      both(control(), "passed");
    });
  }

  test("the last row counts three distinct proofs and one body over two equal answers", () => {
    const meter = new DemandsWork();
    assert.equal(decide([strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_BODY_A, BODY_A, [A])], meter), "passed");
    const w = meter.implied;
    assert.deepEqual([w.positions, w.questions, w.uses, w.bodies, w.proofRows, w.proofs, w.visits], [3, 2, 3, 1, 6, 3, 0]);
  });

  test("§6 edit 7 with S′ supplied: an empty proof answer at S′ passes despite K's signature on S′ in coverage", () => {
    // By hand: S′ supports the author row; its proof by K lives only in the coverage evidence, which
    // supplies no Proof row. So proof(S′) implies nothing and the empty answer passes.
    const q7 = Q_AUTHOR;
    const s7Inner = observation(q7, J, "11", []);
    const S7 = wrap(K, OBSERVATION, s7Inner);
    const S7_SPEC: BodySpec = { pointers: [[OBSERVATION, tg.bytes(CBOR, s7Inner), null]] };
    const D7 = headers(AUTHOR_KEY_T, authorKey(K), [{ ref: sha(S7), spec: S7_SPEC }]);
    const Z7 = wrap(K, COVERAGE, receipt(q7, "02", sha(D7)));
    const P7 = wrap(J, OBSERVATION, observation(q7, K, "12", [sha(Z7)]));
    assert.deepEqual([S7.length, sha(S7)], [249, "2d8619a073fae7a9d66645182e63e9af1ae5647f9fd7a49d53a0a2819ffe3cbd"]);
    assert.deepEqual([unhex(D7).length, sha(D7)], [254, "4e800dd129fa3a7c8a018f44d86a44b8a1b062c6f7ed50ca28c532585626717d"]);
    assert.deepEqual([P7.length, sha(P7)], [283, "3fe97630138ec4f6c85d96816249fbad7abce3b4f3c50ebd3fce7f4e2b2b9256"]);
    const h = holdings([P7, Z7, S7]);
    const d7: Demand = {
      mode: "strict", request: request(q7), roster: [pin(K, J, P7), pin(J, K, S7)], lookup: h.lookup,
      response: unhex(D7), candidates: [S7],
    };
    const emptyProof = strict(lab("proof", REF_KEY_T, refKey(sha(S7))), EMPTY_PROOF);
    both([d7, emptyProof], "passed");
    // Control: an empty pointers answer at S′ lacks the row S′ implies.
    both([d7, strict(lab("pointers", REF_KEY_T, refKey(sha(S7))), EMPTY_PTRS)], "incomplete");
  });

  test("location: O1 only beside O2's Header is incomplete; both versions pass; incoming at X1 and X2", () => {
    // By hand: O2's Header establishes O2, whose position 0 points to External(at, L, C2). The
    // location key omits the version, so it implies O2 at 0. Incoming at X1 implies only O1 at 0;
    // incoming at X2 implies O2 at 0.
    const bodyO2 = () => strict(lab("body", REF_KEY_T, refKey(o2)), headers(REF_KEY_T, refKey(o2), [{ ref: o2, spec: O2_SPEC }]), [O2]);
    both([strict(Q_LOC, LOC_O1, [O1]), bodyO2()], "incomplete");
    both([strict(Q_LOC, LOC_BOTH, [O1, O2]), bodyO2()], "passed");
    const x1 = incomingKey({ target: tg.ext("at", L, C1) });
    const x2 = incomingKey({ target: tg.ext("at", L, C2) });
    const at = (key: string, ref: string, target: string): Ptr => ({ context: null, position: 0, ref, role: "observed", target });
    const inX1 = strict(lab("incoming", INCOMING_T.t, x1), pointers(INCOMING_T.t, x1, [at(x1, o1, tg.ext("at", L, C1))]), [O1]);
    both([inX1, bodyO2()], "passed");
    both([strict(lab("incoming", INCOMING_T.t, x2), pointers(INCOMING_T.t, x2, []), []), bodyO2()], "incomplete");
    both([strict(lab("incoming", INCOMING_T.t, x2), pointers(INCOMING_T.t, x2, [at(x2, o2, tg.ext("at", L, C2))]), [O2]), bodyO2()], "passed");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: coverage §4 in scope, the seven indexes and the edges of the input

describe("coverage §4: an answer changing under inspection", () => {
  const bodyA = () => strict(Q_BODY_A, BODY_A, [A]);
  const bodyO1 = () => strict(lab("body", REF_KEY_T, refKey(o1)), headers(REF_KEY_T, refKey(o1), [{ ref: o1, spec: O1_SPEC }]), [O1]);

  test("body(a) with H, then each second observation, in both orders", () => {
    // By hand: H establishes A, which implies its one pointer at pointers(a), its Header at
    // author(K) (A claims K) and its pointer at incoming Bool(true) with role x. Role y matches
    // nothing. A probe contributes and requires nothing.
    both([bodyA(), strict(Q_PTRS_A, PTRS_A, [A])], "passed");
    both([bodyA(), strict(Q_PTRS_A, EMPTY_PTRS)], "incomplete");
    both([bodyA(), strict(Q_AUTHOR, response(AUTHOR_KEY_T, HEADER_T, []))], "incomplete");
    const rx = incomingKey({ role: "x", target: tg.bool(true) });
    const ry = incomingKey({ role: "y", target: tg.bool(true) });
    both([bodyA(), strict(lab("incoming", INCOMING_T.rt, rx), pointers(INCOMING_T.rt, rx, []))], "incomplete");
    both([bodyA(), strict(lab("incoming", INCOMING_T.rt, ry), pointers(INCOMING_T.rt, ry, []))], "passed");
    both([bodyA(), probe(Q_PTRS_A, null)], "passed");
    both([bodyA(), probe(Q_PTRS_A, PTRS_A)], "passed"); // a complete probe as well
  });

  test("the empty pointers answer in another component is consistent; under another binding for the same coordinates it is not", () => {
    // By hand: source 54 is another scope, so A in source 53 implies nothing there. A second
    // binding with a different trust choice (J issues, K observes) has the same q and scope.
    both([bodyA(), strict(qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a)), EMPTY_PTRS)], "passed");
    both([bodyA(), strict(Q_PTRS_A, EMPTY_PTRS, [], { issuer: J })], "incomplete");
  });

  test("a single partial pointers(b) answer passes 3.20 and then fails here without another lookup", () => {
    // By hand: B supports position 0 and therefore implies position 1 too, within this one answer.
    const meter = new DemandsWork();
    const demands = passed([strict(Q_PTRS_B, PTRS_B0, [B])], meter);
    const lookups = meter.lookups;
    assert.deepEqual(checkImplied(demands, meter), { ok: false, reason: "incomplete" });
    assert.equal(meter.lookups, lookups);
    // The earlier success at B is kept: the handle still exposes the individually valid answer.
    const entry = demandAt(demands, 0);
    assert.ok(entry.mode === "strict");
    assert.equal(inspectResponse(entry.response).rows, 1);
    assert.equal(decide([strict(Q_PTRS_B, PTRS_B, [B])]), "passed");
  });

  test("each of the seven indexes as the question missing a row, each with a passing control", () => {
    const empty = (q: string, keyT: string, valueT: string) => strict(q, response(keyT, valueT, []));
    const cases: [string, () => Demand[], () => Demand[]][] = [
      ["body", () => [strict(Q_PTRS_A, PTRS_A, [A]), empty(Q_BODY_A, REF_KEY_T, HEADER_T)],
        () => [strict(Q_PTRS_A, PTRS_A, [A]), bodyA()]],
      ["pointers", () => [bodyA(), strict(Q_PTRS_A, EMPTY_PTRS)], () => [bodyA(), strict(Q_PTRS_A, PTRS_A, [A])]],
      ["incoming", () => [bodyA(), empty(lab("incoming", INCOMING_T.t, incomingKey({ target: tg.bool(true) })), INCOMING_T.t, POINTER_T)],
        () => [bodyA(), strict(lab("incoming", INCOMING_T.t, incomingKey({ target: tg.bool(true) })),
          pointers(INCOMING_T.t, incomingKey({ target: tg.bool(true) }), [{ context: null, position: 0, ref: a, role: "x", target: tg.bool(true) }]), [A])]],
      ["location", () => [bodyO1(), strict(Q_LOC, pointers(LOCATION_KEY_T, LOC, []))], () => [bodyO1(), strict(Q_LOC, LOC_O1, [O1])]],
      ["author", () => [bodyA(), empty(Q_AUTHOR, AUTHOR_KEY_T, HEADER_T)], () => [bodyA(), strict(Q_AUTHOR, AUTHOR_A, [A])]],
      ["proof", () => [strict(Q_PROOF_A, PR_P, [A]), strict(Q_PROOF_A, PR_P2, [A])],
        () => [strict(Q_PROOF_A, PR_P, [A]), strict(Q_PROOF_A, PR_P, [A])]],
      ["all", () => [strict(Q_ALL, ALL_A, [A]), strict(Q_BODY_B, BODY_B, [B])],
        () => [strict(Q_ALL, ALL_AB, [A, B]), strict(Q_BODY_B, BODY_B, [B])]],
    ];
    for (const [name, missing, control] of cases) {
      assert.equal(decide(missing()), "incomplete", name);
      assert.equal(decide(missing().reverse()), "incomplete", `${name} reversed`);
      assert.equal(decide(control()), "passed", `${name} control`);
    }
  });

  test("O1 only implies a location row at the exact scheme and locator and an author row for K", () => {
    // Moving the first 'a' of L to the scheme preserves their concatenation.
    for (const [scheme, locator] of [["at", L + "x"], ["AT", L], ["ata", L.slice(1)]] as const) {
      const key = locationKey(locator, scheme);
      both([bodyO1(), strict(lab("location", LOCATION_KEY_T, key), pointers(LOCATION_KEY_T, key, []))], "passed");
    }
    both([bodyO1(), strict(lab("author", AUTHOR_KEY_T, authorKey(J)), response(AUTHOR_KEY_T, HEADER_T, []))], "passed");
    both([bodyO1(), strict(Q_AUTHOR, response(AUTHOR_KEY_T, HEADER_T, []))], "incomplete");
  });

  test("a proof row alone requires the body's pointers too; the one-proof answers, then the full answer repeated", () => {
    // By hand: P's row is supported by A, which implies A's pointer at pointers(a).
    both([strict(Q_PROOF_A, PR_P, [A]), strict(Q_PTRS_A, EMPTY_PTRS)], "incomplete");
    both([strict(Q_PROOF_A, PR_P, [A]), strict(Q_PTRS_A, PTRS_A, [A])], "passed");
    both([strict(Q_PROOF_A, PR_P, [A]), strict(Q_PROOF_A, PR_P2, [A])], "incomplete");
    both([strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A]), strict(Q_PROOF_A, PR_CPP2, [A])], "passed");
  });

  test("empty and probe-only sequences, repeated identical demands and an unrelated scope between two disagreeing answers", () => {
    assert.equal(decide([]), "passed");
    assert.equal(decide([probe(Q_PTRS_A, PTRS_A)]), "passed");
    assert.equal(decide([probe(Q_PTRS_A, null), probe(Q_BODY_A, BODY_A)]), "passed");
    const same = bodyA();
    assert.equal(decide([same, same, same]), "passed");
    const partial = strict(Q_PTRS_B, PTRS_B0, [B]);
    assert.equal(decide([partial, partial]), "incomplete");
    // By hand: the middle answer is in source 54, unrelated to both sides in 53.
    const unrelated = strict(qHex("54", "01", "50", null, "body", REF_KEY_T, refKey(b)), BODY_B, [B]);
    both([bodyA(), unrelated, strict(Q_PTRS_A, EMPTY_PTRS)], "incomplete");
    both([bodyA(), unrelated, strict(Q_PTRS_A, PTRS_A, [A])], "passed");
  });

  test("a joint refusal already decides: it yields no Demands, so the row test never runs", () => {
    // 3.20 refuses a strict answer that was never delivered; there is no Demands to give this step.
    const bad: Demand = { ...(strict(Q_PTRS_A, PTRS_A, [A]) as Extract<Demand, { mode: "strict" }>), response: null };
    const r = compareDemands([bodyA(), bad]);
    assert.deepEqual(r, { ok: false, reason: "incomplete" });
  });
});

describe("validity at one Time: B at 0 and at 10", () => {
  // B has lower 0 and upper 10. At Time(0) it is valid: its Header exposes both of its pointers.
  // At Time(10) it is not: both answers are empty and pass.
  const atT = (at: bigint, index: string) => lab(index, REF_KEY_T, refKey(b), at);
  test("Time(0): B's Header beside an empty pointers answer is incomplete; with both pointers it passes", () => {
    both([strict(atT(0n, "body"), BODY_B, [B]), strict(atT(0n, "pointers"), EMPTY_PTRS)], "incomplete");
    both([strict(atT(0n, "body"), BODY_B, [B]), strict(atT(0n, "pointers"), PTRS_B, [B])], "passed");
  });
  test("Time(10) in a separate run: both empty answers pass, even with B supplied", () => {
    both([strict(atT(10n, "body"), EMPTY_BODY, [B]), strict(atT(10n, "pointers"), EMPTY_PTRS, [B])], "passed");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: the 21 Withdraw questions and the archive variations

describe("the 21 Withdraw questions together", () => {
  // Transcription by hand, as in 3.20: split the file (16 §1), recognize each observation and
  // receipt by prefix and take the 42 author proofs from the evaluation's tail.
  const withdrawal = readFileSync(new URL("handoff/withdrawal.cbor", new URL("../../vectors/alg2/", import.meta.url)));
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
  const fileProofs = new Map<string, Uint8Array>();
  for (let i = 0; i < 42; i += 1) {
    const p = tail.subarray(2 + i * 169 + 2, 2 + (i + 1) * 169);
    fileProofs.set(hex(p.subarray(69, 101)), p);
  }

  const src = { R: "52", E: "45", M: "4d", A: "41" } as const;
  type Comp = keyof typeof src;
  const q = (c: Comp, index: string, keyT: string, key: string) => qHex(src[c], c === "M" ? "02" : "01", "01", null, index, keyT, key);
  const inc = (role: string, target: string) => ar(ctxP(null), tx(role), tg.ref(target));
  const neg = (target: string) => ar(tx("negates"), tg.ref(target));
  const hr = (r: string, s: BodySpec) => row(refKey(r), header(r, s));
  const pr = (r: string, p: string, signer: string) => row(refKey(r), proofRow(p, r, signer));
  const NEG_EMPTY = response(INCOMING_T.rt, POINTER_T, []);
  const [pa, pb, pn] = [author(MA), author(MB), author(N)].map(hex) as [string, string, string];
  const QS: { q: string; resp: string; witnesses: Uint8Array[] }[] = [
    { q: q("R", "body", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, HEADER_T, [hr(o1, O1_SPEC)]), witnesses: [O1] },
    { q: q("R", "proof", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, PROOF_T, [pr(o1, O1_PROOF, K)]), witnesses: [O1] },
    { q: q("R", "pointers", REF_KEY_T, refKey(o1)), resp: response(REF_KEY_T, POINTER_T, [
      row(refKey(o1), pointer(null, 0, o1, "observed", tg.ext("at", L, C1))),
      row(refKey(o1), pointer(null, 1, o1, "elapsedMs", tg.num(1000, 1)))]), witnesses: [O1] },
    { q: q("E", "pointers", REF_KEY_T, refKey(e)), resp: response(REF_KEY_T, POINTER_T, [row(refKey(e), pointer(null, 0, e, "limitSeconds", tg.num(4, 5)))]), witnesses: [E] },
    { q: q("M", "incoming", INCOMING_T.crt, inc("measurement", o1)), resp: response(INCOMING_T.crt, POINTER_T, [
      row(inc("measurement", o1), pointer(null, 0, mb, "measurement", tg.ref(o1))),
      row(inc("measurement", o1), pointer(null, 0, ma, "measurement", tg.ref(o1)))]), witnesses: [MA, MB] },
    { q: q("M", "incoming", INCOMING_T.crt, inc("budget", e)), resp: response(INCOMING_T.crt, POINTER_T, [
      row(inc("budget", e), pointer(null, 1, mb, "budget", tg.ref(e))),
      row(inc("budget", e), pointer(null, 1, ma, "budget", tg.ref(e)))]), witnesses: [MA, MB] },
    { q: q("M", "body", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, HEADER_T, [hr(ma, MA_SPEC)]), witnesses: [MA] },
    { q: q("M", "proof", REF_KEY_T, refKey(ma)), resp: response(REF_KEY_T, PROOF_T, [pr(ma, pa, J)]), witnesses: [MA] },
    { q: q("M", "body", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, HEADER_T, [hr(mb, MB_SPEC)]), witnesses: [MB] },
    { q: q("M", "proof", REF_KEY_T, refKey(mb)), resp: response(REF_KEY_T, PROOF_T, [pr(mb, pb, J)]), witnesses: [MB] },
    { q: q("M", "body", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, HEADER_T, [hr(n, N_SPEC)]), witnesses: [N] },
    { q: q("M", "proof", REF_KEY_T, refKey(n)), resp: response(REF_KEY_T, PROOF_T, [pr(n, pn, J)]), witnesses: [N] },
    { q: q("M", "incoming", INCOMING_T.rt, neg(ma)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("M", "incoming", INCOMING_T.rt, neg(mb)), resp: response(INCOMING_T.rt, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]), witnesses: [N] },
    { q: q("M", "incoming", INCOMING_T.rt, neg(n)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, neg(ma)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, neg(mb)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "incoming", INCOMING_T.rt, neg(n)), resp: NEG_EMPTY, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(mb)), resp: EMPTY_BODY, witnesses: [] },
    { q: q("A", "body", REF_KEY_T, refKey(n)), resp: EMPTY_BODY, witnesses: [] },
    { q: q("A", "proof", REF_KEY_T, refKey(n)), resp: EMPTY_PROOF, witnesses: [] },
  ];
  /** The stipulated coverage of question i from the file, with extra strict candidates. */
  function demand(i: number, extra: Uint8Array[] = []): Demand {
    const x = QS[i]!;
    const o = observations.get(x.q)!;
    const rc = receipts.get(hex(o.subarray(o.length - 33, o.length - 1)))!;
    const held = new Map([[sha(o), o], [sha(rc), rc]]);
    const lookup: Lookup = (ref) => {
      const body = held.get(hex(ref));
      return body === undefined ? null : { bodies: [body], proofs: [fileProofs.get(hex(ref))!] };
    };
    return { mode: "strict", request: request(x.q), roster: [pin(K, J, o)], lookup, response: unhex(x.resp), candidates: [...x.witnesses, ...extra] };
  }
  const table = () => QS.map((_, i) => demand(i));

  test("table order and reversed: four scopes, 21 questions, 16 rows, 15 uses, five bodies and four proofs", () => {
    // By hand: scopes R, E, M (revision 02) and A. Uses: 0–3 one each, 4 and 5 two each, 6–11 and
    // 13 one each = 15. Distinct bodies: O1, E, a, b, n. Proof rows: 1, 7, 9 and 11, all distinct.
    // Only M has incoming questions with bodies: a and b have three positions, n one = 7 visits,
    // two forms (role and target, all three) = 14 lookups. Matches: 4 and 5 two each, 13 one.
    for (const reversed of [false, true]) {
      const demands = table();
      if (reversed) demands.reverse();
      const meter = new DemandsWork();
      assert.equal(decide(demands, meter), "passed");
      const w = meter.implied;
      assert.deepEqual(
        [w.positions, w.scopes, w.questions, w.uses, w.bodies, w.proofRows, w.proofs, w.visits, w.lookups, w.increments],
        [21, 4, 21, 15, 5, 4, 4, 7, 14, 5],
      );
      assert.equal(meter.response.rows, 16);
    }
  });

  // The archive variations, qualification 1 throughout the archive at revision 01.
  const BODY_M_Q = (revision = "01", cutoffs: readonly (readonly [number, number, boolean])[] = [], source = "41", boundary = "01") =>
    qA("body", REF_KEY_T, refKey(m), revision, cutoffs, source, boundary);
  const bodyM = (o: { revision?: string; cutoffs?: readonly (readonly [number, number, boolean])[]; source?: string; boundary?: string; issuer?: string } = {}) =>
    strict(BODY_M_Q(o.revision, o.cutoffs, o.source, o.boundary), BODY_M, [M], { qual: "01", ...(o.issuer === undefined ? {} : { issuer: o.issuer }) });
  /** Question 17 with another cutoff array: fresh coverage for its empty answer. */
  const q17 = (cutoffs: readonly (readonly [number, number, boolean])[], resp = NEG_EMPTY, candidates: Uint8Array[] = [], revision = "01") =>
    strict(qA("incoming", INCOMING_T.rt, NEG_N, revision, cutoffs), resp, candidates, { qual: "01" });
  const with17 = (replacement: Demand | null, ...extra: Demand[]) => {
    const demands = table();
    if (replacement !== null) demands[17] = replacement;
    return [...demands, ...extra];
  };

  test("m unused for 17 passes; body(m) in the archive at 01 is incomplete, also under another binding", () => {
    // By hand: m supports no row of 17, so it implies nothing. Its Header establishes m in A at
    // revision 01, and m's position 0 negates n: 17 must hold it.
    const unused = table();
    unused[17] = demand(17, [M]);
    both(unused, "passed");
    both(with17(null, bodyM()), "incomplete");
    both(with17(null, bodyM({ issuer: J })), "incomplete");
  });

  test("the Header under revision 02, another source or another boundary passes", () => {
    both(with17(null, bodyM({ revision: "02" })), "passed");
    both(with17(null, bodyM({ source: "42" })), "passed");
    both(with17(null, bodyM({ boundary: "02" })), "passed");
  });

  test("cutoffs: [3,0,true] alone passes; on both sides incomplete; other arrays and ops stay separate", () => {
    // By hand: a cutoff array is part of the scope even when it admits the untimed m.
    both(with17(null, bodyM({ cutoffs: [[3, 0, true]] })), "passed");
    both(with17(q17([[3, 0, true]]), bodyM({ cutoffs: [[3, 0, true]] })), "incomplete");
    both(with17(q17([[3, 1, true]]), bodyM({ cutoffs: [[3, 0, true]] })), "passed");
    both(with17(q17([[3, 0, false]]), bodyM({ cutoffs: [[3, 0, true]] })), "passed");
    both(with17(q17([[4, 0, true]]), bodyM({ cutoffs: [[3, 0, true]] })), "passed"); // the op alone
    // A qualification change still fails earlier at 3.20, whatever the cutoffs.
    const r = compareDemands(with17(null, strict(BODY_M_Q("01", [[3, 0, true]]), BODY_M, [M], { qual: "02" })));
    assert.deepEqual(r, { ok: false, reason: "incomplete" });
  });

  test("Restore: revision 02 for both questions with the positive answer at 17 passes; an empty one does not", () => {
    // By hand: m alone supports both rows. Without its row, 17 lacks what m implies.
    both([bodyM({ revision: "02" }), q17([], NEG_N_M, [M], "02")], "passed");
    both([bodyM({ revision: "02" }), q17([], NEG_EMPTY, [], "02")], "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: target variants, exact keys, ownership and handles

describe("all ten Target variants in incoming, one field at a time", () => {
  const TWO60 = 1n << 60n;
  const BIG = (1n << 64n) + 5n;
  // W claims K: one pointer per variant, role v, no context. Entity, Ref and Key share a's octets.
  const right = [
    tg.bool(true), tg.num(TWO60 + 1n, TWO60), tg.text("﻿t"), tg.bytes("a/b", "01"), tg.time(5), tg.entity(a), tg.ref(a), tg.key(a),
    tg.ext("s", "l", "v"), tg.occ(a, BIG),
  ];
  // Each nonmatching key changes one field of one variant, or keeps the octets under another tag.
  const wrong = [
    tg.bool(false),
    tg.num(TWO60 + 3n, TWO60), tg.num(1, 1), // neighbours that round together as doubles
    tg.text("t"), tg.text("﻿u"), tg.bytes("text/plain", hex(Buffer.from("﻿t", "utf8"))),
    tg.bytes("a/c", "01"), tg.bytes("a/b", "02"), tg.bytes("a/b", ""), tg.time(6), tg.num(5, 1),
    tg.entity(b), tg.ref(b), tg.key(b), tg.entity(hex(Buffer.from(a, "hex").subarray(0, 31))),
    tg.ext("s", "l", "w"), tg.ext("t", "l", "v"), tg.ext("s", "m", "v"), tg.ext("s", "l", ""),
    tg.occ(a, BIG + 1n), tg.occ(a, 5), tg.occ(b, BIG),
  ];
  const W_SPEC: BodySpec = { pointers: right.map((target) => ["v", target, null] as const) };
  const W = unhex(bodyHex(W_SPEC));
  const w = sha(W);
  const wp = (i: number): Ptr => ({ context: null, position: i, ref: w, role: "v", target: right[i]! });
  const pointersW = () => strict(lab("pointers", REF_KEY_T, refKey(w)), pointers(REF_KEY_T, refKey(w), right.map((_, i) => wp(i))), [W]);
  const incomingAt = (target: string, rows: Ptr[]) => {
    const key = incomingKey({ target });
    return strict(lab("incoming", INCOMING_T.t, key), pointers(INCOMING_T.t, key, rows), rows.length > 0 ? [W] : []);
  };

  test("each variant: its matching question needs its row; every one-field change matches nothing", () => {
    // Ask each miss alone. If a key drops a field, the matching question
    // in the combined run can receive the only increment and hide the error.
    for (const [i, t] of wrong.entries()) {
      assert.equal(decide([pointersW(), incomingAt(t, [])]), "passed", `nonmatching target ${i}`);
    }
    // By hand: W implies exactly row i at the tagged target right[i], and no row at any key in
    // wrong. All matching and nonmatching questions together pass.
    both([pointersW(), ...right.map((t, i) => incomingAt(t, [wp(i)])), ...wrong.map((t) => incomingAt(t, []))], "passed");
    for (let i = 0; i < right.length; i += 1) {
      assert.equal(decide([pointersW(), incomingAt(right[i]!, [])]), "incomplete", `variant ${i}`);
    }
  });

  test("role and context: ('ab','c') and ('a','bc') at a common Ref; omitted, None and Some stay distinct", () => {
    // V2 has one pointer: role ab, target R, context Some("c").
    const V_SPEC: BodySpec = { pointers: [["ab", R, "c"]] };
    const V2 = unhex(bodyHex(V_SPEC));
    const v2 = sha(V2);
    const only: Ptr = { context: "c", position: 0, ref: v2, role: "ab", target: R };
    const pv = () => strict(lab("pointers", REF_KEY_T, refKey(v2)), pointers(REF_KEY_T, refKey(v2), [only]), [V2]);
    const ask = (k: { context?: string | null; role?: string }, hit: boolean) => {
      const key = incomingKey({ ...k, target: R });
      const keyT = k.context === undefined ? (k.role === undefined ? INCOMING_T.t : INCOMING_T.rt) : k.role === undefined ? INCOMING_T.ct : INCOMING_T.crt;
      return strict(lab("incoming", keyT, key), pointers(keyT, key, hit ? [only] : []), hit ? [V2] : []);
    };
    // Questions that V2 cannot match: empty passes.
    for (const k of [{ role: "a", context: "bc" }, { role: "a" }, { context: "bc" }, { context: null }, { role: "ab", context: null }, { role: "a", context: "c" }]) {
      both([pv(), ask(k, false)], "passed");
    }
    // Questions that V2 matches: empty fails, its row passes.
    for (const k of [{ role: "ab", context: "c" }, { role: "ab" }, { context: "c" }, {}]) {
      both([pv(), ask(k, false)], "incomplete");
      both([pv(), ask(k, true)], "passed");
    }
  });
});

describe("ownership, handles and repeated use", () => {
  test("opening a response never passes private state to a caller's array methods", () => {
    const good = passed([nine("body")]);
    const entry = demandAt(good, 0);
    assert.ok(entry.mode === "strict");
    const positions = [entry];
    // A caller's map could keep the callback result, including the decoded body.
    Object.defineProperty(positions, "map", { get() { assert.fail("used caller's map"); } });
    assert.equal(runImplied(positions, new ImpliedWork()), true);
    const other = nine("rxn").request;
    assert.throws(() => runImplied([{ ...entry, request: other }], new ImpliedWork()), TypeError);
    assert.equal(checkImplied(good).ok, true);
  });

  test("the scope ends after the complete time item on both request paths", () => {
    // Compare the split directly. An evaluation has only one clock.
    const suffix = tx("body") + ar(REF_KEY_T, refKey(b));
    for (const at of [null, 0n, 10n, -(1n << 70n)]) {
      const q = lab("body", REF_KEY_T, refKey(b), at, [[3, 0, true]]);
      const decoded = request(q);
      const made = makeRequest(inspectRequest(decoded));
      assert.ok(made.ok);
      for (const handle of [decoded, made.request]) {
        const { scope, question } = requestScope(handle);
        assert.equal(hex(Buffer.from(scope, "latin1")), q.slice(0, -suffix.length));
        assert.equal(hex(Buffer.from(question, "latin1")), suffix);
      }
    }
  });

  test("changed inspection copies and inputs, repeated calls and a reused meter leave each decision unchanged", () => {
    const tCopy = new Uint8Array(T);
    const demands = NAMES.map((k) => nine(k, NINE[k].resp, k === "ryc" ? [] : [tCopy]));
    const meter = new DemandsWork();
    const good = passed(demands, meter);
    const bad = passed([nine("rxn", PARTIAL_RXN, [tCopy])]);
    tCopy.fill(0); // the caller's candidate, after the comparison
    for (const d of demands) if (d.mode === "strict") d.response?.fill(0);
    for (let i = 0; i < demandCount(good); i += 1) {
      const entry = demandAt(good, i);
      if (entry.mode !== "strict") continue;
      const f = inspectResponse(entry.response);
      f.bytes.fill(0);
      f.digest.fill(0);
      for (const x of f.bodies) { x.bytes.fill(0); x.ref.fill(0); }
      if (f.rows > 0) rowEvidence(entry.response, 0).body.fill(0);
    }
    for (let round = 0; round < 3; round += 1) {
      assert.deepEqual(checkImplied(good, meter), { ok: true, demands: good });
      assert.deepEqual(checkImplied(bad, meter), { ok: false, reason: "incomplete" });
    }
    assert.equal(meter.implied.checks, 6);
    assert.equal(meter.implied.visits, 3 * 6 + 3 * 6);
  });

  test("forged handles and meters throw TypeError; a shadowed meter getter changes nothing", () => {
    const good = passed([nine("body")]);
    for (const x of [{}, null, "x", Object.create(Demands.prototype), new Proxy(good, {})]) {
      assert.throws(() => checkImplied(x as Demands), TypeError);
    }
    for (const m of [{}, Object.create(DemandsWork.prototype), { implied: new DemandsWork().implied }]) {
      assert.throws(() => checkImplied(good, m as DemandsWork), TypeError);
    }
    class Shadow extends DemandsWork {
      override get implied(): ImpliedWork { throw new Error("read a shadowed getter"); }
    }
    assert.deepEqual(checkImplied(good, new Shadow()), { ok: true, demands: good });
  });

  test("no lookup runs after 3.20: lookup counts are unchanged and throwing lookups are never called", () => {
    let armed = false;
    const guard = (d: Demand): Demand => ({ ...d, lookup: (ref) => (armed ? assert.fail("a lookup after 3.20") : d.lookup(ref)) });
    const demands = [...NAMES.map((k) => guard(nine(k))), guard(nine("rxn", PARTIAL_RXN))];
    const meter = new DemandsWork();
    const result = passed(demands, meter);
    const before = [meter.lookups, allCalls.reduce((s, c) => s + c.length, 0)];
    armed = true;
    assert.deepEqual(checkImplied(result, meter), { ok: false, reason: "incomplete" });
    assert.deepEqual([meter.lookups, allCalls.reduce((s, c) => s + c.length, 0)], before);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: bounded work

describe("work", () => {
  // 4,096 copies of A's pointer (3.19): one body and its full pointers answer.
  const Z_SPEC: BodySpec = { pointers: Array.from({ length: 4_096 }, () => ["x", tg.bool(true), null] as const) };
  const Z = unhex(bodyHex(Z_SPEC));
  const z = sha(Z);
  const zp = (i: number): Ptr => ({ context: null, position: i, ref: z, role: "x", target: tg.bool(true) });
  const all4096 = Array.from({ length: 4_096 }, (_, i) => zp(i));
  const fullZ = () => strict(lab("pointers", REF_KEY_T, refKey(z)), pointers(REF_KEY_T, refKey(z), all4096), [Z]);

  test("4,096 equal pointers with 128 distinct empty incoming questions at nonmatching roles: one walk", () => {
    assert.deepEqual([Z.length, unhex(pointers(REF_KEY_T, refKey(z), all4096)).length], [28_745, 335_698]);
    const empties = Array.from({ length: 128 }, (_, i) => {
      const key = incomingKey({ role: `r${i}`, target: tg.bool(true) });
      return strict(lab("incoming", INCOMING_T.rt, key), pointers(INCOMING_T.rt, key, []));
    });
    const meter = new DemandsWork();
    assert.equal(decide([fullZ(), ...empties], meter), "passed");
    const w = meter.implied;
    // By hand: one scope, 129 questions, Z walked once: 4,096 visits, one role key each, no match.
    assert.deepEqual([w.scopes, w.questions, w.uses, w.bodies, w.visits, w.lookups, w.increments], [1, 129, 1, 1, 4_096, 4_096, 0]);
    assert.ok(w.lookups <= 5 * 4_096);
  });

  test("a matching question repeated at three positions needs no other walk", () => {
    const key = incomingKey({ role: "x", target: tg.bool(true) });
    const match = () => strict(lab("incoming", INCOMING_T.rt, key), pointers(INCOMING_T.rt, key, all4096), [Z]);
    const meter = new DemandsWork();
    assert.equal(decide([fullZ(), match(), match(), match()], meter), "passed");
    const w = meter.implied;
    assert.deepEqual([w.positions, w.questions, w.uses, w.bodies, w.visits, w.lookups, w.increments], [4, 2, 4, 1, 4_096, 4_096, 4_096]);
  });

  test("65,536 copies of A's pointer: its Header beside an empty pointers answer is incomplete without forming the set", () => {
    const BIG_SPEC: BodySpec = { pointers: Array.from({ length: 65_536 }, () => ["x", tg.bool(true), null] as const) };
    const BIG = unhex(bodyHex(BIG_SPEC));
    assert.equal(BIG.length, 458_827);
    const big = sha(BIG);
    const meter = new DemandsWork();
    const result = passed([
      strict(lab("body", REF_KEY_T, refKey(big)), headers(REF_KEY_T, refKey(big), [{ ref: big, spec: BIG_SPEC }]), [BIG]),
      strict(lab("pointers", REF_KEY_T, refKey(big)), EMPTY_PTRS),
    ], meter);
    assert.deepEqual(checkImplied(result, meter), { ok: false, reason: "incomplete" });
    const w = meter.implied;
    // The pointers question reads the body's pointer count; nothing is walked or matched.
    assert.deepEqual([w.uses, w.bodies, w.visits, w.lookups, w.increments], [1, 1, 0, 0, 0]);
    assert.equal(meter.response.pointersRetained, 65_536);
  });

  // X(w) = 256^(w−1) has w magnitude octets: a reduced pair of a power of two over an odd number.
  const X = (width: number) => 1n << BigInt(8 * (width - 1));
  const WIDE_SPEC: BodySpec = { pointers: [["x", tg.num(X(1_023), X(1_025) + 1n), null]] };
  const WIDE = unhex(bodyHex(WIDE_SPEC));
  const wide = sha(WIDE);
  const wideHeader = () => strict(lab("body", REF_KEY_T, refKey(wide)), headers(REF_KEY_T, refKey(wide), [{ ref: wide, spec: WIDE_SPEC }]), [WIDE]);

  test("the 1,023 by 1,025 octet Header on a spent meter: the step passes with no fraction, hash or verification", () => {
    const meter = new DemandsWork();
    const result = passed([wideHeader()], meter);
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    const spent = [meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies];
    assert.deepEqual(checkImplied(result, meter), { ok: true, demands: result });
    assert.deepEqual([meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies], spent);
  });

  test("reuse on refusal: an empty pointers answer beside it refuses each time and spends nothing", () => {
    const meter = new DemandsWork();
    const result = passed([wideHeader(), strict(lab("pointers", REF_KEY_T, refKey(wide)), EMPTY_PTRS)], meter);
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    const spent = [meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies];
    for (let i = 0; i < 2; i += 1) {
      assert.deepEqual(checkImplied(result, meter), { ok: false, reason: "incomplete" });
      assert.deepEqual([meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies], spent);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test is small, runs alone and catches one named mutant.

describe("named faults", () => {
  const bodyA = () => strict(Q_BODY_A, BODY_A, [A]);

  test("fault: checking only between answers", () => {
    // One answer, one witness: T implies position 3 inside the same answer.
    assert.equal(decide([nine("rxn", PARTIAL_RXN)]), "incomplete");
  });

  test("fault: using all delivered candidates", () => {
    // T is delivered but supports no row, so it implies nothing.
    assert.equal(decide([nine("rxn", EMPTY_CRT, [T])]), "passed");
  });

  test("fault: treating a probe as an empty answer", () => {
    assert.equal(decide([bodyA(), probe(Q_PTRS_A, PTRS_A)]), "passed");
  });

  test("fault: ignoring an alias", () => {
    // Another binding for the same coordinates is the same view.
    assert.equal(decide([bodyA(), strict(Q_PTRS_A, EMPTY_PTRS, [], { issuer: J })]), "incomplete");
  });

  test("fault: merging cutoff scopes", () => {
    const cut = lab("body", REF_KEY_T, refKey(a), null, [[3, 0, true]]);
    assert.equal(decide([strict(cut, BODY_A, [A]), strict(Q_PTRS_A, EMPTY_PTRS)]), "passed");
  });

  test("fault: comparing only received counts", () => {
    // One row on each side, different proofs.
    assert.equal(decide([strict(Q_PROOF_A, PR_P, [A]), strict(Q_PROOF_A, PR_P2, [A])]), "incomplete");
  });

  test("fault: counting repeated bodies twice", () => {
    assert.equal(decide([strict(Q_AUTHOR, AUTHOR_A, [A]), strict(Q_AUTHOR, AUTHOR_A, [A])]), "passed");
  });

  test("fault: collapsing pointer positions", () => {
    const TWO: BodySpec = { pointers: [["x", tg.bool(true), null], ["x", tg.bool(true), null]] };
    const body = unhex(bodyHex(TWO));
    const r = sha(body);
    const one = pointers(REF_KEY_T, refKey(r), [{ context: null, position: 0, ref: r, role: "x", target: tg.bool(true) }]);
    assert.equal(decide([strict(lab("pointers", REF_KEY_T, refKey(r)), one, [body])]), "incomplete");
  });

  test("fault: treating omitted context as None", () => {
    // Incoming R without a context constraint also implies 1 and 5, which have Some contexts.
    assert.equal(decide([nine("r", pointers(INCOMING_T.t, K_R, tp(0, 2, 3)))]), "incomplete");
  });

  test("fault: matching constraints on different occurrences", () => {
    // T has role y and context Some("c") only at different positions.
    assert.equal(decide([nine("pointers"), nine("ryc")]), "passed");
  });

  test("fault: ignoring the External version in incoming", () => {
    const x1 = incomingKey({ target: tg.ext("at", L, C1) });
    const inX1 = strict(lab("incoming", INCOMING_T.t, x1),
      pointers(INCOMING_T.t, x1, [{ context: null, position: 0, ref: o1, role: "observed", target: tg.ext("at", L, C1) }]), [O1]);
    const bodyO2 = strict(lab("body", REF_KEY_T, refKey(o2)), headers(REF_KEY_T, refKey(o2), [{ ref: o2, spec: O2_SPEC }]), [O2]);
    assert.equal(decide([inX1, bodyO2]), "passed");
  });

  test("fault: requiring one version for location", () => {
    const bodyO2 = strict(lab("body", REF_KEY_T, refKey(o2)), headers(REF_KEY_T, refKey(o2), [{ ref: o2, spec: O2_SPEC }]), [O2]);
    assert.equal(decide([strict(Q_LOC, LOC_O1, [O1]), bodyO2]), "incomplete");
  });

  test("fault: counting proofs by signer", () => {
    // P and P2 are both by K: with C there are three proofs by two signers, one missing on each side.
    assert.equal(decide([strict(Q_PROOF_A, proofs(a, [[P, K], [C, J]]), [A]), strict(Q_PROOF_A, proofs(a, [[P2, K], [C, J]]), [A])]), "incomplete");
  });

  test("fault: ignoring co-signatures", () => {
    // J's co-signature C on A is a verified proof like any other.
    assert.equal(decide([strict(Q_PROOF_A, PR_C, [A]), strict(Q_PROOF_A, PR_P, [A])]), "incomplete");
  });

  test("fault: rescanning pointers for every question", () => {
    const meter = new DemandsWork();
    assert.equal(decide(NAMES.map((k) => nine(k)), meter), "passed");
    assert.equal(meter.implied.visits, 6);
  });
});
