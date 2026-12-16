// Slice 3.23 (docs/alg2/3-23-strict.md): who supplied each row of a strict read? The union of one
// strict read (spec/alg2/04-coverage.md §4) over already compared demands, after the implied-row
// test of 3.21, with every contribution and every completed miss kept.
//
// Every request, body, typed response, receipt, observation and proof below is assembled by the
// hand encoder and signer of ./hand.ts (02 §1, 03 §§1–2, 05 §§1–3, 06 §§1–2), or transcribed from
// the withdrawal file by hand. Each of the 11 published lengths and hashes of coverage §10 is
// checked against hand bytes before the witness sees anything. Each expected union is
// hand-encoded with its rows already in chapter 01 order, and each expected range, group, miss,
// node count and comparison bound is derived by hand in the comment beside it. Every case first
// passes the 3.20 comparison through genuine handles with real author proofs and the landed
// proof checker.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { compareDemands, type Demand, demandAt, Demands, DemandsWork } from "../src/demands.ts";
import { assembleReports, inspectReports } from "../src/probe.ts";
import { decodeRequest, encodeRequest, type IndexName, type Request, RequestWork } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import {
  assembleStrict, contributorsAt, inspectStrict, isStrictRead, StrictRead, strictDemand, strictMisses, strictRange,
  strictValue, type StrictResult,
} from "../src/strict.ts";
import {
  buildUnion, checkExpression, checkOperation, decodeValue, encodeValue, ExpressionWork, inspectValue, makeValue, runExpression,
  runOperation, type Value, ValueWork, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  A, A_SPEC, ALL_KEY, ALL_KEY_T, ar, author, AUTHOR_KEY_T, authorKey, B, B_SPEC, bodyHex, bs, C, C1, C2, clean, COVERAGE,
  ctxP, header, HEADER_T, hex, INCOMING_T, incomingKey, J, K, L, lab, LOCATION_KEY_T, locationKey, M, m, ma, mb, N, n,
  O1, O1_SPEC, o1, OBSERVATION, observation, P, P2, pointer, POINTER_T, PROOF_T, proofRow, Q, qHex, rec, receipt,
  REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap, a, b, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
/** A standalone Set(R) of keys already in order. */
const keySet = (keyT: string, keys: readonly string[]) => HEAD + ar("0d", keyT) + ar(...keys);
const utf8hex = (s: string) => Buffer.from(s, "utf8").toString("hex");

// The handoff (coverage §10 "One withdrawal, two copies"). Keys by Ref sort b, a, n.
const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
/** N: the row at b from n's pointer 0. D: the row at n from m's pointer 0. */
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);
const N_AND_D = response(RT, POINTER_T, [ROW_N, ROW_D]);

// Two signatures by one key: Ref of B before Ref of A; proof contents C < P < P2 at A.
const PR = (r: string, proof: string, signer: string) => row(refKey(r), proofRow(proof, r, signer));
const PROOF_EMPTY = response(REF_KEY_T, PROOF_T, []);
const Q_AT_B = response(REF_KEY_T, PROOF_T, [PR(b, Q, K)]);
const P_P2 = response(REF_KEY_T, PROOF_T, [PR(a, P, K), PR(a, P2, K)]);
const C_P = response(REF_KEY_T, PROOF_T, [PR(a, C, J), PR(a, P, K)]);
const C_P2 = response(REF_KEY_T, PROOF_T, [PR(a, C, J), PR(a, P2, K)]);
const ONLY_P2 = response(REF_KEY_T, PROOF_T, [PR(a, P2, K)]);
const FOUR = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K), PR(a, P2, K)]);

// T from coverage §8: positions 0..5 by K, no times. R = Ref(a), N = Entity with the same 32 octets.
const R_T = tg.ref(a);
const N_T = tg.entity(a);
const T_SPEC: BodySpec = {
  pointers: [["x", R_T, null], ["x", R_T, "c"], ["y", R_T, null], ["x", R_T, null], ["x", N_T, null], ["y", R_T, "d"]],
};
const T = unhex(bodyHex(T_SPEC));
const t = sha(T);
const K_N = incomingKey({ target: N_T });
const K_R = incomingKey({ target: R_T });
const tRow = (key: string, i: number) => row(key, pointer(T_SPEC.pointers[i]![2], i, t, T_SPEC.pointers[i]![0], T_SPEC.pointers[i]![1]));
// At R by hand: context None first (0, 2, 3), then Some("c") at 1 and Some("d") at 5.
const AT_N = response(INCOMING_T.t, POINTER_T, [tRow(K_N, 4)]);
const AT_R = response(INCOMING_T.t, POINTER_T, [0, 2, 3, 1, 5].map((i) => tRow(K_R, i)));
const AT_R_NO3 = response(INCOMING_T.t, POINTER_T, [0, 2, 1, 5].map((i) => tRow(K_R, i)));
const T_EMPTY = response(INCOMING_T.t, POINTER_T, []);
// Entity (variant 05) sorts before Ref (06), so N's key comes first.
const T_UNION = response(INCOMING_T.t, POINTER_T, [tRow(K_N, 4), ...[0, 2, 3, 1, 5].map((i) => tRow(K_R, i))]);

const TABLE: [string, string, number, string][] = [
  ["Start, also no keys of that type", NEG_EMPTY, 114, "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768"],
  ["Withdraw", ONLY_N, 243, "984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07"],
  ["Restore and Copy", N_AND_D, 372, "2db2063f2b822a2f0c56b920e43085f218e9a300c8efcd2b26257ce971024e18"],
  ["Keys projected at Restore and Copy", keySet(RT, [neg(mb), neg(n)]), 141, "34b1811e652341464b5672fc0c75104594db41467da5d466bf46f21cbbdbc5ac"],
  ["Q at B", Q_AT_B, 374, "27b2e99db09b8cf809ba72152c084f5654719224ce8a8028dbde34340aaaddbd"],
  ["P, P2 at A", P_P2, 666, "214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2"],
  ["C, P at A", C_P, 666, "79d9bbcf90aba56b5562b5d5d165629c06e6a85c97fd7601315ef74d5301e6e7"],
  ["C, P2 at A", C_P2, 666, "3c093df58f5b7c27d3f78c2a7cf26ffa6a0ec963975207ac3685401093f486e9"],
  ["Q, C, P, P2 union", FOUR, 1_250, "115cf21b5fd919f4cbdea83f3d5491dcac55304191f55453c291de5a3b5fcf91"],
  ["Keys projected from the four proofs", keySet(REF_KEY_T, [refKey(b), refKey(a)]), 111, "183e2a1920047d36dbfc3ed0195d2b077de3b554a40899a9f9559bb8a59bc866"],
  ["Incoming at N and R from T", T_UNION, 801, "9fbe25fd961fd066ed6c686c54f4d104054b5b17eb7a2bc846e00de2bdcbaa07"],
];
const published = (name: string) => TABLE.find((x) => x[0] === name)![1];

describe("coverage §10 lengths and hashes, by hand", () => {
  test("all 11 sets of the table", () => {
    assert.equal(TABLE.length, 11);
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the orders behind them: b < a < n by Ref, B before A, C < P < P2, Entity before Ref", () => {
    assert.ok(mb < ma && ma < n);
    assert.ok(b < a, "Ref of B sorts before Ref of A");
    assert.ok(clean(C) < clean(P) && clean(P) < clean(P2), "J's key 3d… before K's d7…, then signature 7b… before ef…");
    // Within §6 the explicit empty response, 13's answer and the archive's Restore answer.
    assert.deepEqual([unhex(ONLY_D).length, sha(ONLY_D)], [243, "6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2"]);
    assert.equal(T.length, 313);
  });
});

// ---------------------------------------------------------------------------------------------
// Witness helpers

const request = (h: string): Request => {
  const r = decodeRequest(unhex(h), new RequestWork());
  assert.ok(r.ok, "fixture request");
  return r.request;
};
const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const TEXT: ValueType = { kind: "text" };
const TARGET: ValueType = { kind: "target" };
const OPT_TEXT: ValueType = { kind: "option", of: TEXT };
const recT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const SCHEMA = {
  ref: recT(["ref", { kind: "ref" }]),
  author: recT(["author", { kind: "key" }]),
  all: recT(),
  location: recT(["locator", TEXT], ["scheme", TEXT]),
  t: recT(["target", TARGET]),
  rt: recT(["role", TEXT], ["target", TARGET]),
  ct: recT(["context", OPT_TEXT], ["target", TARGET]),
  crt: recT(["context", OPT_TEXT], ["role", TEXT], ["target", TARGET]),
};
const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
const negK = (h: string): ValueInput => [["role", { kind: "text", value: "negates" }], ["target", refT(h)]];
const refK = (h: string): ValueInput => [["ref", refT(h)]];
function keys(schema: ValueType, input: readonly ValueInput[], meter = new ValueWork()): Value {
  const r = makeValue(T_SET(schema), input, meter);
  assert.ok(r.ok, "fixture keys");
  return r.value;
}
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

function passed(demands: Demand[], meter?: DemandsWork): Demands {
  const r = compareDemands(demands, meter);
  assert.ok(r.ok, `expected a passed comparison, got ${r.ok ? "" : r.reason}`);
  return r.demands;
}
const refused = (demands: Demand[]) => {
  const r = compareDemands(demands);
  return r.ok ? "passed" : r.reason;
};
function strictOk(result: StrictResult): StrictRead {
  assert.ok(result.ok, "expected a strict read");
  return result.read;
}
function read(index: IndexName, k: Value, names: string[], demands: Demand[], meter?: DemandsWork): StrictRead {
  return strictOk(assembleStrict(index, k, names, passed(demands, meter), meter));
}

/** Everything a reader can see about a run, by direct access. */
function summary(run: StrictRead) {
  const f = inspectStrict(run);
  const k = inspectValue(f.keys).value as readonly unknown[];
  return {
    bytes: bytesOf(f.value),
    ranges: k.map((_, i) => { const r = strictRange(run, i); return [r.start, r.end]; }),
    groups: Array.from({ length: f.rows }, (_, r) => contributorsAt(run, r).map((x) => [x.demand, x.row])),
    misses: strictMisses(run),
  };
}

