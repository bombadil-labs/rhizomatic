// Slice 3.22 (docs/alg2/3-22-probe.md): the report relation of one probe over already compared
// demands (spec/alg2/04-coverage.md §4, 01 §1, 05, 06 §§1–4).
//
// Every request, body, receipt, observation and proof below is assembled by the hand encoder and
// signer of ./hand.ts (02 §1, 03 §§1–2, 05 §§1–3, 06 §§1–2), or transcribed from the withdrawal
// file by hand. The expected report relations are hand-encoded from 05 §§1–3 and the field table
// of the brief, and each of the 13 published lengths and hashes of coverage §9 is checked against
// those hand bytes before the witness sees anything. Each expected order, link and count is
// derived by hand in the comment beside it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { compareDemands, type Demand, demandAt, Demands, DemandsWork } from "../src/demands.ts";
import {
  assembleReports, inspectReports, isProbeReports, MAX_REPORTS, ProbeReports, reportAt, reportsValue,
} from "../src/probe.ts";
import { decodeRequest, encodeRequest, type IndexName, type Request, RequestWork } from "../src/request.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import {
  buildReports, readTextNames, checkExpression, checkOperation, encodeValue, ExpressionWork, inspectValue, makeValue, runExpression, runOperation,
  type Value, ValueWork, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  a, A_SPEC, ALL_KEY, ALL_KEY_T, ar, author, AUTHOR_KEY_T, authorKey, bs, clean, COVERAGE, ctxP, header,
  HEADER_T, hex, INCOMING_T, J, K, lab, LOCATION_KEY_T, locationKey, ma, mb, n, NULL, OBSERVATION, observation,
  POINTER_T, pointer, qHex, rec, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, wrap,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings of report relations (05 §§1–3 and the brief's field table)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const REPORT_T = (keyT: string) => ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));
const QUAL = ["other-profiles-observed", "none-observed", "unknown"] as const;
type Rep = readonly [component: string, disposition: "complete" | "unavailable", key: string, qualification: 0 | 1 | 2];
const repHex = ([c, d, k, q]: Rep) => ar(tx(c), tx(d), k, tx(QUAL[q]));
/** A standalone report relation with its rows already in whole-row order. */
const relation = (keyT: string, rows: readonly Rep[]) => HEAD + REPORT_T(keyT) + ar(...rows.map(repHex));
/** A standalone Set(R) of keys already in order. */
const keySet = (keyT: string, keys: readonly string[]) => HEAD + ar("0d", keyT) + ar(...keys);

const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const RT = INCOMING_T.rt;
const NO = 1 as const;
const UNKNOWN = 2 as const;

// Coverage §9 relations, hand-encoded. Keys by Ref sort b, a, n (checked below).
const W_KEYS = keySet(RT, [neg(mb), neg(ma), neg(n)]);
const W_ALL: Rep[] = [
  ["A", "complete", neg(mb), NO], ["A", "complete", neg(ma), NO], ["A", "complete", neg(n), NO],
  ["M", "complete", neg(mb), NO], ["M", "complete", neg(ma), NO], ["M", "complete", neg(n), NO],
];
const W_17: Rep[] = [
  ["A", "complete", neg(mb), NO], ["A", "complete", neg(ma), NO], ["A", "unavailable", neg(n), NO],
  ["M", "complete", neg(mb), NO], ["M", "complete", neg(ma), NO], ["M", "complete", neg(n), NO],
];
const W_1612: Rep[] = [
  ["A", "complete", neg(ma), NO], ["A", "complete", neg(n), NO], ["A", "unavailable", neg(mb), NO],
  ["M", "complete", neg(mb), NO], ["M", "complete", neg(n), NO], ["M", "unavailable", neg(ma), NO],
];
const KA = refKey(a);
const TABLE: [string, string, number, string][] = [
  ["Three keys, also each key projection", W_KEYS, 186, "35b909a17fe9482fbfb36e3ace2b1836ea6f82728b4b7657f57474f4ba3a827d"],
  ["Withdraw", relation(RT, W_ALL), 527, "5a734771b34589d369461abcbb85c2c01738fd84a97857ab2fd79109d4fc4aae"],
  ["17 unavailable", relation(RT, W_17), 530, "09015060853e7ab8358df625e2b6f63044223253ac2b251f5f25427761b69b7e"],
  ["16 and 12 unavailable", relation(RT, W_1612), 533, "882855231e7c1a895e84bb7c637da815045d5e04ad83e310612cf7be200fd1d4"],
  ["No incoming keys, same schema", relation(RT, []), 101, "34a1b5996a82432397adb797c588c7ca524317a454c4f7ce79abe334e31aa99d"],
  ["A alone at n, complete", relation(RT, [["A", "complete", neg(n), NO]]), 172, "1886caf1bf54925502b6fa26f1b4c61acd987cb2654672fa4618a47198231b3a"],
  ["A alone at n, unavailable", relation(RT, [["A", "unavailable", neg(n), NO]]), 175, "03f04fe77e098808a0995dbafe52fa3dfc5da0f9e202fa0ba40e95d1c833b353"],
  ["L unavailable", relation(REF_KEY_T, [["L", "unavailable", KA, UNKNOWN]]), 149, "fb4a75af32ef7d200c1be85bfb8e4ad5e0629fb25d2ca3526eeeb20665de99e0"],
  ["L complete", relation(REF_KEY_T, [["L", "complete", KA, UNKNOWN]]), 146, "a3434f26943cdf9825d23f43ad1c441177ba50fe1a87aa818c03c981bf4861e2"],
  ["Mirror and L, different dispositions", relation(REF_KEY_T, [["L", "complete", KA, UNKNOWN], ["Mirror", "unavailable", KA, UNKNOWN]]), 209,
    "1361d02bda45b322190e6545f6e36ae7184056052814b7e8d47d1ca1378ad9ed"],
  ["Review and Archive, different qualifications", relation(REF_KEY_T, [["Archive", "complete", KA, 0], ["Review", "complete", KA, NO]]), 234,
    "91a080b8184e0a46f346c1517be17e6f2c1a7282daf69a108eaaa14fd617ec6f"],
  ["No batch key", relation(ALL_KEY_T, []), 85, "e940e8b0fb3634dd4bd3be8ead2cc952a17cdf7ac016f1c3c2c7fea4ff586a4d"],
  ["One batch key", relation(ALL_KEY_T, [["L", "complete", ALL_KEY, UNKNOWN]]), 106, "b360d74a5a5cea73f8f8f8cca4d46483de7754aec81fbd618f1312344510eaa0"],
];
const published = (name: string) => TABLE.find((t) => t[0] === name)![1];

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
/** The demand positions of the result positions, through reportAt. */
const links = (run: ProbeReports) =>
  Array.from({ length: inspectReports(run).rows }, (_, r) => reportAt(run, r).demand);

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
const pin = (issuer: string, observer: string, obs: Uint8Array | null): RosterEntry => ({
  issuer: unhex(issuer),
  pin: obs === null ? null : { observer: unhex(observer), observation: unhex(sha(obs)) },
});
const probe = (q: string, roster: RosterEntry[], h: ReturnType<typeof holdings>): Demand =>
  ({ mode: "probe", request: request(q), roster, lookup: h.lookup });

let tokens = 0x1000;
/** K's fresh receipt [q, qual, answer] observed by J under a fresh token: one probe demand. */
function covered(q: string, qual: string, answer: string | null) {
  const z = wrap(K, COVERAGE, receipt(q, qual, answer));
  const o = wrap(J, OBSERVATION, observation(q, K, (++tokens).toString(16).padStart(4, "0"), [sha(z)]));
  const h = holdings([o, z]);
  return { demand: probe(q, [pin(K, J, o)], h), z, o, h };
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: coverage §9 derived independently

describe("coverage §9 lengths and hashes, by hand", () => {
  test("all 13 relations of the table", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the three keys sort b, a, n by Ref", () => {
    assert.ok(mb < ma && ma < n, "b < a < n as hex of equal length");
  });
});

// The withdrawal file, transcribed by hand as in 3.20 and 3.21.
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
  clean(ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(who), NULL, NULL, NULL, "81") + "83" + tx(role) + "83" + "03" + tx("application/cbor"));