/** A recording lookup over a fixed snapshot. Armed, it throws on any call. */
function holdings(bodies: Uint8Array[], proofs: Uint8Array[] = bodies.map(author)) {
  const held = new Map<string, { bodies: Uint8Array[]; proofs: Uint8Array[] }>();
  const at = (r: string) => {
    let h = held.get(r);
    if (h === undefined) held.set(r, (h = { bodies: [], proofs: [] }));
    return h;
  };
  for (const body of bodies) at(sha(body)).bodies.push(body);
  for (const p of proofs) at(hex(p.subarray(69, 101))).proofs.push(p);
  const state = { armed: false, calls: 0 };
  const lookup: Lookup = (ref) => {
    if (state.armed) throw new Error("a lookup after the comparison");
    state.calls += 1;
    const h = held.get(hex(ref));
    return h === undefined ? null : { bodies: [...h.bodies], proofs: [...h.proofs] };
  };
  return { lookup, state };
}
const pin = (issuer: string, observer: string, obs: Uint8Array): RosterEntry =>
  ({ issuer: unhex(issuer), pin: { observer: unhex(observer), observation: unhex(sha(obs)) } });

let tokens = 0x3100;
const token = () => (++tokens).toString(16).padStart(4, "0");
/** K's fresh receipt [q, qual, answer] observed by J under a fresh token, with its lookup. */
function cover(q: string, answer: string | null, qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, answer));
  const o = wrap(J, OBSERVATION, observation(q, K, token(), [sha(z)]));
  const h = holdings([o, z]);
  return { roster: [pin(K, J, o)], lookup: h.lookup, h, o, z };
}
/** A strict demand whose fresh complete receipt commits to resp. */
function strict(q: string, resp: string, candidates: Uint8Array[] = [], qual = "01"): Demand {
  const c = cover(q, sha(resp), qual);
  return { mode: "strict", request: request(q), roster: c.roster, lookup: c.lookup, response: unhex(resp), candidates };
}
/** The same, keeping its holdings so a test can arm them. */
function strictH(q: string, resp: string, candidates: Uint8Array[] = []) {
  const c = cover(q, sha(resp));
  const demand: Demand = { mode: "strict", request: request(q), roster: c.roster, lookup: c.lookup, response: unhex(resp), candidates };
  return { demand, h: c.h };
}
/** A probe with the same kind of fresh coverage. */
function probeOf(q: string, answer: string | null): Demand {
  const c = cover(q, answer);
  return { mode: "probe", request: request(q), roster: c.roster, lookup: c.lookup };
}
/** A request at a source given by the UTF-8 bytes of a component name: revision 01, boundary 01, history. */
const named = (name: string, index: string, keyT: string, key: string, revision = "01", cutoffs: readonly (readonly [number, number, boolean])[] = []) =>
  qHex(utf8hex(name), revision, "01", null, index, keyT, key, cutoffs);

// Relational helpers: project with links.
function projectWith(v: Value, expression: unknown) {
  const type = inspectValue(v).type;
  const op = checkOperation(["project", ["R"], expression], [["R", "relation", type]]);
  assert.ok(op.ok, "project checks");
  const r = runOperation(op.operation, [["R", v]]);
  assert.ok(r.ok, "project runs");
  const l = r.run.links();
  assert.equal(l.kind, "project");
  return { value: r.run.result, groups: l.kind === "project" ? l.contributors : [], nodes: r.run.resultNodes };
}
const toKeys = (v: Value) => projectWith(v, ["field", ["row"], "key"]);

// ---------------------------------------------------------------------------------------------
// Evidence 1 and 2: one withdrawal, two copies

const FILE = withdrawalEvidence();
/** Questions 12–17 of coverage §6 at revision rev of M (source 4d) or A (source 41). */
const qH = (c: "M" | "A", target: string, rev: string) => qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(target));
const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};
/** The file's question i (M at revision 02, A at 01) with its observation and receipt. */
function fileEvidence(i: number) {
  const q = qH(SIX[i]!.c, SIX[i]!.t, SIX[i]!.c === "M" ? "02" : "01");
  const o = FILE.observations.get(clean(q))!;
  const z = FILE.receipts.get(hex(o.subarray(o.length - 33, o.length - 1)))!;
  return { q, o, z };
}
/** Question i from the file as a strict demand. 13 answers N with body n; all others are empty. */
function fileStrict(i: number, o: { response?: string | null; candidates?: Uint8Array[]; withhold?: boolean } = {}) {
  const ev = fileEvidence(i);
  const proofs = o.withhold ? [FILE.proofs.get(sha(ev.z))!] : [FILE.proofs.get(sha(ev.o))!, FILE.proofs.get(sha(ev.z))!];
  const h = holdings([ev.o, ev.z], proofs);
  const resp = o.response === undefined ? (i === 13 ? ONLY_N : NEG_EMPTY) : o.response;
  const demand: Demand = {
    mode: "strict", request: request(ev.q), roster: [pin(K, J, ev.o)], lookup: h.lookup,
    response: resp === null ? null : unhex(resp), candidates: o.candidates ?? (i === 13 ? [N] : []),
  };
  return { demand, h, ev };
}
// Demand order: each key b, a, n, then each component in slot order.
const ORDER_MA = [13, 16, 12, 15, 14, 17];
const ORDER_AM = [16, 13, 15, 12, 17, 14];
const KEYS_W = () => keys(SCHEMA.rt, [negK(n), negK(mb), negK(ma)]);
const fresh = (c: "M" | "A", target: string, rev: string, resp: string, candidates: Uint8Array[] = []) =>
  strict(qH(c, target, rev), resp, candidates);
/** A at revision rev answering at b, a and n. */
const archive = (rev: string, atB: string, atN: string) => ({
  b: fresh("A", mb, rev, atB, atB === ONLY_N ? [N] : []),
  a: fresh("A", ma, rev, NEG_EMPTY),
  n: fresh("A", n, rev, atN, atN === ONLY_D ? [M] : []),
});
/** M from the file, unchanged since Withdraw. */
const fileM = () => ({ b: fileStrict(13).demand, a: fileStrict(12).demand, n: fileStrict(14).demand });
const slotMA = (mm: { b: Demand; a: Demand; n: Demand }, aa: { b: Demand; a: Demand; n: Demand }) => [mm.b, aa.b, mm.a, aa.a, mm.n, aa.n];
const slotAM = (mm: { b: Demand; a: Demand; n: Demand }, aa: { b: Demand; a: Demand; n: Demand }) => [aa.b, mm.b, aa.a, mm.a, aa.n, mm.n];

describe("coverage §10 one withdrawal, two copies", () => {
  test("Withdraw: 12 lookups, 12 verifications, six responses, 7,002 octets, fixed during assembly; 23 nodes", () => {
    // By hand: each demand looks up its observation and receipt (12) and verifies their author
    // proofs (12). Octets: the 6,072 of the six probes in 3.22, five empty responses of 114, 13's
    // 243 and n's 117 as its candidate: 6,072 + 570 + 243 + 117 = 7,002. Six responses decoded:
    // 813 octets read, one row checked, one candidate decoded.
    assert.equal(6_072 + 5 * 114 + 243 + N.length, 7_002);
    const meter = new DemandsWork();
    const hs = ORDER_MA.map((i) => fileStrict(i));
    const demands = passed(hs.map((x) => x.demand), meter);
    let individual = 0;
    for (let d = 0; d < 6; d += 1) {
      const e = demandAt(demands, d);
      assert.ok(e.mode === "strict");
      individual += 1;
      assert.equal(inspectResponse(e.response).rows, d === 0 ? 1 : 0);
    }
    const counts = () => [meter.demands, meter.lookups, meter.verifications, meter.octets, meter.response.inspected,
      meter.response.rows, meter.response.decodes, meter.response.responseDecodes, meter.hashes, meter.work.fractions];
    const before = counts();
    assert.deepEqual(before.slice(0, 8), [6, 12, 12, 7_002, 813, 1, 1, 6]);
    assert.equal(individual, 6);
    for (const x of hs) x.h.state.armed = true;
    const run = strictOk(assembleStrict("incoming", KEYS_W(), ["M", "A"], demands, meter));
    assert.deepEqual(counts(), before, "no lookup, verification, decode, hash or fraction during assembly");
    // By hand: N at b from M (demand 0, row 0); every other demand is a completed miss.
    assert.deepEqual(summary(run), {
      bytes: clean(published("Withdraw")), ranges: [[0, 1], [1, 1], [1, 1]], groups: [[[0, 0]]], misses: [1, 2, 3, 4, 5],
    });
    // Type 12 + Set payload 1 + one row: record, key record, role, target, value record, None,
    // position, ref, role, target = 10. Total 23.
    const w = meter.strict;
    assert.deepEqual([w.received, w.rows, w.nodes, w.contributors, w.misses, w.comparisons, w.boundaries], [1, 1, 23, 1, 5, 0, 0]);
    // 2 names + 4 range bounds + 6 sizes + 5 misses + 2 group bounds + 2 for one pair = 21.
    assert.equal(w.retained, 21);
    assert.deepEqual(Array.from({ length: 6 }, (_, d) => strictDemand(run, Math.floor(d / 2), d % 2)),
      [0, 1, 2, 3, 4, 5].map((d) => ({ demand: d, rows: d === 0 ? 1 : 0 })));
  });

  test("Withdraw: follow N to its q, commitment, receipt, pins, proofs and row evidence", () => {
    const run = read("incoming", KEYS_W(), ["M", "A"], ORDER_MA.map((i) => fileStrict(i).demand));
    const [{ demand, row: r }] = contributorsAt(run, 0) as [{ demand: number; row: number }];
    const entry = demandAt(inspectStrict(run).demands, demand);
    assert.ok(entry.mode === "strict");
    const ev = fileEvidence(13);
    assert.equal(hex(encodeRequest(entry.request)), clean(ev.q));
    const cov = inspectCoverage(entry.coverage);
    assert.deepEqual([cov.disposition, cov.qualification, hex(cov.digest!)], ["complete", 1, sha(ONLY_N)]);
    assert.deepEqual([hex(cov.issuers[0]!.issuer), hex(cov.issuers[0]!.observer)], [K, J]);
    assert.equal(hex(cov.issuers[0]!.observation.bytes), hex(ev.o));
    assert.deepEqual(cov.issuers[0]!.observation.proofs.map(hex), [hex(FILE.proofs.get(sha(ev.o))!)]);
    assert.equal(hex(cov.issuers[0]!.receipt!.bytes), hex(ev.z));
    assert.deepEqual(cov.issuers[0]!.receipt!.proofs.map(hex), [hex(FILE.proofs.get(sha(ev.z))!)]);
    const evidence = rowEvidence(entry.response, r);
    assert.deepEqual([hex(evidence.ref), hex(evidence.body), evidence.position, evidence.proof], [n, hex(N), 0, null]);
    // Each completed miss leads to its own explicit empty commitment.
    for (const d of strictMisses(run)) {
      const e = demandAt(inspectStrict(run).demands, d);
      assert.ok(e.mode === "strict");
      assert.equal(hex(inspectCoverage(e.coverage).digest!), sha(NEG_EMPTY));
      assert.equal(inspectResponse(e.response).rows, 0);
    }
  });

  test("Withdraw, reversed slot A, M with the demands rearranged: same bytes, N at (1,0), misses 0,2,3,4,5", () => {
    const run = read("incoming", KEYS_W(), ["A", "M"], ORDER_AM.map((i) => fileStrict(i).demand));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Withdraw")), ranges: [[0, 1], [1, 1], [1, 1]], groups: [[[1, 0]]], misses: [0, 2, 3, 4, 5],
    });
  });

  test("permuted and repeated input keys give the same K, bytes and links", () => {
    const k = keys(SCHEMA.rt, [negK(ma), negK(n), negK(mb), negK(ma), negK(n)]);
    assert.equal(bytesOf(k), bytesOf(KEYS_W()));
    const run = read("incoming", k, ["M", "A"], ORDER_MA.map((i) => fileStrict(i).demand));
    assert.deepEqual(summary(run).groups, [[[0, 0]]]);
    assert.equal(summary(run).bytes, clean(published("Withdraw")));
  });

  test("Start: all six explicit empty answers; 13 nodes and the bytes of no keys at all", () => {
    const meter = new DemandsWork();
    const mm = { b: fresh("M", mb, "01", NEG_EMPTY), a: fresh("M", ma, "01", NEG_EMPTY), n: fresh("M", n, "01", NEG_EMPTY) };
    const run = read("incoming", KEYS_W(), ["M", "A"], slotMA(mm, archive("01", NEG_EMPTY, NEG_EMPTY)), meter);
    assert.deepEqual(summary(run), {
      bytes: clean(published("Start, also no keys of that type")), ranges: [[0, 0], [0, 0], [0, 0]], groups: [], misses: [0, 1, 2, 3, 4, 5],
    });
    assert.equal(meter.strict.nodes, 13);
    // No keys of that type: the same bytes and nodes, no demand and no miss.
    const none = new DemandsWork();
    const empty = read("incoming", keys(SCHEMA.rt, []), ["M", "A"], [], none);
    assert.deepEqual(summary(empty), { bytes: clean(published("Start, also no keys of that type")), ranges: [], groups: [], misses: [] });
    assert.equal(none.strict.nodes, 13);
  });

  test("Restore: A at revision 02 has m; N then D, (0,0) then (5,0), misses 1,2,3,4", () => {
    const run = read("incoming", KEYS_W(), ["M", "A"], slotMA(fileM(), archive("02", NEG_EMPTY, ONLY_D)));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Restore and Copy")), ranges: [[0, 1], [1, 1], [1, 2]], groups: [[[0, 0]], [[5, 0]]], misses: [1, 2, 3, 4],
    });
    const e = demandAt(inspectStrict(run).demands, 5);
    assert.ok(e.mode === "strict");
    const ev = rowEvidence(e.response, 0);
    assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [m, hex(M), 0]);
  });

  test("Copy: A at revision 03 has n and m; N has (0,0) and (1,0), D (5,0); misses 2,3,4; 33 nodes", () => {
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_W(), ["M", "A"], slotMA(fileM(), archive("03", ONLY_N, ONLY_D)), meter);
    assert.deepEqual(summary(run), {
      bytes: clean(published("Restore and Copy")), ranges: [[0, 1], [1, 1], [1, 2]],
      groups: [[[0, 0], [1, 0]], [[5, 0]]], misses: [2, 3, 4],
    });
    // 13 + two distinct rows of 10. The second copy of N is a link, not a row.
    const w = meter.strict;
    assert.deepEqual([w.received, w.rows, w.nodes, w.contributors, w.misses], [3, 2, 33, 3, 3]);
    // One merge comparison at b (N against N) and none elsewhere; one boundary between b and n.
    assert.deepEqual([w.comparisons, w.boundaries], [1, 1]);
  });

  test("Copy and Restore projected to keys: b has one union row; it leads to n once and twice, the same act", () => {
    const restore = read("incoming", KEYS_W(), ["M", "A"], slotMA(fileM(), archive("02", NEG_EMPTY, ONLY_D)));
    const copy = read("incoming", KEYS_W(), ["M", "A"], slotMA(fileM(), archive("03", ONLY_N, ONLY_D)));
    for (const [run, uses] of [[restore, 1], [copy, 2]] as const) {
      const p = toKeys(strictValue(run));
      assert.equal(bytesOf(p.value), clean(published("Keys projected at Restore and Copy")));
      assert.deepEqual(p.groups, [[0], [1]]);
      const pairs = contributorsAt(run, p.groups[0]![0]!);
      assert.equal(pairs.length, uses);
      const acts = pairs.map(({ demand, row: r }) => {
        const e = demandAt(inspectStrict(run).demands, demand);
        assert.ok(e.mode === "strict");
        return { q: hex(encodeRequest(e.request)), ev: rowEvidence(e.response, r) };
      });
      for (const x of acts) assert.deepEqual([hex(x.ev.ref), hex(x.ev.body), x.ev.position], [n, hex(N), 0]);
      if (uses === 2) assert.notEqual(acts[0]!.q, acts[1]!.q, "two components, one act");
    }
  });

  test("Copy with the slot reversed: N still has (0,0) and (1,0), now A then M; D (4,0); misses 2,3,5", () => {
    const run = read("incoming", KEYS_W(), ["A", "M"], slotAM(fileM(), archive("03", ONLY_N, ONLY_D)));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Restore and Copy")), ranges: [[0, 1], [1, 1], [1, 2]],
      groups: [[[0, 0], [1, 0]], [[4, 0]]], misses: [2, 3, 5],
    });
    const a0 = demandAt(inspectStrict(run).demands, 0);
    assert.equal(hex(encodeRequest(a0.request)), clean(qH("A", mb, "03")));
  });

  test("missing versus explicit empty at 16 and 17: a missing response refuses in 3.20 even though M supplies N", () => {
    for (const i of [16, 17]) {
      assert.equal(refused(ORDER_MA.map((j) => fileStrict(j, j === i ? { response: null } : {}).demand)), "incomplete", `${i}`);
    }
    const explicit = read("incoming", KEYS_W(), ["M", "A"], ORDER_MA.map((i) => fileStrict(i).demand));
    assert.deepEqual(summary(explicit).misses, [1, 2, 3, 4, 5]);
  });

  test("the probe of coverage §9 still succeeds without any response", () => {
    const probes = ORDER_MA.map((i) => {
      const x = fileStrict(i).demand;
      return { mode: "probe", request: x.request, roster: x.roster, lookup: x.lookup } as Demand;
    });
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], passed(probes));
    assert.equal(inspectReports(run).rows, 6);
  });

  test("an unused m at demand 5 with the committed empty answer changes nothing", () => {
    const run = read("incoming", KEYS_W(), ["M", "A"], ORDER_MA.map((i) => fileStrict(i, i === 17 ? { candidates: [M] } : {}).demand));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Withdraw")), ranges: [[0, 1], [1, 1], [1, 1]], groups: [[[0, 0]]], misses: [1, 2, 3, 4, 5],
    });
  });

  // Receipts §5: W is K's [q, 1, null] and Tw is J's observation [q, K, 02, [W]] for A at n.
  const Q17 = qH("A", n, "01");
  const W = wrap(K, COVERAGE, receipt(Q17, "01", null));
  const TW = wrap(J, OBSERVATION, observation(Q17, K, "02", [sha(W)]));

  test("an unavailable report and a lost observation proof fail in strict mode before assembly; the probe still works", () => {
    assert.deepEqual([W.length, sha(W)], [230, "c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f"]);
    const unavailable = (mode: "probe" | "strict"): Demand => {
      const h = holdings([TW, W]);
      return mode === "probe"
        ? { mode, request: request(Q17), roster: [pin(K, J, TW)], lookup: h.lookup }
        : { mode, request: request(Q17), roster: [pin(K, J, TW)], lookup: h.lookup, response: unhex(NEG_EMPTY), candidates: [] };
    };
    assert.equal(refused(ORDER_MA.map((i) => (i === 17 ? unavailable("strict") : fileStrict(i).demand))), "incomplete");
    assert.equal(refused(ORDER_MA.map((i) => fileStrict(i, { withhold: i === 17 }).demand)), "incomplete");
    const probes = ORDER_MA.map((i) => {
      if (i === 17) return unavailable("probe");
      const x = fileStrict(i).demand;
      return { mode: "probe", request: x.request, roster: x.roster, lookup: x.lookup } as Demand;
    });
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], passed(probes));
    assert.equal(inspectReports(run).rows, 6);
  });
});

// ---------------------------------------------------------------------------------------------
// Two signatures by one key

const KEYS_BA = () => keys(SCHEMA.ref, [refK(a), refK(b)]);
const atB = (name: string, rev = "01") => named(name, "proof", REF_KEY_T, refKey(b), rev);
const atA = (name: string, rev = "01") => named(name, "proof", REF_KEY_T, refKey(a), rev);
/** One component's two answers, at B then at A, under the source of `source`. */
function proofsOf(source: string, resB: string, resA: string, rev = "01") {
  return { b: strict(atB(source, rev), resB, resB === PROOF_EMPTY ? [] : [B]), a: strict(atA(source, rev), resA, [A]) };
}
type Two = ReturnType<typeof proofsOf>;
const column3 = (x: Two, y: Two, z: Two) => [x.b, y.b, z.b, x.a, y.a, z.a];
const SLOT3 = ["Zed", "Alpha", "Mirror"];
const original = () => column3(proofsOf("Zed", PROOF_EMPTY, P_P2), proofsOf("Alpha", Q_AT_B, C_P), proofsOf("Mirror", PROOF_EMPTY, C_P2));