const fileBodies = members(withdrawal);
const fileObservations = new Map<string, Uint8Array>();
const fileReceipts = new Map<string, Uint8Array>();
for (const body of fileBodies) {
  const h = hex(body);
  if (h.startsWith(prefix(J, OBSERVATION))) {
    const inner = h.slice(prefix(J, OBSERVATION).length + 4, -2);
    fileObservations.set(inner.slice(2, -2 * 71), body);
  } else if (h.startsWith(prefix(K, COVERAGE))) fileReceipts.set(sha(body), body);
}
const evaluation = fileBodies.find((body) => sha(body) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492")!;
const tail = evaluation.subarray(evaluation.length - (2 + 42 * 169));
const fileProofs = new Map<string, Uint8Array>();
for (let i = 0; i < 42; i += 1) {
  const p = tail.subarray(2 + i * 169 + 2, 2 + (i + 1) * 169);
  fileProofs.set(hex(p.subarray(69, 101)), p);
}

// Questions 12–17 of coverage §6 (receipts §4): M at source 4d revision 02, A at 41 revision 01.
const qW = (c: "M" | "A", t: string) => qHex(c === "M" ? "4d" : "41", c === "M" ? "02" : "01", "01", null, "incoming", RT, neg(t));
const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};
const NEG_EMPTY = response(RT, POINTER_T, []);
const R13 = response(RT, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]);
/** The file's evidence for question i: its observation, the receipt it lists and both author proofs. */
function fileEvidence(i: number) {
  const q = qW(SIX[i]!.c, SIX[i]!.t);
  const o = fileObservations.get(clean(q))!;
  const z = fileReceipts.get(hex(o.subarray(o.length - 33, o.length - 1)))!;
  return { q, o, z };
}
/** Question i from the file. `withhold` drops the observation's author proof. */
function fileDemand(i: number, withhold = false) {
  const { q, o, z } = fileEvidence(i);
  const proofs = withhold ? [fileProofs.get(sha(z))!] : [fileProofs.get(sha(o))!, fileProofs.get(sha(z))!];
  const h = holdings([o, z], proofs);
  return { demand: probe(q, [pin(K, J, o)], h), h };
}
// Demand order: each key b, a, n, then each component in slot order M, A.
const ORDER_MA = [13, 16, 12, 15, 14, 17];
const ORDER_AM = [16, 13, 15, 12, 17, 14];
const KEYS_W = () => keys(SCHEMA.rt, [negK(n), negK(mb), negK(ma)]);

/** For each result position, the report's demand, followed to its q and coverage. */
function follow(run: ProbeReports, position: number) {
  const l = reportAt(run, position);
  const entry = demandAt(inspectReports(run).demands, l.demand);
  return { ...l, entry, coverage: inspectCoverage(entry.coverage) };
}