describe("coverage §10 two signatures by one key", () => {
  test("Q, C, P, P2: contributions (1,0); (4,0),(5,0); (3,0),(4,1); (3,1),(5,1); misses 0 and 2", () => {
    const meter = new DemandsWork();
    const run = read("proof", KEYS_BA(), SLOT3, original(), meter);
    assert.deepEqual(summary(run), {
      bytes: clean(published("Q, C, P, P2 union")), ranges: [[0, 1], [1, 4]],
      groups: [[[1, 0]], [[4, 0], [5, 0]], [[3, 0], [4, 1]], [[3, 1], [5, 1]]], misses: [0, 2],
    });
    // Each proof at its own position is the exact verified proof.
    const proofAt = (d: number, r: number) => {
      const e = demandAt(inspectStrict(run).demands, d);
      assert.ok(e.mode === "strict");
      return hex(rowEvidence(e.response, r).proof!);
    };
    assert.deepEqual(
      summary(run).groups.map((g) => g.map(([d, r]) => proofAt(d!, r!))),
      [[clean(Q)], [clean(C), clean(C)], [clean(P), clean(P)], [clean(P2), clean(P2)]],
    );
    // Merge at A by hand: Zed [P, P2] with Alpha [C, P]: C<P, P=P, P2>end → 2 comparisons, giving
    // [C, P, P2]; then with Mirror [C, P2]: C=C, P<P2, P2=P2 → 3. At B: Zed [] with Alpha [Q]
    // costs nothing, then [Q] with Mirror [] nothing. One boundary between B and A.
    assert.deepEqual([meter.strict.comparisons, meter.strict.boundaries, meter.strict.received, meter.strict.rows], [5, 1, 7, 4]);
  });

  test("projected to the key: groups [0] and [1,2,3]; the latter leads to six positions in three responses", () => {
    const run = read("proof", KEYS_BA(), SLOT3, original());
    const p = toKeys(strictValue(run));
    assert.equal(bytesOf(p.value), clean(published("Keys projected from the four proofs")));
    assert.deepEqual(p.groups, [[0], [1, 2, 3]]);
    const positions = p.groups[1]!.flatMap((r) => contributorsAt(run, r).map((x) => `${x.demand},${x.row}`));
    assert.deepEqual(positions, ["4,0", "5,0", "3,0", "4,1", "3,1", "5,1"]);
    assert.equal(new Set(positions).size, 6);
    assert.deepEqual([...new Set(positions.map((x) => x.split(",")[0]))].sort(), ["3", "4", "5"]);
  });

  test("projected to (key, signer): P and P2 share K and still lead to four positions", () => {
    const run = read("proof", KEYS_BA(), SLOT3, original());
    const p = projectWith(strictValue(run),
      ["record", [["key", ["field", ["row"], "key"]], ["signer", ["field", ["field", ["row"], "value"], "signer"]]]]);
    // (b, K), (a, J), (a, K): J's key 3d… sorts before K's d7….
    assert.deepEqual(p.groups, [[0], [1], [2, 3]]);
    assert.deepEqual(p.groups[2]!.flatMap((r) => contributorsAt(run, r).map((x) => [x.demand, x.row])), [[3, 0], [4, 1], [3, 1], [5, 1]]);
  });

  test("Zed loses P at a new revision: the union stays fixed; P loses (3,0) and P2 now uses (3,0)", () => {
    const before = read("proof", KEYS_BA(), SLOT3, original());
    const after = read("proof", KEYS_BA(), SLOT3,
      column3(proofsOf("Zed", PROOF_EMPTY, ONLY_P2, "02"), proofsOf("Alpha", Q_AT_B, C_P), proofsOf("Mirror", PROOF_EMPTY, C_P2)));
    assert.equal(summary(after).bytes, summary(before).bytes);
    assert.deepEqual(summary(after).groups, [[[1, 0]], [[4, 0], [5, 0]], [[4, 1]], [[3, 0], [5, 1]]]);
    // The same position (3,0) resolves to different proofs: compare evidence, not positions.
    const at30 = (run: StrictRead) => {
      const e = demandAt(inspectStrict(run).demands, 3);
      assert.ok(e.mode === "strict");
      return hex(rowEvidence(e.response, 0).proof!);
    };
    assert.deepEqual([at30(before), at30(after)], [clean(P), clean(P2)]);
  });

  test("Mirror at Zed's coordinates: both pass individually and 3.20; together the read is incomplete, with no merge work", () => {
    const meter = new DemandsWork();
    const demands = passed(column3(proofsOf("Zed", PROOF_EMPTY, P_P2), proofsOf("Alpha", Q_AT_B, C_P), proofsOf("Zed", PROOF_EMPTY, C_P2)), meter);
    assert.deepEqual(assembleStrict("proof", KEYS_BA(), SLOT3, demands, meter), { ok: false, reason: "incomplete" });
    const w = meter.strict;
    assert.deepEqual([w.refusals, w.received, w.comparisons, w.boundaries, w.rows, w.nodes, w.contributors, w.misses, w.retained],
      [1, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  test("both names with Zed's original responses pass: both behind P and P2, both misses at B; Alpha still supplies C", () => {
    const run = read("proof", KEYS_BA(), SLOT3,
      column3(proofsOf("Zed", PROOF_EMPTY, P_P2), proofsOf("Alpha", Q_AT_B, C_P), proofsOf("Zed", PROOF_EMPTY, P_P2)));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Q, C, P, P2 union")), ranges: [[0, 1], [1, 4]],
      groups: [[[1, 0]], [[4, 0]], [[3, 0], [4, 1], [5, 0]], [[3, 1], [5, 1]]], misses: [0, 2],
    });
  });
});

// ---------------------------------------------------------------------------------------------
// A union can hide a missing pointer

const KEYS_NR = () => keys(SCHEMA.t, [[["target", refT(a)]], [["target", { kind: "entity", name: unhex(a) }]]]);
const atNR = (name: string, key: string, resp: string, candidates: Uint8Array[]) => strict(named(name, "incoming", INCOMING_T.t, key), resp, candidates);
/** Left and Right at N then R; Left's two answers vary. */
const hidden = (leftN: string, leftR: string, leftCandidates = [T]) => [
  atNR("Left", K_N, leftN, leftCandidates), atNR("Right", K_N, AT_N, [T]),
  atNR("Left", K_R, leftR, leftCandidates), atNR("Right", K_R, AT_R, [T]),
];

describe("coverage §10 a union can hide a missing pointer", () => {
  test("both have T: six rows; position 3 has (2,2) and (3,2); the identical pointer at 0 keeps its own row; 68 nodes", () => {
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_NR(), ["Left", "Right"], hidden(AT_N, AT_R), meter);
    assert.deepEqual(summary(run), {
      bytes: clean(published("Incoming at N and R from T")), ranges: [[0, 1], [1, 6]],
      groups: [[[0, 0], [1, 0]], [[2, 0], [3, 0]], [[2, 1], [3, 1]], [[2, 2], [3, 2]], [[2, 3], [3, 3]], [[2, 4], [3, 4]]],
      misses: [],
    });
    // Type 11 + Set payload 1, four rows with None of 9 and two with Some of 10: 12 + 36 + 20.
    assert.equal(meter.strict.nodes, 68);
    // Row 3 of the union is T's position 3, at local row 2 in each R response.
    for (const { demand, row: r } of contributorsAt(run, 3)) {
      const e = demandAt(inspectStrict(run).demands, demand);
      assert.ok(e.mode === "strict");
      assert.deepEqual([hex(rowEvidence(e.response, r).ref), rowEvidence(e.response, r).position], [t, 3]);
    }
    assert.equal(contributorsAt(run, 1).length, 2);
  });

  test("Left lacks position 3 at R: Right supplies every row, Left's own witness implies it; incomplete", () => {
    const meter = new DemandsWork();
    const d = passed(hidden(AT_N, AT_R_NO3), meter);
    assert.deepEqual(assembleStrict("incoming", KEYS_NR(), ["Left", "Right"], d, meter), { ok: false, reason: "incomplete" });
    assert.deepEqual([meter.strict.received, meter.strict.comparisons], [0, 0]);
  });

  test("Left empty at R with its row at N: the latter establishes T; incomplete", () => {
    assert.deepEqual(assembleStrict("incoming", KEYS_NR(), ["Left", "Right"], passed(hidden(AT_N, T_EMPTY))), { ok: false, reason: "incomplete" });
  });

  test("Left empty at both with T unused: the same six rows, each from Right alone; Left's two misses", () => {
    const run = read("incoming", KEYS_NR(), ["Left", "Right"], hidden(T_EMPTY, T_EMPTY));
    assert.deepEqual(summary(run), {
      bytes: clean(published("Incoming at N and R from T")), ranges: [[0, 1], [1, 6]],
      groups: [[[1, 0]], [[3, 0]], [[3, 1]], [[3, 2]], [[3, 3]], [[3, 4]]], misses: [0, 2],
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: indexes, shapes, splits across sources and reuse

const HDR_A = row(authorKey(K), header(a, A_SPEC));
const HDR_B = row(authorKey(K), header(b, B_SPEC));
// Coverage §6: A has no authored time, so its Header precedes B's even though B's Ref is smaller.
const AUTHOR_K = response(AUTHOR_KEY_T, HEADER_T, [HDR_A, HDR_B]);
const ALL_AB = response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(a, A_SPEC)), row(ALL_KEY, header(b, B_SPEC))]);
const PTRS_B_PARTIAL = response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, 0, b, "x", tg.num(-3, 5)))]);
// The two versions at L (at-references §1): O2 replaces C1 by C2 and 1000 by 1100.
const O2_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L, C2), null], ["elapsedMs", tg.num(1100, 1), null]] };
const O2 = unhex(bodyHex(O2_SPEC));
const o2 = sha(O2);
const LOC = locationKey(L, "at");
const locRow = (ref: string, version: string) => row(LOC, pointer(null, 0, ref, "observed", tg.ext("at", L, version)));
const LOC_O1 = response(LOCATION_KEY_T, POINTER_T, [locRow(o1, C1)]);
const LOC_O2 = response(LOCATION_KEY_T, POINTER_T, [locRow(o2, C2)]);
// O2's Ref 4532… sorts before O1's; position, context and role agree.
const LOC_BOTH = response(LOCATION_KEY_T, POINTER_T, [locRow(o2, C2), locRow(o1, C1)]);

describe("indexes, shapes and splits", () => {
  test("the hand bytes behind these cases are those of coverage §§6 and 8", () => {
    const table: [string, string, number, string][] = [
      ["author K", AUTHOR_K, 378, "421c9caf6598d076225412e0c8fd67de322535b92d4239b7f12e8ffb314c0f65"],
      ["all", ALL_AB, 301, "f159afd560a5cbaedeca6654e9b6b6ea1d1cacc95769c2f0f0dea50a0dfa94cb"],
      ["pointers B, partial", PTRS_B_PARTIAL, 185, "8126dca48eed490ec0825aba68320f99c94e81aff1db6eeb7bcf2fc27182e7ff"],
      ["location O1 only", LOC_O1, 340, "bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5"],
      ["location both versions", LOC_BOTH, 563, "3bf4dcda5009ffd5012e0d22cb8bf9a4db9f888b3e85e0a7f4bde2f9db2b853c"],
    ];
    for (const [name, h, octets, digest] of table) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.ok(o2 < o1);
  });

  test("the single partial pointers response for B passes 3.20 and refuses here, with no merge work", () => {
    const meter = new DemandsWork();
    const d = passed([strict(lab("pointers", REF_KEY_T, refKey(b)), PTRS_B_PARTIAL, [B])], meter);
    assert.deepEqual(assembleStrict("pointers", keys(SCHEMA.ref, [refK(b)]), ["L"], d, meter), { ok: false, reason: "incomplete" });
    assert.deepEqual([meter.strict.refusals, meter.strict.received, meter.strict.comparisons, meter.strict.nodes], [1, 0, 0, 0]);
    assert.ok(meter.implied.positions > 0, "3.21 ran");
  });

  const R1 = "11".repeat(32);
  const X1 = tg.ref(R1);
  const cases: [IndexName, string, ValueType, string, ValueInput, string][] = [
    ["body", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1), HEADER_T],
    ["pointers", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1), POINTER_T],
    ["proof", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1), PROOF_T],
    ["author", AUTHOR_KEY_T, SCHEMA.author, authorKey(K), [["author", { kind: "key", key: unhex(K) }]], HEADER_T],
    ["location", LOCATION_KEY_T, SCHEMA.location, locationKey("loc", "at"),
      [["locator", { kind: "text", value: "loc" }], ["scheme", { kind: "text", value: "at" }]], POINTER_T],
    ["all", ALL_KEY_T, SCHEMA.all, ALL_KEY, [], HEADER_T],
    ["incoming", INCOMING_T.t, SCHEMA.t, ar(X1), [["target", refT(R1)]], POINTER_T],
    ["incoming", INCOMING_T.rt, SCHEMA.rt, ar(tx("r"), X1), [["role", { kind: "text", value: "r" }], ["target", refT(R1)]], POINTER_T],
    ["incoming", INCOMING_T.ct, SCHEMA.ct, ar(ctxP(null), X1), [["context", { kind: "none" }], ["target", refT(R1)]], POINTER_T],
    ["incoming", INCOMING_T.crt, SCHEMA.crt, ar(ctxP("c"), tx("r"), X1),
      [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["role", { kind: "text", value: "r" }], ["target", refT(R1)]], POINTER_T],
  ];

  test("each index and incoming shape: empty K, and one key missed by two components, give the same typed empty bytes", () => {
    for (const [index, keyT, schema, keyP, input, valueT] of cases) {
      const empty = response(keyT, valueT, []);
      const none = read(index, keys(schema, []), ["L", "M"], []);
      assert.deepEqual(summary(none), { bytes: clean(empty), ranges: [], groups: [], misses: [] }, `${index} no key`);
      const one = read(index, keys(schema, [input]), ["L", "M"],
        [strict(lab(index, keyT, keyP), empty), strict(qHex("4d", "01", "50", null, index, keyT, keyP), empty)]);
      assert.deepEqual(summary(one), { bytes: clean(empty), ranges: [[0, 0]], groups: [], misses: [0, 1] }, `${index} one key`);
    }
  });

  test("each nonempty incoming shape at Entity 41 with rows from two sources", () => {
    // One body by K: x to Entity 41 with context Some("c"). Every shape that admits the pointer.
    const E41 = tg.entity("41");
    const body = unhex(bodyHex({ pointers: [["x", E41, "c"]] }));
    const r = sha(body);
    const shapes: [string, ValueType, string, ValueInput][] = [
      [INCOMING_T.t, SCHEMA.t, ar(E41), [["target", { kind: "entity", name: unhex("41") }]]],
      [INCOMING_T.rt, SCHEMA.rt, ar(tx("x"), E41), [["role", { kind: "text", value: "x" }], ["target", { kind: "entity", name: unhex("41") }]]],
      [INCOMING_T.ct, SCHEMA.ct, ar(ctxP("c"), E41),
        [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["target", { kind: "entity", name: unhex("41") }]]],
      [INCOMING_T.crt, SCHEMA.crt, ar(ctxP("c"), tx("x"), E41),
        [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["role", { kind: "text", value: "x" }], ["target", { kind: "entity", name: unhex("41") }]]],
    ];
    for (const [keyT, schema, keyP, input] of shapes) {
      const resp = response(keyT, POINTER_T, [row(keyP, pointer("c", 0, r, "x", E41))]);
      const run = read("incoming", keys(schema, [input]), ["L", "M"],
        [strict(named("L", "incoming", keyT, keyP), resp, [body]), strict(named("M", "incoming", keyT, keyP), resp, [body])]);
      assert.deepEqual(summary(run), { bytes: clean(resp), ranges: [[0, 1]], groups: [[[0, 0], [1, 0]]], misses: [] }, keyT);
    }
  });

  test("both versions at the location across sources: O2 from Y first, then O1 from X", () => {
    const run = read("location", keys(SCHEMA.location, [[["locator", { kind: "text", value: L }], ["scheme", { kind: "text", value: "at" }]]]),
      ["X", "Y"], [strict(named("X", "location", LOCATION_KEY_T, LOC), LOC_O1, [O1]), strict(named("Y", "location", LOCATION_KEY_T, LOC), LOC_O2, [O2])]);
    assert.deepEqual(summary(run), { bytes: clean(LOC_BOTH), ranges: [[0, 2]], groups: [[[1, 0]], [[0, 0]]], misses: [] });
  });

  test("author and all split between sources in reverse result order: X supplies B's Header, Y A's", () => {
    const author = read("author", keys(SCHEMA.author, [[["author", { kind: "key", key: unhex(K) }]]]), ["X", "Y"], [
      strict(named("X", "author", AUTHOR_KEY_T, authorKey(K)), response(AUTHOR_KEY_T, HEADER_T, [HDR_B]), [B]),
      strict(named("Y", "author", AUTHOR_KEY_T, authorKey(K)), response(AUTHOR_KEY_T, HEADER_T, [HDR_A]), [A]),
    ]);
    assert.deepEqual(summary(author), { bytes: clean(AUTHOR_K), ranges: [[0, 2]], groups: [[[1, 0]], [[0, 0]]], misses: [] });
    const all = read("all", keys(SCHEMA.all, [[]]), ["X", "Y"], [
      strict(named("X", "all", ALL_KEY_T, ALL_KEY), response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(b, B_SPEC))]), [B]),
      strict(named("Y", "all", ALL_KEY_T, ALL_KEY), response(ALL_KEY_T, HEADER_T, [row(ALL_KEY, header(a, A_SPEC))]), [A]),
    ]);
    assert.deepEqual(summary(all), { bytes: clean(ALL_AB), ranges: [[0, 2]], groups: [[[1, 0]], [[0, 0]]], misses: [] });
  });

  test("a body read at B and A keeps both attached keys: B's row at key b, A's at key a; one boundary", () => {
    const meter = new DemandsWork();
    const hb = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]);
    const ha = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
    const run = read("body", KEYS_BA(), ["L"], [strict(lab("body", REF_KEY_T, refKey(b)), hb, [B]), strict(lab("body", REF_KEY_T, refKey(a)), ha, [A])], meter);
    const union = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC)), row(refKey(a), header(a, A_SPEC))]);
    assert.deepEqual(summary(run), { bytes: clean(union), ranges: [[0, 1], [1, 2]], groups: [[[0, 0]], [[1, 0]]], misses: [] });
    assert.deepEqual([meter.strict.comparisons, meter.strict.boundaries], [0, 1]);
  });

  test("all: zero keys and one empty record with every answer missed give the same bytes and different demands", () => {
    const empty = response(ALL_KEY_T, HEADER_T, []);
    const none = read("all", keys(SCHEMA.all, []), ["X", "Y"], []);
    const one = read("all", keys(SCHEMA.all, [[]]), ["X", "Y"],
      [strict(named("X", "all", ALL_KEY_T, ALL_KEY), empty), strict(named("Y", "all", ALL_KEY_T, ALL_KEY), empty)]);
    assert.equal(summary(none).bytes, clean(empty));
    assert.equal(summary(one).bytes, clean(empty));
    assert.deepEqual([summary(none).misses, summary(one).misses], [[], [0, 1]]);
    assert.deepEqual([summary(none).ranges, summary(one).ranges], [[], [[0, 0]]]);
  });

  test("reuse: the result and one row inside a constructor cost as equal rebuilt values", () => {
    const run = read("incoming", KEYS_NR(), ["Left", "Right"], hidden(AT_N, AT_R));
    const ours = strictValue(run);
    const rebuilt = makeValue(inspectValue(ours).type, inspectValue(ours).value);
    assert.ok(rebuilt.ok);
    assert.equal(bytesOf(rebuilt.value), bytesOf(ours));
    const wrapped = (v: Value) => {
      const meter = new ExpressionWork();
      const e = checkExpression(["record", [["r", ["literal", v]]]], undefined, [], meter);
      assert.ok(e.ok);
      const before = meter.constructedNodes;
      assert.ok(runExpression(e.expression, undefined, [], meter).ok);
      return meter.constructedNodes - before;
    };
    assert.equal(wrapped(ours), wrapped(rebuilt.value));
    // The record's type 1 and payload 1, the result type 11 and the result payload 57 (68 less the type).
    assert.equal(wrapped(ours), 1 + 11 + 1 + 57);
    const rowWrap = (v: Value) => projectWith(v, ["record", [["x", ["row"]]]]).nodes;
    assert.equal(rowWrap(ours), rowWrap(rebuilt.value));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: misuse and failure order

const Q_BODY_A = lab("body", REF_KEY_T, refKey(a));
const BODY_A = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const KA = () => keys(SCHEMA.ref, [refK(a)]);
const twoA = () => passed([strict(Q_BODY_A, BODY_A, [A]), strict(Q_BODY_A, BODY_A, [A])]);

describe("misuse", () => {
  test("failure order for both helpers: handles, meter, index and schema fail before the names; then the names' own exception", () => {
    const boom = new Error("names touched");
    const touched = () => new Proxy(["M", "A"], { get: () => { throw boom; }, has: () => { throw boom; } });
    const probes = passed([probeOf(Q_BODY_A, sha(BODY_A)), probeOf(Q_BODY_A, sha(BODY_A))]);
    const stricts = twoA();
    const helpers = [
      ["probe", (i: IndexName, k: Value, names: string[], d: Demands, meter?: DemandsWork) => assembleReports(i, k, names, d, meter), probes],
      ["strict", (i: IndexName, k: Value, names: string[], d: Demands, meter?: DemandsWork) => assembleStrict(i, k, names, d, meter), stricts],
    ] as const;
    for (const [name, run, d] of helpers) {
      const not = (f: () => unknown, label: string) => assert.throws(f, (e) => e instanceof TypeError && e !== boom, `${name}: ${label}`);
      not(() => run("body", {} as Value, touched(), d), "forged keys");
      not(() => run("body", Object.create(KA()) as Value, touched(), d), "inherited keys");
      not(() => run("body", KA(), touched(), Object.create(d) as Demands), "forged demands");
      not(() => run("body", KA(), touched(), d, {} as DemandsWork), "forged meter");
      not(() => run("bodies" as IndexName, KA(), touched(), d), "unknown index");
      not(() => run("body", keys(SCHEMA.author, []), touched(), d), "another schema");
      not(() => run("incoming", KA(), touched(), d), "another index's schema");
      assert.throws(() => run("body", KA(), touched(), d), (e) => e === boom, `${name}: the names' exception`);
    }
  });

  test("wrong mode: probe demands for a strict read, even complete, and strict demands for a probe", () => {
    const meter = new DemandsWork();
    const probes = passed([probeOf(Q_BODY_A, sha(BODY_A))], meter);
    assert.throws(() => assembleStrict("body", KA(), ["L"], probes, meter), TypeError);
    assert.equal(meter.implied.positions, 0, "no implied-row test");
    assert.throws(() => assembleReports("body", KA(), ["L"], passed([strict(Q_BODY_A, BODY_A, [A])])), TypeError);
  });

  test("short and extra comparisons, swapped keys, and a changed revision or cutoff within a column", () => {
    assert.throws(() => assembleStrict("body", KA(), ["M", "A"], passed([strict(Q_BODY_A, BODY_A, [A])])), TypeError, "short");
    assert.throws(() => assembleStrict("body", KA(), ["M"], twoA()), TypeError, "extra");
    const qb = lab("body", REF_KEY_T, refKey(b));
    const hb = response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC))]);
    // K orders b before a.
    const column = (second: string, resp = BODY_A) => passed([strict(qb, hb, [B]), strict(second, resp, [A])]);
    assert.equal(assembleStrict("body", KEYS_BA(), ["L"], column(Q_BODY_A)).ok, true);
    assert.throws(() => assembleStrict("body", KEYS_BA(), ["L"], passed([strict(Q_BODY_A, BODY_A, [A]), strict(qb, hb, [B])])), TypeError, "swapped");
    assert.throws(() => assembleStrict("body", KEYS_BA(), ["L"], column(qHex("53", "02", "50", null, "body", REF_KEY_T, refKey(a)))), TypeError, "revision");
    assert.throws(() => assembleStrict("body", KEYS_BA(), ["L"], column(lab("body", REF_KEY_T, refKey(a), null, [[3, 0, true]]))), TypeError, "cutoff");
  });

  test("names: duplicates, unpaired surrogates, an empty slot, holes, non-strings and a non-array", () => {
    const d = twoA();
    for (const bad of [["M", "M"], ["M", "\uD800"], [], ["M", 1], ["M", null]] as unknown[][]) {
      assert.throws(() => assembleStrict("body", KA(), bad as string[], d), TypeError, JSON.stringify(bad));
    }
    assert.throws(() => assembleStrict("body", KA(), ["M", , "A"] as string[], d), TypeError);
    assert.throws(() => assembleStrict("body", KA(), "MA" as unknown as string[], d), TypeError);
  });

  test("single reads and hostile array methods", () => {
    const d = twoA();
    const reads: string[] = [];
    const proxy = new Proxy(["M", "A"], { get(tg_, key, r) { reads.push(String(key)); return Reflect.get(tg_, key, r); } });
    assert.equal(assembleStrict("body", KA(), proxy, d).ok, true);
    assert.deepEqual(reads, ["length", "0", "1"]);
    const list = ["M", "A"];
    for (const method of ["map", "sort", "slice", "forEach", "includes", "indexOf", "entries", "values", Symbol.iterator] as const) {
      Object.defineProperty(list, method, { value: () => assert.fail(`called ${String(method)}`) });
    }
    assert.deepEqual(inspectStrict(strictOk(assembleStrict("body", KA(), list, d))).names, ["M", "A"]);
  });

  test("bad positions throw RangeError; forged runs throw TypeError", () => {
    const run = strictOk(assembleStrict("body", KA(), ["M", "A"], twoA()));
    for (const p of [-1, 1, 1.5, NaN, Infinity, "0", null]) {
      assert.throws(() => strictRange(run, p as number), RangeError, `range ${String(p)}`);
      assert.throws(() => contributorsAt(run, p as number), RangeError, `group ${String(p)}`);
      assert.throws(() => strictDemand(run, p as number, 0), RangeError, `demand key ${String(p)}`);
    }
    for (const p of [-1, 2, 0.5, "1"]) assert.throws(() => strictDemand(run, 0, p as number), RangeError, `component ${String(p)}`);
    for (const f of [strictValue, inspectStrict, strictMisses, (x: StrictRead) => strictRange(x, 0), (x: StrictRead) => contributorsAt(x, 0)]) {
      assert.throws(() => f({} as StrictRead), TypeError);
      assert.throws(() => f(Object.create(run) as StrictRead), TypeError);
    }
    assert.deepEqual([isStrictRead(run), isStrictRead({}), isStrictRead(null)], [true, false, false]);
  });

  test("mutated inspection copies and bindings change nothing; a reused meter accumulates and agrees", () => {
    const d = twoA();
    const list = ["M", "A"];
    const meter = new DemandsWork();
    const run = strictOk(assembleStrict("body", KA(), list, d, meter));
    const before = summary(run);
    list[0] = "Z";
    const shown = inspectStrict(run);
    shown.names[0] = "Q";
    const misses = strictMisses(run);
    misses.push(7);
    const group = contributorsAt(run, 0);
    assert.ok(Object.isFrozen(group[0]) && Object.isFrozen(strictRange(run, 0)) && Object.isFrozen(strictDemand(run, 0, 0)));
    group.pop();
    assert.deepEqual(summary(run), before);
    assert.deepEqual(inspectStrict(run).names, ["M", "A"]);
    const again = strictOk(assembleStrict("body", KA(), ["M", "A"], d, meter));
    assert.deepEqual(summary(again), before);
    assert.deepEqual([meter.strict.calls, meter.strict.received, meter.strict.rows, meter.strict.contributors], [2, 4, 2, 4]);
  });

  test("every lookup armed to throw after comparison: no lookup occurs during assembly", () => {
    const xs = [strictH(Q_BODY_A, BODY_A, [A]), strictH(Q_BODY_A, BODY_A, [A])];
    const d = passed(xs.map((x) => x.demand));
    for (const x of xs) x.h.state.armed = true;
    assert.equal(assembleStrict("body", KA(), ["M", "A"], d).ok, true);
    assert.deepEqual(xs.map((x) => x.h.state.calls), [2, 2]);
  });

  // X(w) = 256^(w−1) has w magnitude octets: a reduced pair of a power of two over an odd number.
  const XW = (w: number) => 1n << BigInt(8 * (w - 1));
  const WIDE_SPEC: BodySpec = { pointers: [["x", tg.num(XW(1_023), XW(1_025) + 1n), null]] };
  const WIDE = unhex(bodyHex(WIDE_SPEC));
  const wide = sha(WIDE);

  test("the 3.19 body read at widths 1,023 and 1,025: assembly succeeds on the meter the body and Header spent", () => {
    const q = lab("body", REF_KEY_T, refKey(wide));
    const resp = response(REF_KEY_T, HEADER_T, [row(refKey(wide), header(wide, WIDE_SPEC))]);
    // One name: a second delivery of the body would spend another 1,048,575 units in 3.20 itself.
    for (const names of [["L"]]) {
      const meter = new DemandsWork();
      const d = passed(names.map(() => strict(q, resp, [WIDE])), meter);
      assert.equal(meter.work.fractions, FRACTION_BUDGET);
      const spent = [meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies];
      const run = strictOk(assembleStrict("body", keys(SCHEMA.ref, [refK(wide)]), names, d, meter));
      assert.deepEqual([meter.work.fractions, meter.hashes, meter.verifications, meter.work.bodies], spent);
      assert.equal(summary(run).bytes, clean(resp));
      assert.deepEqual(summary(run).groups, [names.map((_, j) => [j, 0])]);
    }
  });
});