describe("coverage §9 six questions, three keys", () => {
  test("Withdraw: six demands, the counts fixed during assembly, 51 nodes, links 1,3,5,0,2,4", () => {
    // Counts by hand: each probe looks up its observation and its receipt (2 × 6 = 12 lookups),
    // verifies their two author proofs (12) and reads two candidates per reply (24). Octets per
    // demand: q 113 + observation 302 + proof 167 + receipt 263 + proof 167 = 1,012; × 6 = 6,072.
    assert.equal(113 + 302 + 167 + 263 + 167, 1_012);
    const meter = new DemandsWork();
    const hs = ORDER_MA.map((i) => fileDemand(i));
    const demands = passed(hs.map((x) => x.demand), meter);
    const counts = () => [meter.demands, meter.lookups, meter.verifications, meter.candidates, meter.octets, meter.response.decodes];
    assert.deepEqual(counts(), [6, 12, 12, 24, 6_072, 0]);
    for (const x of hs) x.h.state.armed = true; // no second lookup may occur
    const k = KEYS_W();
    assert.equal(bytesOf(k), clean(W_KEYS));
    const run = assembleReports("incoming", k, ["M", "A"], demands, meter);
    assert.deepEqual(counts(), [6, 12, 12, 24, 6_072, 0]);
    assert.equal(bytesOf(reportsValue(run)), clean(published("Withdraw")));
    // d = 3 (record, Text, Target) and p = 3 for each key: 3 + 6 + 2 × 3 × (4 + 3) = 51.
    assert.equal(meter.probe.nodes, 51);
    // A sorts before M. For A (j = 1): keys b, a, n at demands 1, 3, 5; then M: 0, 2, 4.
    assert.deepEqual(links(run), [1, 3, 5, 0, 2, 4]);
    assert.notDeepEqual(links(run), [3, 0, 4, 1, 5, 2], "not the inverse");
    assert.deepEqual(
      Array.from({ length: 6 }, (_, r) => { const l = reportAt(run, r); return [l.key, l.component]; }),
      [[0, 1], [1, 1], [2, 1], [0, 0], [1, 0], [2, 0]],
    );
    // Every link and commitment: the demand's q is the question of §6 and its coverage the file's.
    const sixth = [16, 15, 17, 13, 12, 14];
    for (let r = 0; r < 6; r += 1) {
      const f = follow(run, r);
      const ev = fileEvidence(sixth[r]!);
      assert.equal(hex(encodeRequest(f.entry.request)), clean(ev.q));
      assert.equal(f.coverage.disposition, "complete");
      assert.equal(f.coverage.qualification, 1);
      assert.equal(hex(f.coverage.digest!), sha(sixth[r] === 13 ? R13 : NEG_EMPTY));
      assert.equal(f.coverage.issuers.length, 1);
      const issuer = f.coverage.issuers[0]!;
      assert.deepEqual([hex(issuer.issuer), hex(issuer.observer)], [K, J]);
      assert.equal(hex(issuer.observation.bytes), hex(ev.o));
      assert.deepEqual(issuer.observation.proofs.map(hex), [hex(fileProofs.get(sha(ev.o))!)]);
      assert.equal(hex(issuer.receipt!.bytes), hex(ev.z));
      assert.deepEqual(issuer.receipt!.proofs.map(hex), [hex(fileProofs.get(sha(ev.z))!)]);
    }
  });

  test("project each row to its key: three groups [0,3], [1,4], [2,5]; the last leads to 17 and 14 and every pin", () => {
    const demands = passed(ORDER_MA.map((i) => fileDemand(i).demand));
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], demands);
    const projected = project(reportsValue(run));
    assert.equal(bytesOf(projected.value), clean(W_KEYS));
    assert.deepEqual(projected.groups, [[0, 3], [1, 4], [2, 5]]);
    const via = projected.groups.map((g) => g.map((r) => ORDER_MA[reportAt(run, r).demand]!));
    assert.deepEqual(via, [[16, 13], [15, 12], [17, 14]]);
    // The last group: two identical empty commitments, two different q and two different pins.
    const [x, y] = projected.groups[2]!.map((r) => follow(run, r));
    assert.equal(hex(x!.coverage.digest!), hex(y!.coverage.digest!));
    assert.notEqual(hex(encodeRequest(x!.entry.request)), hex(encodeRequest(y!.entry.request)));
    assert.notEqual(hex(x!.coverage.issuers[0]!.observation.ref), hex(y!.coverage.issuers[0]!.observation.ref));
    // Each of the six demands is reached exactly once through the groups.
    assert.deepEqual(projected.groups.flat().map((r) => reportAt(run, r).demand).sort(), [0, 1, 2, 3, 4, 5]);
  });

  test("reversed slot A, M: the same bytes, links 0,2,4,1,3,5", () => {
    const demands = passed(ORDER_AM.map((i) => fileDemand(i).demand));
    const run = assembleReports("incoming", KEYS_W(), ["A", "M"], demands);
    assert.equal(bytesOf(reportsValue(run)), clean(published("Withdraw")));
    assert.deepEqual(links(run), [0, 2, 4, 1, 3, 5]);
  });

  test("the input keys permuted and repeated give the same K, bytes and links", () => {
    const demands = passed(ORDER_MA.map((i) => fileDemand(i).demand));
    const k = keys(SCHEMA.rt, [negK(ma), negK(n), negK(mb), negK(ma)]);
    assert.equal(bytesOf(k), clean(W_KEYS));
    const run = assembleReports("incoming", k, ["M", "A"], demands);
    assert.equal(bytesOf(reportsValue(run)), clean(published("Withdraw")));
    assert.deepEqual(links(run), [1, 3, 5, 0, 2, 4]);
  });

  // Receipts §5: W is K's [q, 1, null] and T is J's observation [q, K, 02, [W]] for A at n.
  const Q17 = qW("A", n);
  const W = wrap(K, COVERAGE, receipt(Q17, "01", null));
  const T = wrap(J, OBSERVATION, observation(Q17, K, "02", [sha(W)]));

  test("17 by T listing W: A unavailable at n; the key projection stays fixed", () => {
    assert.deepEqual([W.length, sha(W)], [230, "c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f"]);
    assert.deepEqual([T.length, sha(T)], [302, "1569668c3e05e58e733850ab1ac03835991a0ae56ffad43e08c8e668f9a09f6d"]);
    const six = ORDER_MA.map((i) => (i === 17 ? probe(Q17, [pin(K, J, T)], holdings([T, W])) : fileDemand(i).demand));
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], passed(six));
    assert.equal(bytesOf(reportsValue(run)), clean(published("17 unavailable")));
    assert.deepEqual(links(run), [1, 3, 5, 0, 2, 4]);
    assert.equal(bytesOf(project(reportsValue(run)).value), clean(W_KEYS));
    const f = follow(run, 2);
    assert.deepEqual([f.coverage.disposition, f.coverage.digest], ["unavailable", null]);
    assert.equal(hex(f.coverage.issuers[0]!.receipt!.bytes), hex(W));
  });

  test("withholding T's author proof: the comparison refuses incomplete, so no relation", () => {
    const six = ORDER_MA.map((i) => (i === 17 ? probe(Q17, [pin(K, J, T)], holdings([T, W], [author(W)])) : fileDemand(i).demand));
    assert.equal(refused(six), "incomplete");
  });

  test("16 and 12 unavailable: links 3,5,1,0,4,2 and groups [2,3], [0,5], [1,4]", () => {
    // By hand: A (j = 1) complete at a (1), n (2), then unavailable at b (0): demands 3, 5, 1.
    // M (j = 0) complete at b (0), n (2), then unavailable at a (1): demands 0, 4, 2. Projecting
    // to keys in order b, a, n: b at result 2 and 3, a at 0 and 5, n at 1 and 4.
    const fresh = (i: number, token: string) => {
      const q = qW(SIX[i]!.c, SIX[i]!.t);
      const z = wrap(K, COVERAGE, receipt(q, "01", null));
      const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
      return probe(q, [pin(K, J, o)], holdings([o, z]));
    };
    const six = ORDER_MA.map((i) => (i === 16 ? fresh(16, "41") : i === 12 ? fresh(12, "42") : fileDemand(i).demand));
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], passed(six));
    assert.equal(bytesOf(reportsValue(run)), clean(published("16 and 12 unavailable")));
    assert.deepEqual(links(run), [3, 5, 1, 0, 4, 2]);
    const projected = project(reportsValue(run));
    assert.equal(bytesOf(projected.value), clean(W_KEYS));
    assert.deepEqual(projected.groups, [[2, 3], [0, 5], [1, 4]]);
    assert.deepEqual(projected.groups[0]!.map((r) => ORDER_MA[reportAt(run, r).demand]), [16, 13]);
  });
});

// Receipts §§5–6 for A at n alone: Z, P, S2, SJ, PJ and ZJ.
const QA = qW("A", n);
const D = sha(NEG_EMPTY);
const Z = wrap(K, COVERAGE, receipt(QA, "01", D));
const P = wrap(J, OBSERVATION, observation(QA, K, "01", [sha(Z)]));
const S2 = wrap(J, OBSERVATION, observation(QA, K, "03", []));
const ZJ = wrap(J, COVERAGE, receipt(QA, "01", D));
const SJ = wrap(K, OBSERVATION, observation(QA, J, "11", []));
const PJ = wrap(K, OBSERVATION, observation(QA, J, "12", [sha(ZJ)]));
const WA = wrap(K, COVERAGE, receipt(QA, "01", null));
const TA = wrap(J, OBSERVATION, observation(QA, K, "02", [sha(WA)]));
const KN = () => keys(SCHEMA.rt, [negK(n)]);