describe("the union constructor on direct calls", () => {
  const vw = () => new ValueWork();
  const sw = () => new DemandsWork().strict;
  const typed = (keyT: ValueType, valueT: ValueType) => {
    const r = makeValue(T_SET(recT(["key", keyT], ["value", valueT])), []);
    assert.ok(r.ok);
    return r.value;
  };
  const rowsOf = (keyHex: string, valueHex: string, ...values: string[]) => decodeValueFrom(response(keyHex, valueHex, values));
  const HEADER_TY = inspectValue(rowsOf(REF_KEY_T, HEADER_T)).type;
  const EMPTY = () => { const r = makeValue(HEADER_TY, []); assert.ok(r.ok); return r.value; };
  const hb = () => rowsOf(REF_KEY_T, HEADER_T, row(refKey(b), header(b, B_SPEC)));
  const ha = () => rowsOf(REF_KEY_T, HEADER_T, row(refKey(a), header(a, A_SPEC)));

  test("a valid direct call gives the same union as the assembly", () => {
    const built = buildUnion(KEYS_BA(), EMPTY(), [hb(), ha()], 1, vw(), sw());
    assert.equal(bytesOf(built.value), clean(response(REF_KEY_T, HEADER_T, [row(refKey(b), header(b, B_SPEC)), row(refKey(a), header(a, A_SPEC))])));
    assert.deepEqual([Array.from(built.ranges), Array.from(built.starts), Array.from(built.demands), Array.from(built.rows), Array.from(built.sizes)],
      [[0, 1, 2], [0, 1, 2], [0, 1], [0, 0], [1, 1]]);
  });

  test("responses swapped between keys: the boundary comparison refuses the order", () => {
    const m = sw();
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [ha(), hb()], 1, vw(), m), TypeError);
    assert.deepEqual([m.boundaries, m.comparisons], [1, 0]);
    // Two equal rows at different keys are not ordered either.
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [ha(), ha()], 1, vw(), sw()), TypeError);
  });

  test("a sorted range cannot give a key credit for another key's rows", () => {
    assert.throws(() => buildUnion(KA(), EMPTY(), [hb()], 1, vw(), sw()), TypeError);
    const both = rowsOf(REF_KEY_T, HEADER_T, row(refKey(b), header(b, B_SPEC)), row(refKey(a), header(a, A_SPEC)));
    for (const key of [a, b]) {
      assert.throws(() => buildUnion(keys(SCHEMA.ref, [refK(key)]), EMPTY(), [both], 1, vw(), sw()), TypeError);
    }
  });

  test("a direct call bounds contributor storage before reading another response", () => {
    // Every real response row carries a Ref (34 octets). At 500 rows per copy,
    // 987 copies already exceed 16 MiB. Stop the test before allocation even without the guard.
    const repeated = rowsOf(REF_KEY_T, POINTER_T, ...Array.from({ length: 500 }, (_, i) =>
      row(refKey(a), pointer(null, i, a, "x", tg.ref(b)))));
    const responses = Array<Value>(988).fill(repeated);
    Object.defineProperty(responses, 987, { get() { throw new Error("read past the bound"); } });
    const m = sw();
    assert.throws(() => buildUnion(KA(), rowsOf(REF_KEY_T, POINTER_T), responses, 988, vw(), m), ExecutionLimit);
    assert.equal(m.received, 0);
  });

  test("forged handles, meters, result types and response arrays", () => {
    const ok = () => [hb(), ha()];
    assert.throws(() => buildUnion({} as Value, EMPTY(), ok(), 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), {} as Value, ok(), 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), ok(), 1, {} as ValueWork, sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), ok(), 1, vw(), new DemandsWork().probe as never), TypeError);
    // A nonempty result type value, a non-Set, a row other than {key, value}, another key type.
    assert.throws(() => buildUnion(KEYS_BA(), hb(), ok(), 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), KA(), ok(), 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), keys(recT(["key", SCHEMA.ref], ["other", TEXT]), []), ok(), 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), typed(SCHEMA.author, TEXT), ok(), 1, vw(), sw()), TypeError);
    // Responses of another type, the wrong count, a hole, a non-Value, a non-array, a bad c.
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [hb(), rowsOf(REF_KEY_T, POINTER_T)], 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [hb()], 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [hb(), , ] as Value[], 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), [hb(), {} as Value], 1, vw(), sw()), TypeError);
    assert.throws(() => buildUnion(KEYS_BA(), EMPTY(), "xy" as unknown as Value[], 1, vw(), sw()), TypeError);
    for (const c of [0, 1.5, -1, NaN, "1"]) assert.throws(() => buildUnion(keys(SCHEMA.ref, []), EMPTY(), [], c as number, vw(), sw()), TypeError);
  });

  test("k × c above 1,024 stops before the responses are read", () => {
    const refs = Array.from({ length: 33 }, (_, i) => refK((i + 1).toString(16).padStart(64, "0")));
    const reads: string[] = [];
    const responses = new Proxy([] as Value[], { get: (x, key) => { reads.push(String(key)); return Reflect.get(x, key); } });
    assert.throws(() => buildUnion(keys(SCHEMA.ref, refs), EMPTY(), responses, 32, vw(), sw()), ExecutionLimit);
    assert.throws(() => buildUnion(keys(SCHEMA.ref, []), EMPTY(), responses, 1_025, vw(), sw()), ExecutionLimit);
    assert.deepEqual(reads, []);
  });
});