describe("coverage §9 A alone at n: receipts §6", () => {
  test("the bodies are those of receipts §§5–6", () => {
    const table: [string, Uint8Array, number, string][] = [
      ["Z", Z, 263, "f6b38162f16131bab3d44b5cf77a2a2805e5070e434cb47e1f493dc67aaba96f"],
      ["P", P, 302, "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5"],
      ["S2", S2, 268, "30fc3e350e000f7fd2ed03feb409477dd440463df197d4bfe2f778a212739ae8"],
      ["ZJ", ZJ, 263, "aee88d0b732186cde245ebf42e209728b09322a8f5dca66d9b3196b734eeaa7e"],
      ["SJ", SJ, 268, "ed82b9b76d454eba08db087026baca9793bd903fcf1fcd55a3291b1213d060aa"],
      ["PJ", PJ, 302, "abcf4b41b2908a41b562ebbf49f6429b47cd59360bfb7d6a93c37bc87ec40e16"],
    ];
    for (const [name, body, octets, ref] of table) assert.deepEqual([body.length, sha(body)], [octets, ref], name);
    assert.equal(hex(P), hex(fileEvidence(17).o), "P is 17's observation in the file");
  });

  const one = (roster: RosterEntry[], bodies: Uint8Array[]) => {
    const run = assembleReports("incoming", KN(), ["A"], passed([probe(QA, roster, holdings(bodies))]));
    return { bytes: bytesOf(reportsValue(run)), coverage: follow(run, 0).coverage };
  };

  test("P alone, P with SJ, P with PJ: one identical complete report; J excluded, silent, agreeing", () => {
    const alone = one([pin(K, J, P)], [P, Z]);
    const silent = one([pin(K, J, P), pin(J, K, SJ)], [P, Z, SJ]);
    const agreeing = one([pin(K, J, P), pin(J, K, PJ)], [P, Z, PJ, ZJ]);
    for (const x of [alone, silent, agreeing]) assert.equal(x.bytes, clean(published("A alone at n, complete")));
    // Issuers in Key order, J before K. Excluded J does not appear; silent J has no receipt.
    assert.deepEqual(alone.coverage.issuers.map((i) => hex(i.issuer)), [K]);
    assert.deepEqual(silent.coverage.issuers.map((i) => [hex(i.issuer), i.receipt === null]), [[J, true], [K, false]]);
    assert.equal(hex(silent.coverage.issuers[0]!.observation.bytes), hex(SJ));
    assert.deepEqual(agreeing.coverage.issuers.map((i) => hex(i.receipt!.bytes)), [hex(ZJ), hex(Z)]);
    for (const x of [alone, silent, agreeing]) assert.equal(hex(x.coverage.digest!), D);
  });

  test("T alone gives one unavailable report; S2 alone cannot establish a report", () => {
    assert.equal(one([pin(K, J, TA)], [TA, WA]).bytes, clean(published("A alone at n, unavailable")));
    assert.equal(refused([probe(QA, [pin(K, J, S2)], holdings([S2]))]), "incomplete");
  });

  test("withholding the observation proof for 17 makes 3.20 fail", () => {
    assert.equal(refused(ORDER_MA.map((i) => fileDemand(i, i === 17).demand)), "incomplete");
  });

  test("a complete report needs neither the actual empty answer nor a nonempty one: probes carry no response", () => {
    // 13's commitment is to a one-row response and 17's to the empty set. Neither is supplied.
    const demands = passed(ORDER_MA.map((i) => fileDemand(i).demand));
    for (let d = 0; d < 6; d += 1) assert.equal(Object.hasOwn(demandAt(demands, d), "response"), false);
    const run = assembleReports("incoming", KEYS_W(), ["M", "A"], demands);
    assert.equal(follow(run, 3).coverage.disposition, "complete");
    assert.equal(hex(follow(run, 3).coverage.digest!), sha(R13));
  });
});

// D's q (receipts §1, Basis §2): body at a, source 53, revision 01, boundary 50.
const QD = lab("body", REF_KEY_T, KA);
const H = response(REF_KEY_T, HEADER_T, [row(KA, header(a, A_SPEC))]);
const E_RESP = response(REF_KEY_T, HEADER_T, []);
const KD = () => keys(SCHEMA.ref, [refK(a)]);
/** K reports [QD, qual, answer] observed by J; J established silent through K's empty observation. */
function basis(answer: string | null, token: number) {
  const z = wrap(K, COVERAGE, receipt(QD, "02", answer));
  const o = wrap(J, OBSERVATION, observation(QD, K, token.toString(16).padStart(2, "0"), [sha(z)]));
  const s = wrap(K, OBSERVATION, observation(QD, J, (token + 1).toString(16).padStart(2, "0"), []));
  return probe(QD, [pin(K, J, o), pin(J, K, s)], holdings([o, z, s]));
}