/** A checked response Value from hand bytes, through the public decoder. */
function decodeValueFrom(h: string): Value {
  const r = decodeValue(unhex(h));
  assert.ok(r.ok, "fixture response");
  return r.value;
}

// ---------------------------------------------------------------------------------------------
// Evidence 5 and 6: limits and work

const E41 = tg.entity("41");
const K_E = incomingKey({ target: E41 });
const KEYS_E = () => keys(SCHEMA.t, [[["target", { kind: "entity", name: unhex("41") }]]]);
/** One body by K with absent times: `count` pointers with `role` to Entity 41, context Some("c") where `some` says. */
function entityBody(count: number, role: string, some: (i: number) => boolean) {
  const spec: BodySpec = { pointers: Array.from({ length: count }, (_, i) => [role, E41, some(i) ? "c" : null] as const) };
  const body = unhex(bodyHex(spec));
  const r = sha(body);
  // Canonical order by hand: every None context before every Some, then position.
  const order = [...spec.pointers.keys()].sort((x, y) => Number(some(x)) - Number(some(y)) || x - y);
  return { spec, body, r, rows: order.map((i) => ({ i, some: some(i), hex: row(K_E, pointer(some(i) ? "c" : null, i, r, role, E41)) })) };
}
type EB = ReturnType<typeof entityBody>;
const entityResponse = (x: EB) => response(INCOMING_T.t, POINTER_T, x.rows.map((y) => y.hex));
const entityDemand = (name: string, x: EB) => strict(named(name, "incoming", INCOMING_T.t, K_E), entityResponse(x), [x.body]);

describe("limits and work", () => {
  const first2 = (i: number) => i < 2;
  test("two sources of 3,640 pointers to Entity 41: exactly 65,536 nodes; a fifth Some context stops at 65,537", () => {
    const X = entityBody(3_640, "x", first2);
    const Y = entityBody(3_640, "y", first2);
    // Each response fits: 12 + 3,640 × 9 + 2 = 32,774 nodes. Its octets by hand: a row is the
    // pair head 1, the key 81 82 05 41 41 (5) and the Pointer 85, None 80, position 82 int 01,
    // Ref 34, role 2 and target 4: 50 + w for a position of w integer octets (24 of 1, 232 of 2,
    // 3,384 of 3), plus 2 for each of the two Some("c"). 3,640 × 50 + 10,640 + 4 = 192,644 with
    // the 29-octet head, the 77-octet type and the 3-octet array head: 192,753. (A Bool target
    // is one octet shorter in both key and pointer: 185,473.)
    assert.equal(3_640 * 50 + (24 * 1 + 232 * 2 + 3_384 * 3) + 2 * 2 + 29 + 77 + 3, 192_753);
    assert.deepEqual([unhex(entityResponse(X)).length, unhex(entityResponse(Y)).length], [192_753, 192_753]);
    assert.equal(unhex(HEAD + ar("0d", rec(["key", INCOMING_T.t], ["value", POINTER_T]))).length, 29 + 77);
    // The union by hand: None rows by position, then by Ref; then the four Some rows likewise.
    const both = [...X.rows.map((y) => ({ ...y, r: X.r, d: 0 })), ...Y.rows.map((y) => ({ ...y, r: Y.r, d: 1 }))];
    both.sort((p, q) => Number(p.some) - Number(q.some) || p.i - q.i || (p.r < q.r ? -1 : 1));
    const expected = response(INCOMING_T.t, POINTER_T, both.map((y) => y.hex));
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_E(), ["X", "Y"], [entityDemand("X", X), entityDemand("Y", Y)], meter);
    assert.equal(bytesOf(strictValue(run)), clean(expected));
    // 12 + 7,280 × 9 + 4 = 65,536.
    assert.equal(12 + 7_280 * 9 + 4, 65_536);
    assert.deepEqual([meter.strict.nodes, meter.strict.rows, meter.strict.contributors], [65_536, 7_280, 7_280]);
    // Every link: each union row has exactly its own component and local row.
    const local = [new Map(X.rows.map((y, k) => [y.i, k])), new Map(Y.rows.map((y, k) => [y.i, k]))];
    for (let r = 0; r < both.length; r += 1) {
      assert.deepEqual(contributorsAt(run, r).map((x) => [x.demand, x.row]), [[both[r]!.d, local[both[r]!.d]!.get(both[r]!.i)!]]);
    }
    // Two runs of 3,640 merge with at most 7,279 comparisons.
    assert.ok(meter.strict.comparisons <= 7_279, `${meter.strict.comparisons}`);

    const Y5 = entityBody(3_640, "y", (i) => i < 3);
    const over = new DemandsWork();
    const d = passed([entityDemand("X", X), entityDemand("Y", Y5)], over);
    assert.throws(() => assembleStrict("incoming", KEYS_E(), ["X", "Y"], d, over), ExecutionLimit);
    assert.deepEqual([over.strict.rows, over.strict.nodes, over.strict.contributors, over.strict.retained], [0, 0, 0, 0]);
  });

  test("a third name supplying the first response again: 10,920 contributor pairs and still 65,536 nodes", () => {
    const X = entityBody(3_640, "x", first2);
    const Y = entityBody(3_640, "y", first2);
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_E(), ["X", "Y", "Z"], [entityDemand("X", X), entityDemand("Y", Y), entityDemand("Z", X)], meter);
    assert.deepEqual([meter.strict.nodes, meter.strict.rows, meter.strict.contributors, inspectStrict(run).contributions], [65_536, 7_280, 10_920, 10_920]);
    // Each of X's rows has the pair (0, k) and (2, k); Y's rows the pair (1, k) alone.
    const sizes = Array.from({ length: 7_280 }, (_, r) => contributorsAt(run, r).length);
    assert.deepEqual([sizes.filter((x) => x === 2).length, sizes.filter((x) => x === 1).length], [3_640, 3_640]);
  });

  test("16 components with 16 pointers each: 256 rows by position then Ref, 1,009 whole row comparisons", () => {
    // A merge of runs of a and b distinct rows costs a + b less the rows left over when one run
    // ends, so at most a + b − 1: 8 × 31 + 4 × 63 + 2 × 127 + 255 = 1,009 ≤ 1,024. The exact count
    // depends on the Ref order of the last position; it is simulated by hand below on
    // (position, Ref hex) pairs, in adjacent pairs of slot runs.
    assert.equal(8 * 31 + 4 * 63 + 2 * 127 + 255, 1_009);
    const names = Array.from({ length: 16 }, (_, j) => `c${j.toString().padStart(2, "0")}`);
    const bodies = names.map((_, j) => entityBody(16, `r${j}`, () => false));
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_E(), names, names.map((x, j) => entityDemand(x, bodies[j]!)), meter);
    let cost = 0;
    const key = (x: [number, string]) => `${x[0].toString().padStart(2, "0")}${x[1]}`;
    let runs = bodies.map((x) => Array.from({ length: 16 }, (_, p) => [p, x.r] as [number, string]));
    while (runs.length > 1) {
      const next: [number, string][][] = [];
      for (let i = 0; i < runs.length; i += 2) {
        const [l, r] = [runs[i]!, runs[i + 1]!];
        const both = [...l, ...r].sort((x, y) => (key(x) < key(y) ? -1 : 1));
        const last = (run: [number, string][]) => key(run[run.length - 1]!);
        const left = (last(l) > last(r) ? l : r).filter((x) => key(x) > (last(l) > last(r) ? last(r) : last(l))).length;
        cost += both.length - left;
        next.push(both);
      }
      runs = next;
    }
    assert.ok(cost <= 1_009);
    assert.equal(meter.strict.comparisons, cost);
    assert.ok(meter.strict.comparisons <= 1_024);
    const byRef = [...bodies.keys()].sort((x, y) => (bodies[x]!.r < bodies[y]!.r ? -1 : 1));
    const expected: number[][][] = [];
    for (let p = 0; p < 16; p += 1) for (const j of byRef) expected.push([[j, p]]);
    assert.deepEqual(summary(run).groups, expected);
    assert.equal(summary(run).bytes, clean(response(INCOMING_T.t, POINTER_T, expected.map((g) => bodies[g[0]![0]!]!.rows[g[0]![1]!]!.hex))));
  });

  test("16 copies of one response: 16 groups of 16 in slot order, 240 comparisons", () => {
    // Merges of equal runs of 16 cost 16 each: (8 + 4 + 2 + 1) × 16 = 240.
    const names = Array.from({ length: 16 }, (_, j) => `c${j.toString().padStart(2, "0")}`);
    const body = entityBody(16, "r", () => false);
    const meter = new DemandsWork();
    const run = read("incoming", KEYS_E(), names, names.map((x) => entityDemand(x, body)), meter);
    assert.equal(meter.strict.comparisons, 240);
    assert.deepEqual(summary(run).groups, Array.from({ length: 16 }, (_, p) => names.map((_, j) => [j, p])));
    assert.equal(summary(run).bytes, clean(entityResponse(body)));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 7: named faults. Each test is small and runs alone.

describe("named faults", () => {
  const atL = (name: string, resp: string, candidates: Uint8Array[]) => strict(named(name, "body", REF_KEY_T, refKey(a)), resp, candidates);
  const EMPTY_BODY = response(REF_KEY_T, HEADER_T, []);
  const proofAt = (name: string, resp: string) => strict(atA(name), resp, [A]);
  const KA_ = () => keys(SCHEMA.ref, [refK(a)]);

  test("fault: skipping 3.21", () => {
    assert.deepEqual(assembleStrict("incoming", KEYS_NR(), ["Left", "Right"], passed(hidden(AT_N, AT_R_NO3))), { ok: false, reason: "incomplete" });
  });

  test("fault: checking only within each response", () => {
    // Left's row at N establishes T, which implies rows in Left's empty answer at R.
    assert.deepEqual(assembleStrict("incoming", KEYS_NR(), ["Left", "Right"], passed(hidden(AT_N, T_EMPTY))), { ok: false, reason: "incomplete" });
  });

  test("fault: accepting a probe", () => {
    const meter = new DemandsWork();
    const d = passed([probeOf(Q_BODY_A, sha(BODY_A))], meter);
    assert.throws(() => assembleStrict("body", KA_(), ["L"], d, meter), TypeError);
    assert.equal(meter.implied.positions, 0);
  });

  test("fault: losing a completed miss", () => {
    const run = read("body", KA_(), ["L", "M"], [atL("L", BODY_A, [A]), atL("M", EMPTY_BODY, [])]);
    assert.deepEqual(strictMisses(run), [1]);
    assert.equal(strictDemand(run, 0, 1).rows, 0);
  });

  test("fault: concatenating components", () => {
    // Zed [P, P2] then Mirror [C, P2]: the union is C, P, P2.
    const run = read("proof", KA_(), ["Zed", "Mirror"], [proofAt("Zed", P_P2), proofAt("Mirror", C_P2)]);
    assert.equal(summary(run).bytes, clean(response(REF_KEY_T, PROOF_T, [PR(a, C, J), PR(a, P, K), PR(a, P2, K)])));
    assert.deepEqual(summary(run).groups, [[[1, 0]], [[0, 0]], [[0, 1], [1, 1]]]);
  });

  test("fault: retaining just one contributor", () => {
    const run = read("body", KA_(), ["L", "M"], [atL("L", BODY_A, [A]), atL("M", BODY_A, [A])]);
    assert.deepEqual(summary(run).groups, [[[0, 0], [1, 0]]]);
  });

  test("fault: ordering ties by component name", () => {
    // Slot M, A: M's copy first although A sorts first by name.
    const run = read("body", KA_(), ["M", "A"], [atL("M", BODY_A, [A]), atL("A", BODY_A, [A])]);
    assert.deepEqual(summary(run).groups, [[[0, 0], [1, 0]]]);
  });

  test("fault: using a union position for a local row", () => {
    // Zed [P] and Alpha [C]: C is union row 0 from Alpha's row 0, P union row 1 from Zed's row 0.
    const run = read("proof", KA_(), ["Zed", "Alpha"], [proofAt("Zed", response(REF_KEY_T, PROOF_T, [PR(a, P, K)])),
      proofAt("Alpha", response(REF_KEY_T, PROOF_T, [PR(a, C, J)]))]);
    assert.deepEqual(summary(run).groups, [[[1, 0]], [[0, 0]]]);
  });

  test("fault: collapsing proofs by signer", () => {
    // P and P2 are both by K: two rows, one from each component.
    const run = read("proof", KA_(), ["L", "M"], [proofAt("L", response(REF_KEY_T, PROOF_T, [PR(a, P, K)])),
      proofAt("M", response(REF_KEY_T, PROOF_T, [PR(a, P2, K)]))]);
    assert.deepEqual(summary(run).groups, [[[0, 0]], [[1, 0]]]);
  });

  test("fault: merging equal pointers at different positions", () => {
    // T's positions 0 and 3 differ only in position. Direct construction from two checked Sets.
    const rx = (i: number) => decodeValue(unhex(response(INCOMING_T.t, POINTER_T, [tRow(K_R, i)])));
    const [r0, r3] = [rx(0), rx(3)];
    assert.ok(r0.ok && r3.ok);
    const empty = makeValue(inspectValue(r0.value).type, []);
    assert.ok(empty.ok);
    const built = buildUnion(keys(SCHEMA.t, [[["target", refT(a)]]]), empty.value, [r3.value, r0.value], 2, new ValueWork(), new DemandsWork().strict);
    assert.equal(bytesOf(built.value), clean(response(INCOMING_T.t, POINTER_T, [tRow(K_R, 0), tRow(K_R, 3)])));
    assert.deepEqual([Array.from(built.starts), Array.from(built.demands)], [[0, 1, 2], [1, 0]]);
  });

  test("fault: charging duplicate rows twice", () => {
    // Body index type: Set, record, key record, Ref, Header record of 11 = 15; Set payload 1;
    // A's row: record, key record, Ref, Header record, author, None, generation, None, profile,
    // Ref, None = 11. Two copies, one row: 27.
    const meter = new DemandsWork();
    read("body", KA_(), ["L", "M"], [atL("L", BODY_A, [A]), atL("M", BODY_A, [A])], meter);
    assert.equal(meter.strict.nodes, 27);
  });

  test("fault: forgetting a repeated key in sizing", () => {
    // Proof index type: Set, record, key record, Ref, Proof record, Bytes, Ref, Key = 8; Set
    // payload 1; each row: record, key record, Ref, Proof record, Bytes, Ref, Key = 7. 9 + 14.
    const meter = new DemandsWork();
    read("proof", KA_(), ["Zed"], [proofAt("Zed", P_P2)], meter);
    assert.equal(meter.strict.nodes, 23);
  });

  test("fault: revalidating the spent fraction", () => {
    const XW = (w: number) => 1n << BigInt(8 * (w - 1));
    const spec: BodySpec = { pointers: [["x", tg.num(XW(1_023), XW(1_025) + 1n), null]] };
    const body = unhex(bodyHex(spec));
    const r = sha(body);
    const meter = new DemandsWork();
    const d = passed([strict(lab("body", REF_KEY_T, refKey(r)), response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, spec))]), [body])], meter);
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    assert.equal(assembleStrict("body", keys(SCHEMA.ref, [refK(r)]), ["L"], d, meter).ok, true);
  });
});