describe("coverage §9 one question, two names", () => {
  test("L: unavailable in T, complete with E in V; with H's commitment the report bytes stay fixed", () => {
    const t = assembleReports("body", KD(), ["L"], passed([basis(null, 0x51)]));
    assert.equal(bytesOf(reportsValue(t)), clean(published("L unavailable")));
    const v = assembleReports("body", KD(), ["L"], passed([basis(sha(E_RESP), 0x53)]));
    const vh = assembleReports("body", KD(), ["L"], passed([basis(sha(H), 0x55)]));
    assert.equal(bytesOf(reportsValue(v)), clean(published("L complete")));
    assert.equal(bytesOf(reportsValue(vh)), clean(published("L complete")));
    // Identical report bytes, different evidence behind them.
    assert.equal(hex(follow(v, 0).coverage.digest!), sha(E_RESP));
    assert.equal(hex(follow(vh, 0).coverage.digest!), sha(H));
    for (const run of [t, v, vh]) {
      const c = follow(run, 0).coverage;
      assert.equal(c.qualification, 2);
      assert.deepEqual(c.issuers.map((i) => [hex(i.issuer), i.receipt === null]), [[J, true], [K, false]]);
    }
    // Projecting each report to the empty record gives the 36-octet singleton.
    const empty = projectWith(reportsValue(t), ["record", []]);
    assert.equal(bytesOf(empty.value), clean(HEAD + ar("0d", rec()) + ar("80")));
    assert.equal(unhex(HEAD + ar("0d", rec()) + ar("80")).length, 36);
  });

  // Mirror: Yx listing Ux; L: O listing C (receipts §2). Each K observed by J.
  const UX = wrap(K, COVERAGE, receipt(QD, "02", null));
  const YX = wrap(J, OBSERVATION, observation(QD, K, "30", [sha(UX)]));
  const C = wrap(K, COVERAGE, receipt(QD, "02", sha(H)));
  const O = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C)]));
  const mirror = () => probe(QD, [pin(K, J, YX)], holdings([YX, UX]));
  const ell = () => probe(QD, [pin(K, J, O)], holdings([O, C]));

  test("Mirror, L at one q disagreeing: L complete first, Mirror unavailable; both pins kept", () => {
    assert.equal(sha(C), "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2");
    assert.equal(sha(O), "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d");
    const run = assembleReports("body", KD(), ["Mirror", "L"], passed([mirror(), ell()]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("Mirror and L, different dispositions")));
    assert.deepEqual(links(run), [1, 0]);
    assert.equal(hex(follow(run, 0).coverage.issuers[0]!.observation.bytes), hex(O));
    assert.equal(hex(follow(run, 1).coverage.issuers[0]!.observation.bytes), hex(YX));
  });

  test("Mirror with the same complete evidence as L still gives two rows", () => {
    const run = assembleReports("body", KD(), ["Mirror", "L"], passed([ell(), ell()]));
    const expected = relation(REF_KEY_T, [["L", "complete", KA, UNKNOWN], ["Mirror", "complete", KA, UNKNOWN]]);
    assert.equal(bytesOf(reportsValue(run)), clean(expected));
    assert.equal(inspectReports(run).rows, 2);
  });

  test("a conflicting qualification for the same inventory fails in 3.20", () => {
    assert.equal(refused([covered(QD, "01", null).demand, covered(QD, "02", null).demand]), "incomplete");
  });

  test("Review and Archive: all qualifications; Archive first with other-profiles-observed", () => {
    const qr = qHex("52", "01", "50", null, "body", REF_KEY_T, KA);
    const qa = qHex("41", "01", "50", null, "body", REF_KEY_T, KA);
    const run = assembleReports("body", KD(), ["Review", "Archive"],
      passed([covered(qr, "01", sha(E_RESP)).demand, covered(qa, "00", sha(E_RESP)).demand]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("Review and Archive, different qualifications")));
    assert.deepEqual(links(run), [1, 0]);
    assert.deepEqual([follow(run, 0).coverage.qualification, follow(run, 1).coverage.qualification], [0, 1]);
  });

  test("batch: no key needs no coverage; one empty key needs one decision with no rows behind it", () => {
    const qAll = lab("all", ALL_KEY_T, ALL_KEY);
    const none = assembleReports("all", keys(SCHEMA.all, []), ["L"], passed([]));
    assert.equal(bytesOf(reportsValue(none)), clean(published("No batch key")));
    assert.equal(inspectReports(none).rows, 0);
    const allEmpty = response(ALL_KEY_T, HEADER_T, []);
    const one = assembleReports("all", keys(SCHEMA.all, [[]]), ["L"], passed([covered(qAll, "02", sha(allEmpty)).demand]));
    assert.equal(bytesOf(reportsValue(one)), clean(published("One batch key")));
    assert.equal(hex(follow(one, 0).coverage.digest!), sha(allEmpty));
  });

  test("no incoming keys at Withdraw: 101 octets, the schema kept on empty", () => {
    const run = assembleReports("incoming", keys(SCHEMA.rt, []), ["M", "A"], passed([]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("No incoming keys, same schema")));
    assert.deepEqual(inspectReports(run).names, ["M", "A"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Relational helpers over the result: project and constructors

function project(v: Value) {
  return projectWith(v, ["field", ["row"], "key"]);
}
function projectWith(v: Value, expression: unknown) {
  const type = inspectValueType(v);
  const op = checkOperation(["project", ["R"], expression], [["R", "relation", type]]);
  assert.ok(op.ok, "project checks");
  const r = runOperation(op.operation, [["R", v]]);
  assert.ok(r.ok, "project runs");
  const l = r.run.links();
  assert.equal(l.kind, "project");
  return { value: r.run.result, groups: l.kind === "project" ? l.contributors : [], nodes: r.run.resultNodes };
}
const inspectValueType = (v: Value) => inspectValue(v).type;

// ---------------------------------------------------------------------------------------------
// Evidence 3: indexes, shapes, schemas, Text order and reuse

describe("indexes, schemas and names", () => {
  const X = (h: string) => tg.ref(h);
  const R1 = "11".repeat(32);
  const cases: [IndexName, string, ValueType, string, ValueInput][] = [
    ["body", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1)],
    ["pointers", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1)],
    ["proof", REF_KEY_T, SCHEMA.ref, refKey(R1), refK(R1)],
    ["author", AUTHOR_KEY_T, SCHEMA.author, authorKey(K), [["author", { kind: "key", key: unhex(K) }]]],
    ["location", LOCATION_KEY_T, SCHEMA.location, locationKey("loc", "at"),
      [["locator", { kind: "text", value: "loc" }], ["scheme", { kind: "text", value: "at" }]]],
    ["all", ALL_KEY_T, SCHEMA.all, ALL_KEY, []],
    ["incoming", INCOMING_T.t, SCHEMA.t, ar(X(R1)), [["target", refT(R1)]]],
    ["incoming", INCOMING_T.rt, SCHEMA.rt, ar(tx("r"), X(R1)), [["role", { kind: "text", value: "r" }], ["target", refT(R1)]]],
    ["incoming", INCOMING_T.ct, SCHEMA.ct, ar(ctxP(null), X(R1)), [["context", { kind: "none" }], ["target", refT(R1)]]],
    ["incoming", INCOMING_T.crt, SCHEMA.crt, ar(ctxP("c"), tx("r"), X(R1)),
      [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["role", { kind: "text", value: "r" }], ["target", refT(R1)]]],
  ];

  test("each index and incoming shape with empty and nonempty K", () => {
    for (const [index, keyT, schema, keyP, input] of cases) {
      const empty = assembleReports(index, keys(schema, []), ["L"], passed([]));
      assert.equal(bytesOf(reportsValue(empty)), clean(relation(keyT, [])), `${index} empty`);
      const one = assembleReports(index, keys(schema, [input]), ["L"], passed([covered(lab(index, keyT, keyP), "02", null).demand]));
      assert.equal(bytesOf(reportsValue(one)), clean(relation(keyT, [["L", "unavailable", keyP, UNKNOWN]])), `${index} one`);
    }
  });

  test("exact schemas: a Set of bare Refs, another index's schema and a non-Set are refused", () => {
    const bare = makeValue(T_SET({ kind: "ref" }), [refT(R1)]);
    assert.ok(bare.ok);
    assert.throws(() => assembleReports("body", bare.value, ["L"], passed([])), TypeError);
    assert.throws(() => assembleReports("body", keys(SCHEMA.author, []), ["L"], passed([])), TypeError);
    assert.throws(() => assembleReports("incoming", keys(SCHEMA.ref, []), ["L"], passed([])), TypeError);
    assert.throws(() => assembleReports("all", keys(SCHEMA.ref, []), ["L"], passed([])), TypeError);
    const single = makeValue(SCHEMA.ref, refK(R1));
    assert.ok(single.ok);
    assert.throws(() => assembleReports("body", single.value, ["L"], passed([])), TypeError);
    // For all, zero keys and one empty record differ: one empty key needs one demand.
    assert.throws(() => assembleReports("all", keys(SCHEMA.all, [[]]), ["L"], passed([])), TypeError);
  });

  test("explicit None context versus omitted context: different schemas, different keys", () => {
    const ct = keys(SCHEMA.ct, [[["context", { kind: "none" }], ["target", refT(R1)]]]);
    const qT = covered(lab("incoming", INCOMING_T.t, ar(X(R1))), "02", null).demand;
    assert.throws(() => assembleReports("incoming", ct, ["L"], passed([qT])), TypeError);
    // A key of another legal incoming shape: role and target against context, role and target.
    const crt = keys(SCHEMA.crt, [[["context", { kind: "none" }], ["role", { kind: "text", value: "r" }], ["target", refT(R1)]]]);
    const qRT = covered(lab("incoming", INCOMING_T.rt, ar(tx("r"), X(R1))), "02", null).demand;
    assert.throws(() => assembleReports("incoming", crt, ["L"], passed([qRT])), TypeError);
  });

  // Number targets: 1/2 = [01, 1, 2] and 1/3 = [01, 1, 3]. By wire bytes 1/2 sorts first; by
  // value 1/3 < 1/2, so K is [1/3, 1/2] and the demands must follow that order.
  const numK = (nm: number, d: number): ValueInput => [["target", { kind: "number", numerator: BigInt(nm), denominator: BigInt(d) }]];
  const numQ = (nm: number, d: number) => lab("incoming", INCOMING_T.t, ar(tg.num(nm, d)));

  test("a Number key in Target with keys ordered differently from their wire bytes", () => {
    assert.ok(clean(tg.num(1, 2)) < clean(tg.num(1, 3)));
    const k = keys(SCHEMA.t, [numK(1, 2), numK(1, 3)]);
    const run = assembleReports("incoming", k, ["L"], passed([covered(numQ(1, 3), "02", null).demand, covered(numQ(1, 2), "02", null).demand]));
    assert.equal(bytesOf(reportsValue(run)), clean(relation(INCOMING_T.t, [
      ["L", "unavailable", ar(tg.num(1, 3)), UNKNOWN], ["L", "unavailable", ar(tg.num(1, 2)), UNKNOWN]])));
    // Demands in wire order are swapped unequal keys.
    assert.throws(() => assembleReports("incoming", k, ["L"],
      passed([covered(numQ(1, 2), "02", null).demand, covered(numQ(1, 3), "02", null).demand])), TypeError);
  });

  test("only the denominator changed: a key mismatch", () => {
    const k = keys(SCHEMA.t, [numK(1, 3)]);
    assert.throws(() => assembleReports("incoming", k, ["L"], passed([covered(numQ(1, 4), "02", null).demand])), TypeError);
    assembleReports("incoming", k, ["L"], passed([covered(numQ(1, 3), "02", null).demand]));
  });

  const names = (list: string[]) => {
    const all = list.map(() => covered(QD, "02", null).demand);
    return assembleReports("body", KD(), list, passed(all));
  };
  const component = (run: ProbeReports) =>
    (inspectValue(reportsValue(run)).value as [string, ValueInput][][]).map((r) => (r[0]![1] as { value: string }).value);

  test("the empty Text is a component name", () => {
    const run = names([""]);
    assert.equal(bytesOf(reportsValue(run)), clean(relation(REF_KEY_T, [["", "unavailable", KA, UNKNOWN]])));
    assert.deepEqual(inspectReports(run).names, [""]);
  });

  test("UTF-8 order: U+E000 before U+10000; composed and decomposed distinct; a literal leading U+FEFF", () => {
    // UTF-16 code units would put U+10000 (D800 DC00) before U+E000; UTF-8 puts EE 80 80 first.
    assert.deepEqual(component(names(["\u{10000}", ""])), ["", "\u{10000}"]);
    // e + U+0301 (65 CC 81) before U+00E9 (C3 A9).
    assert.deepEqual(component(names(["é", "é"])), ["é", "é"]);
    // U+FEFF (EF BB BF) is a character of the name, not a byte order mark.
    const bom = names(["﻿L", "L"]);
    assert.deepEqual(component(bom), ["L", "﻿L"]);
    assert.equal(bytesOf(reportsValue(bom)), clean(relation(REF_KEY_T, [
      ["L", "unavailable", KA, UNKNOWN], ["﻿L", "unavailable", KA, UNKNOWN]])));
  });

  test("reuse: the result and one row inside a constructor cost as equal rebuilt values", () => {
    const run = names(["Mirror", "L"]);
    const ours = reportsValue(run);
    const rebuilt = makeValue(inspectValue(ours).type, inspectValue(ours).value);
    assert.ok(rebuilt.ok);
    assert.equal(bytesOf(rebuilt.value), bytesOf(ours));
    const wrapped = (v: Value) => {
      const m = new ExpressionWork();
      const e = checkExpression(["record", [["r", ["literal", v]]]], undefined, [], m);
      assert.ok(e.ok);
      const before = m.constructedNodes;
      assert.ok(runExpression(e.expression, undefined, [], m).ok);
      return m.constructedNodes - before;
    };
    assert.equal(wrapped(ours), wrapped(rebuilt.value));
    // Record type 1 + one field type of the result (d + 5) and the result payload: 2 + 6 + 1 + 2 × (4 + 2) = 21.
    assert.equal(wrapped(ours), 1 + (2 + 5) + 1 + (1 + 2 * (4 + 2)));
    const rowWrap = (v: Value) => projectWith(v, ["record", [["x", ["row"]]]]).nodes;
    assert.equal(rowWrap(ours), rowWrap(rebuilt.value));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: misuse

describe("misuse", () => {
  const two = () => passed([covered(QD, "02", null).demand, covered(QD, "02", null).demand]);

  test("the report builder cannot add a 129th type level even on an empty Set", () => {
    // The field type can have 126 levels under the record and Set. The standalone
    // builder also accepts checked Sets that are deeper than any legal probe key.
    let type: ValueType = TEXT;
    for (let level = 1; level < 126; level++) type = { kind: "list", of: type };
    const meter = new ValueWork();
    const names = readTextNames(["L"], meter, new DemandsWork(meter).probe);
    const build = (t: ValueType) => buildReports(keys(t, []), names, new Uint8Array(), meter);
    const fit = inspectValue(build(type).value);
    assert.ok(makeValue(fit.type, fit.value).ok);
    assert.throws(() => build({ kind: "list", of: type }), ExecutionLimit);
  });

  test("the builder bounds the product before copying codes and checks their actual extent", () => {
    const m = new DemandsWork();
    const slot = readTextNames(["L"], m.value, m.probe);
    const build = (k: Value, codes: Uint8Array) => buildReports(k, slot, codes, m.value);
    const huge = keys(TEXT, Array.from({ length: 1_025 }, (_, i) => ({ kind: "text", value: String(i) })));
    assert.throws(() => build(huge, new Uint8Array()), ExecutionLimit);
    const disguised = Object.defineProperty(new Uint8Array(0), "length", { value: 1 });
    assert.throws(() => build(KD(), disguised), TypeError);
    for (const bad of [3, 7, 8, 255]) assert.throws(() => build(KD(), Uint8Array.of(bad)), TypeError);
  });

  test("name work includes the prefix and duplicate comparison on a refused slot", () => {
    const m = new DemandsWork();
    const prefix = "é".repeat(100);
    const before = m.value.octets;
    assert.throws(() => assembleReports("body", keys(SCHEMA.ref, []), [prefix, prefix], passed([]), m), TypeError);
    assert.equal(m.probe.names, 2);
    assert.equal(m.probe.nameComparisons, 2);
    // Two 200-octet names read once, then compared in the sort and the duplicate check.
    assert.ok(m.value.octets - before >= 1_200);
  });

  test("forged handles and meter throw TypeError", () => {
    const d = two();
    assert.throws(() => assembleReports("body", {} as Value, ["M", "A"], d), TypeError);
    assert.throws(() => assembleReports("body", Object.create(KD()) as Value, ["M", "A"], d), TypeError);
    assert.throws(() => assembleReports("body", KD(), ["M", "A"], Object.create(d) as Demands), TypeError);
    assert.throws(() => assembleReports("body", KD(), ["M", "A"], d, {} as DemandsWork), TypeError);
    assert.throws(() => reportAt({} as ProbeReports, 0), TypeError);
    assert.throws(() => inspectReports(Object.create(assembleReports("body", KD(), ["M", "A"], d))), TypeError);
    assert.equal(isProbeReports({}), false);
  });

  test("invalid index and key types", () => {
    const d = two();
    assert.throws(() => assembleReports("bodies" as IndexName, KD(), ["M", "A"], d), TypeError);
    assert.throws(() => assembleReports(1 as unknown as IndexName, KD(), ["M", "A"], d), TypeError);
    assert.throws(() => assembleReports("body", keys(SCHEMA.author, []), ["M", "A"], d), TypeError);
  });

  test("names: duplicates, unpaired surrogates, an empty slot, holes and non-strings", () => {
    const d = two();
    for (const bad of [["M", "M"], ["M", "\uD800"], ["\uDC00", "A"], [], ["M", 1], ["M", null]] as unknown[][]) {
      assert.throws(() => assembleReports("body", KD(), bad as string[], d), TypeError, JSON.stringify(bad));
    }
    assert.throws(() => assembleReports("body", KD(), ["M", , "A"] as string[], passed([])), TypeError);
    assert.throws(() => assembleReports("body", KD(), "MA" as unknown as string[], d), TypeError);
  });

  test("a missing or extra position, a strict entry, a wrong index with the same key schema", () => {
    const one = covered(QD, "02", null);
    assert.throws(() => assembleReports("body", KD(), ["M", "A"], passed([one.demand])), TypeError);
    assert.throws(() => assembleReports("body", KD(), ["M"], two()), TypeError);
    const strict: Demand = { ...covered(QD, "02", sha(E_RESP)).demand, mode: "strict", response: unhex(E_RESP), candidates: [] } as Demand;
    assert.throws(() => assembleReports("body", KD(), ["L"], passed([strict])), TypeError);
    assert.throws(() => assembleReports("pointers", KD(), ["L"], passed([covered(QD, "02", null).demand])), TypeError);
  });

  // Two keys a and b, one column: the scope of the second must equal the first's.
  const KAB = () => keys(SCHEMA.ref, [refK(a), refK(mb)]);
  const ordered = [a, mb].sort();
  const column = (second: string) => passed([covered(lab("body", REF_KEY_T, refKey(ordered[0]!)), "02", null).demand,
    covered(second, "02", null).demand]);

  test("swapped unequal keys and a changed scope midway through a column: revision alone, a redundant cutoff alone", () => {
    assembleReports("body", KAB(), ["L"], column(lab("body", REF_KEY_T, refKey(ordered[1]!))));
    assert.throws(() => assembleReports("body", KAB(), ["L"], passed([
      covered(lab("body", REF_KEY_T, refKey(ordered[1]!)), "02", null).demand,
      covered(lab("body", REF_KEY_T, refKey(ordered[0]!)), "02", null).demand])), TypeError, "swapped");
    assert.throws(() => assembleReports("body", KAB(), ["L"],
      column(qHex("53", "02", "50", null, "body", REF_KEY_T, refKey(ordered[1]!)))), TypeError, "revision");
    // [3, 0, true] admits every body here, yet it is part of the scope.
    assert.throws(() => assembleReports("body", KAB(), ["L"],
      column(lab("body", REF_KEY_T, refKey(ordered[1]!), null, [[3, 0, true]]))), TypeError, "cutoff");
    assert.throws(() => assembleReports("body", KAB(), ["L"],
      column(lab("body", REF_KEY_T, refKey(ordered[1]!), 5n))), TypeError, "at");
  });

  test("single reads: the length and each name once, in sequence; host exceptions preserved", () => {
    const d = two();
    const reads: string[] = [];
    const proxy = new Proxy(["M", "A"], {
      get(target, key, receiver) {
        reads.push(String(key));
        return Reflect.get(target, key, receiver);
      },
    });
    assembleReports("body", KD(), proxy, d);
    assert.deepEqual(reads, ["length", "0", "1"]);
    const boom = new Error("host");
    const throwing = new Proxy(["M", "A"], { get: (t, key) => { if (key === "1") throw boom; return Reflect.get(t, key); } });
    assert.throws(() => assembleReports("body", KD(), throwing, d), (e) => e === boom);
  });

  test("hostile array methods are never called", () => {
    const list = ["M", "A"];
    for (const method of ["map", "sort", "slice", "forEach", "includes", "indexOf", "entries", "values", Symbol.iterator] as const) {
      Object.defineProperty(list, method, { value: () => assert.fail(`called ${String(method)}`) });
    }
    const run = assembleReports("body", KD(), list, two());
    assert.deepEqual(inspectReports(run).names, ["M", "A"]);
  });

  test("mutated copies and bindings change nothing; repeated calls on one meter agree", () => {
    const d = two();
    const list = ["M", "A"];
    const meter = new DemandsWork();
    const run = assembleReports("body", KD(), list, d, meter);
    const before = bytesOf(reportsValue(run));
    list[0] = "Z";
    list.length = 1;
    const shown = inspectReports(run);
    shown.names[0] = "Q";
    assert.deepEqual(inspectReports(run).names, ["M", "A"]);
    assert.equal(Object.isFrozen(reportAt(run, 0)), true);
    const again = assembleReports("body", KD(), ["M", "A"], d, meter);
    assert.equal(bytesOf(reportsValue(again)), before);
    assert.deepEqual(links(again), links(run));
    assert.deepEqual([meter.probe.calls, meter.probe.rows, meter.probe.positions], [2, 4, 4]);
  });

  test("bad result positions throw RangeError", () => {
    const run = assembleReports("body", KD(), ["M", "A"], two());
    for (const p of [-1, 2, 1.5, NaN, Infinity, "0", null]) assert.throws(() => reportAt(run, p as number), RangeError, String(p));
  });

  test("every lookup armed to throw after comparison: no second lookup occurs", () => {
    const xs = [covered(QD, "02", null), covered(QD, "02", null)];
    const d = passed(xs.map((x) => x.demand));
    for (const x of xs) x.h.state.armed = true;
    assembleReports("body", KD(), ["M", "A"], d);
    assert.deepEqual(xs.map((x) => x.h.state.calls), [2, 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: limits and work

describe("limits and work", () => {
  const distinct = (count: number) => Array.from({ length: count }, (_, i) => `n${i}`);

  test("1,024 distinct names on empty K pass; 1,025 stop before any entry", () => {
    const meter = new DemandsWork();
    const run = assembleReports("body", keys(SCHEMA.ref, []), distinct(MAX_REPORTS), passed([]), meter);
    assert.equal(inspectReports(run).rows, 0);
    // A merge sort of 1,024 compares at most 1,024 × 10 − 1,024 + 1 = 9,217, plus 1,023 adjacent checks.
    assert.ok(meter.probe.nameComparisons <= 9_217 + 1_023, `${meter.probe.nameComparisons}`);
    assert.deepEqual([meter.probe.names, meter.probe.positions, meter.probe.rows, meter.probe.retained], [1_024, 0, 0, 1_024]);
    const reads: string[] = [];
    const over = new Proxy(distinct(1_025), { get: (t, key) => { reads.push(String(key)); return Reflect.get(t, key); } });
    assert.throws(() => assembleReports("body", keys(SCHEMA.ref, []), over, passed([])), ExecutionLimit);
    assert.deepEqual(reads, ["length"]);
  });

  const refs = (count: number) => Array.from({ length: count }, (_, i) => (i + 1).toString(16).padStart(64, "0"));

  test("32 keys × 32 names with an empty comparison: the count mismatch throws TypeError; 33 keys stop first", () => {
    const k32 = keys(SCHEMA.ref, refs(32).map(refK));
    assert.throws(() => assembleReports("body", k32, distinct(32), passed([])), TypeError);
    const k33 = keys(SCHEMA.ref, refs(33).map(refK));
    assert.throws(() => assembleReports("body", k33, distinct(32), passed([])), ExecutionLimit);
  });

  test("128 signed positions on 16 keys × 8 names: bounded ordering and key checks", () => {
    // By hand: 16 × 8 = 128 positions and key checks, (16 − 1) × 8 = 120 scope checks, one link
    // per row and one ordinal per name retained (136). Each component gets one disposition per key
    // by (i + j) mod 3: 0 unavailable, else complete.
    const ks = refs(16);
    const slot = distinct(8);
    const demands: Demand[] = [];
    const expected: Rep[] = [];
    for (let i = 0; i < 16; i += 1) {
      for (let j = 0; j < 8; j += 1) {
        const unavailable = (i + j) % 3 === 0;
        demands.push(covered(lab("body", REF_KEY_T, refKey(ks[i]!)), "02", unavailable ? null : sha(E_RESP)).demand);
        expected.push([slot[j]!, unavailable ? "unavailable" : "complete", refKey(ks[i]!), UNKNOWN]);
      }
    }
    const byText = (x: string, y: string) => (Buffer.compare(Buffer.from(x), Buffer.from(y)));
    expected.sort((x, y) => byText(x[0], y[0]) || byText(x[1], y[1]) || (ks.indexOf(x[2].slice(6)) - ks.indexOf(y[2].slice(6))));
    const meter = new DemandsWork();
    const d = passed(demands, meter);
    const run = assembleReports("body", keys(SCHEMA.ref, ks.map(refK)), slot, d, meter);
    assert.equal(bytesOf(reportsValue(run)), clean(relation(REF_KEY_T, expected)));
    const w = meter.probe;
    assert.deepEqual([w.positions, w.keyChecks, w.scopeChecks, w.rows, w.retained], [128, 128, 120, 128, 136]);
    // 8 names: a merge sort uses at most 8 × 3 − 8 + 1 = 17 comparisons, plus 7 adjacent checks.
    assert.ok(w.nameComparisons <= 17 + 7, `${w.nameComparisons}`);
    // d = 2 and p = 2: 2 + 6 + 8 × 16 × 6 = 776.
    assert.equal(w.nodes, 776);
  });

  // X(w) = 256^(w−1) has w magnitude octets.
  const XW = (w: number) => 1n << BigInt(8 * (w - 1));
  const WIDE = [XW(512), XW(1_024) + 1n] as const;

  test("the wide fraction: 1,048,576 units in 3.20, then assembly on the spent meter", () => {
    // K and q on their own meters: each spends 512 × 1,024 = 524,288 units once.
    const km = new ValueWork();
    const k = keys(SCHEMA.t, [[["target", { kind: "number", numerator: WIDE[0], denominator: WIDE[1] }]]], km);
    assert.equal(km.work.fractions, 524_288);
    const q = lab("incoming", INCOMING_T.t, ar(tg.num(WIDE[0], WIDE[1])));
    const meter = new DemandsWork();
    const d = passed([covered(q, "02", null).demand], meter);
    // The receipt and the observation each embed q: 2 × 524,288.
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    const run = assembleReports("incoming", k, ["L"], d, meter);
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    assert.equal(bytesOf(reportsValue(run)), clean(relation(INCOMING_T.t, [["L", "unavailable", ar(tg.num(WIDE[0], WIDE[1])), UNKNOWN]])));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test is small and runs alone.

describe("named faults", () => {
  test("fault: dropping unavailable", () => {
    const Q = qW("A", n);
    const z = wrap(K, COVERAGE, receipt(Q, "01", null));
    const o = wrap(J, OBSERVATION, observation(Q, K, "02", [sha(z)]));
    const run = assembleReports("incoming", KN(), ["A"], passed([probe(Q, [pin(K, J, o)], holdings([o, z]))]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("A alone at n, unavailable")));
  });

  test("fault: using slot order", () => {
    const run = assembleReports("body", KD(), ["Mirror", "L"],
      passed([covered(QD, "02", null).demand, covered(QD, "02", sha(H)).demand]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("Mirror and L, different dispositions")));
  });

  test("fault: sorting key before disposition", () => {
    // One name, keys b < a by Ref: b unavailable, a complete. Complete a (demand 1) comes first.
    const k = keys(SCHEMA.rt, [negK(mb), negK(ma)]);
    const run = assembleReports("incoming", k, ["A"],
      passed([covered(qW("A", mb), "01", null).demand, covered(qW("A", ma), "01", D).demand]));
    assert.deepEqual(links(run), [1, 0]);
  });

  test("fault: merging distinct names at equal q", () => {
    const run = assembleReports("body", KD(), ["Mirror", "L"],
      passed([covered(QD, "02", sha(H)).demand, covered(QD, "02", sha(H)).demand]));
    assert.equal(inspectReports(run).rows, 2);
  });

  test("fault: exchanging two qualifications", () => {
    const run = assembleReports("body", KD(), ["Review", "Archive"], passed([
      covered(qHex("52", "01", "50", null, "body", REF_KEY_T, KA), "01", sha(E_RESP)).demand,
      covered(qHex("41", "01", "50", null, "body", REF_KEY_T, KA), "00", sha(E_RESP)).demand]));
    assert.equal(bytesOf(reportsValue(run)), clean(published("Review and Archive, different qualifications")));
  });

  test("fault: taking the inverse demand permutation", () => {
    // Three names over one key: slot z, a, m sorts a, m, z, so demands 1, 2, 0; the inverse is 2, 0, 1.
    const run = assembleReports("body", KD(), ["z", "a", "m"],
      passed([covered(QD, "02", null).demand, covered(QD, "02", null).demand, covered(QD, "02", null).demand]));
    assert.deepEqual(links(run), [1, 2, 0]);
  });

  test("fault: losing one link from a projected key to its demands", () => {
    // Slot L, Mirror: L sorts first, so the links are 0, 1 and the projected key has both demands.
    const run = assembleReports("body", KD(), ["L", "Mirror"],
      passed([covered(QD, "02", null).demand, covered(QD, "02", null).demand]));
    const groups = project(reportsValue(run)).groups;
    assert.deepEqual(groups.flat().map((r) => reportAt(run, r).demand).sort(), [0, 1]);
  });

  test("fault: accepting a swapped key", () => {
    const sorted = [a, mb].sort();
    const k = keys(SCHEMA.ref, [refK(a), refK(mb)]);
    assert.throws(() => assembleReports("body", k, ["L"], passed([
      covered(lab("body", REF_KEY_T, refKey(sorted[1]!)), "02", null).demand,
      covered(lab("body", REF_KEY_T, refKey(sorted[0]!)), "02", null).demand])), TypeError);
  });

  test("fault: ignoring a changed cutoff", () => {
    const sorted = [a, mb].sort();
    const k = keys(SCHEMA.ref, [refK(a), refK(mb)]);
    assert.throws(() => assembleReports("body", k, ["L"], passed([
      covered(lab("body", REF_KEY_T, refKey(sorted[0]!)), "02", null).demand,
      covered(lab("body", REF_KEY_T, refKey(sorted[1]!), null, [[3, 0, true]]), "02", null).demand])), TypeError);
  });

  test("fault: accepting strict entries", () => {
    const strict = { ...covered(QD, "02", sha(E_RESP)).demand, mode: "strict", response: unhex(E_RESP), candidates: [] } as Demand;
    assert.throws(() => assembleReports("body", KD(), ["L"], passed([strict])), TypeError);
  });

  test("fault: revalidating the wide fraction", () => {
    const XW = (w: number) => 1n << BigInt(8 * (w - 1));
    const [nm, dn] = [XW(512), XW(1_024) + 1n];
    const k = keys(SCHEMA.t, [[["target", { kind: "number", numerator: nm, denominator: dn }]]]);
    const meter = new DemandsWork();
    const d = passed([covered(lab("incoming", INCOMING_T.t, ar(tg.num(nm, dn))), "02", null).demand], meter);
    assert.equal(inspectReports(assembleReports("incoming", k, ["L"], d, meter)).rows, 1);
  });
});
