// Slice 3.24 (docs/alg2/3-24-acquire.md): which questions leave the reader? One fixed probe or
// strict read acquired through synchronous keyed callbacks (coverage §11, spec/alg2/04 §§1–5, 06).
//
// Every request, body, typed response, receipt, observation, proof and report relation below is
// assembled by the hand encoder and signer of ./hand.ts (02 §1, 03 §§1–2, 05 §§1–3, 06 §§1–2),
// or transcribed from the withdrawal file by hand. Each published length and hash of coverage §11
// is checked against hand bytes before the witness sees anything. Each pin is derived
// independently from the stipulated holdings of handoff §4 (token 01, one receipt, qualification
// 1) and only then compared with the file. Each callback is keyed: it accepts exactly the listed
// inputs and throws on anything else, records its route and exact argument, and checks that it
// is called as a plain function with one argument.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { acquire, type Column, MAX_COLUMNS, MAX_POSITIONS, type StrictAnswer } from "../src/acquire.ts";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { compareAcquisition, demandAt, DemandsWork } from "../src/demands.ts";
import { inspectReports, type ProbeReports, reportAt, reportsValue } from "../src/probe.ts";
import { encodeRequest, isRequest, type IndexName, type Request } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { contributorsAt, inspectStrict, type StrictRead, strictMisses, strictRange, strictValue } from "../src/strict.ts";
import { encodeValue, inspectValue, makeValue, type Value, ValueWork, type ValueInput, type ValueType } from "../src/value.ts";
import {
  a, A, A_SPEC, ALL_KEY, bodyHex, ALL_KEY_T, ar, author, AUTHOR_KEY_T, authorKey, clean, COVERAGE, HEADER_T, header, hex, INCOMING_T,
  incomingKey, J, K, lab, LOCATION_KEY_T, locationKey, m, M, ma, mb, N, n, OBSERVATION, observation, POINTER_T, pointer,
  qHex, rec, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const REPORT_T = (keyT: string) => ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));
const QUAL = ["other-profiles-observed", "none-observed", "unknown"] as const;
type Rep = readonly [component: string, disposition: "complete" | "unavailable", key: string, qualification: 0 | 1 | 2];
/** A standalone report relation with its rows already in whole-row order. */
const relation = (keyT: string, rows: readonly Rep[]) =>
  HEAD + REPORT_T(keyT) + ar(...rows.map(([c, d, k, q]) => ar(tx(c), tx(d), k, tx(QUAL[q]))));
const utf8hex = (s: string) => Buffer.from(s, "utf8").toString("hex");

const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const N_AND_D = response(RT, POINTER_T, [ROW_N, ROW_D]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);
const W_ALL: Rep[] = [
  ["A", "complete", neg(mb), 1], ["A", "complete", neg(ma), 1], ["A", "complete", neg(n), 1],
  ["M", "complete", neg(mb), 1], ["M", "complete", neg(ma), 1], ["M", "complete", neg(n), 1],
];
const W_17: Rep[] = [
  ["A", "complete", neg(mb), 1], ["A", "complete", neg(ma), 1], ["A", "unavailable", neg(n), 1],
  ["M", "complete", neg(mb), 1], ["M", "complete", neg(ma), 1], ["M", "complete", neg(n), 1],
];

/** Questions 12–17 of coverage §6 for M (source 4d) or A (source 41) at a revision. */
const qW = (c: "M" | "A", t: string, rev: string, at: bigint | null = null, cutoffs: readonly (readonly [number, number, boolean])[] = []) =>
  qHex(c === "M" ? "4d" : "41", rev, "01", at, "incoming", RT, neg(t), cutoffs);
const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};
const qSix = (i: number) => qW(SIX[i]!.c, SIX[i]!.t, SIX[i]!.c === "M" ? "02" : "01");
const answerSix = (i: number) => (i === 13 ? ONLY_N : NEG_EMPTY);
// Demand order: each key b, a, n, then each column in slot order.
const ORDER_MA = [13, 16, 12, 15, 14, 17];
const ORDER_AM = [16, 13, 15, 12, 17, 14];

/** Handoff §4: K's receipt [q, 1, digest] and J's observation [q, K, 01, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

const TABLE: [string, string, number, string][] = [
  ["M, A Questions", ORDER_MA.map(qSix).join(""), 678, "c95f12b6d5e0e41315d944410f95bfcaeb8e2bbf4f42c044bc1fdfadd96e6a03"],
  ["M, A Pins", ORDER_MA.map((i) => stipulated(qSix(i), answerSix(i)).pin).join(""), 192,
    "29d52f5e90daa9ad08e589e3824c9ddfd9bb776c309dcfcbb9a046eaa22174f1"],
  ["M, A Evidence addresses", ORDER_MA.map((i) => { const s = stipulated(qSix(i), answerSix(i)); return s.pin + sha(s.z); }).join(""), 384,
    "50c0ceb8e73af518906d3bce707d3565005c1c0c63eba39cc40d6dc6b670e76f"],
  ["A, M Questions", ORDER_AM.map(qSix).join(""), 678, "20627e2f49d5097a70b1024f4bea168321499a764a822eaeea6449aed09c18a1"],
  ["A, M Pins", ORDER_AM.map((i) => stipulated(qSix(i), answerSix(i)).pin).join(""), 192,
    "f34d41361899abb019f6cf4813e2977bebc5ef0fce717eb668fc1d06e5d5e944"],
  ["A, M Evidence addresses", ORDER_AM.map((i) => { const s = stipulated(qSix(i), answerSix(i)); return s.pin + sha(s.z); }).join(""), 384,
    "4956e8b056170c267ef0130c07ec0c13f058abc9f65bf400647d78ad322e3eae"],
  ["Restore A in b, a, n order", [mb, ma, n].map((t) => qW("A", t, "02")).join(""), 339,
    "bcec8560dbcfc62e072dabdcf6b42960ed77d319f0dddcd581c5de321698f416"],
  // One clock, two views of the same act: the incoming key at b, validity at Time(0).
  ["M q", qW("M", mb, "02", 0n), 113, "17af16cfdf2b6b16464b66880f326008c66922577a4fae1f1c6f466cc692854c"],
  ["M Observation", hex(stipulated(qW("M", mb, "02", 0n), ONLY_N).o), 302, "596664b47508be77ed3e5b098d916b97af5a115d53223464165299fdc8200818"],
  ["Timed, false q", qW("M", mb, "02", 0n, [[1, 0, false]]), 117, "9c5f273ecb29fee4bbfb05fef153ee059e6699bc2205a70897791929cb8db37c"],
  ["Timed, false Observation", hex(stipulated(qW("M", mb, "02", 0n, [[1, 0, false]]), NEG_EMPTY).o), 306,
    "614b0b7a7c09aa958c8700fc00d9d49f5ace25156900ed54b2bbd826aa904990"],
  ["Timed, true q", qW("M", mb, "02", 0n, [[1, 0, true]]), 117, "bcc4cfdc10f1153d9014c7bbe7d94ed33770d3c545153785e48b01b22fd2c46c"],
  ["Timed, true Observation", hex(stipulated(qW("M", mb, "02", 0n, [[1, 0, true]]), ONLY_N).o), 306,
    "7072e42a5733277b8a77f73f3fbd672190227c4d7eaf277129f383ece009bbc4"],
  // Earlier published values reused as expected results.
  ["§9 Withdraw", relation(RT, W_ALL), 527, "5a734771b34589d369461abcbb85c2c01738fd84a97857ab2fd79109d4fc4aae"],
  ["§9 17 unavailable", relation(RT, W_17), 530, "09015060853e7ab8358df625e2b6f63044223253ac2b251f5f25427761b69b7e"],
  ["§10 Withdraw", ONLY_N, 243, "984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07"],
  ["§10 Restore", N_AND_D, 372, "2db2063f2b822a2f0c56b920e43085f218e9a300c8efcd2b26257ce971024e18"],
  ["§10 Start", NEG_EMPTY, 114, "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768"],
];
const published = (name: string) => TABLE.find((x) => x[0] === name)![1];

describe("coverage §11 lengths and hashes, by hand", () => {
  test("every item of the tables, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the file holds exactly the stipulated bodies and author proofs at Withdraw", () => {
    for (const i of ORDER_MA) {
      const s = stipulated(qSix(i), answerSix(i));
      const o = FILE.observations.get(clean(qSix(i)))!;
      assert.equal(hex(o), hex(s.o), `observation ${i}`);
      assert.equal(hex(FILE.receipts.get(sha(s.z))!), hex(s.z), `receipt ${i}`);
      assert.equal(hex(FILE.proofs.get(s.pin)!), hex(author(s.o)));
      assert.equal(hex(FILE.proofs.get(sha(s.z))!), hex(author(s.z)));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Keyed routes

const FILE = withdrawalEvidence();

type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] } | null;
interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
const store = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

/** Plain-function checks: no receiver and exactly one argument of the stated kind. */
function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

interface Coords {
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly (readonly [number, bigint, boolean])[];
}
const coords = (source: string, revision: string, boundary = "01", cutoffs: readonly (readonly [number, bigint, boolean])[] = []): Coords =>
  ({ source: unhex(source), revision: unhex(revision), boundary: unhex(boundary), cutoffs });

/** A column whose three functions accept only the inputs listed in its store. */
function column(name: string, c: Coords, s: Store, log: Call[]): Column {
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const q = args[0];
      assert.ok(isRequest(q), "a checked Request");
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32 && ref.byteOffset === 0 && ref.buffer.byteLength === 32);
      const k = hex(ref);
      ref.fill(0); // a fresh copy: changing it changes nothing
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const q = args[0];
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as StrictAnswer;
    },
  };
}

const pinOf = (issuer: string, observer: string, obs: string | null): RosterEntry =>
  ({ issuer: unhex(issuer), pin: obs === null ? null : { observer: unhex(observer), observation: unhex(obs) } });

/** List q's evidence in a store: the pin, both bodies with their proofs and the strict answer. */
function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: Uint8Array[] = [],
  proofs: { o?: Uint8Array[]; z?: Uint8Array[] } = {}) {
  s.pins.set(clean(q), () => [pinOf(K, J, ev.pin)]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: proofs.o ?? [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: proofs.z ?? [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates }));
}

/** Question i at Withdraw: stipulated pin, the file's bodies and proofs, the §6 answer. */
function offerFile(s: Store, i: number, o: { withholdObservationProof?: boolean; response?: string | null } = {}) {
  const q = qSix(i);
  const st = stipulated(q, answerSix(i));
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  offer(s, q, { o: fo, z: fz, pin: st.pin }, o.response === undefined ? answerSix(i) : o.response, i === 13 ? [N] : [],
    { o: o.withholdObservationProof ? [] : [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
  return st;
}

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
const KEYS_W = () => keys(SCHEMA.rt, [negK(n), negK(mb), negK(ma)]);

function probeOk(r: ReturnType<typeof acquire>): ProbeReports {
  assert.ok(r.ok && "reports" in r, `expected reports, got ${r.ok ? "a read" : r.reason}`);
  return r.reports;
}
function readOk(r: ReturnType<typeof acquire>): StrictRead {
  assert.ok(r.ok && "read" in r, `expected a read, got ${r.ok ? "reports" : r.reason}`);
  return r.read;
}
const reason = (r: ReturnType<typeof acquire>) => (r.ok ? "passed" : r.reason);
const links = (run: ProbeReports) => Array.from({ length: inspectReports(run).rows }, (_, r) => reportAt(run, r).demand);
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
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);

/** The Withdraw slot in either order over fresh stores and one log. */
function withdraw(order: "MA" | "AM", vary: (s: { M: Store; A: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  for (const i of [12, 13, 14]) offerFile(S.M, i);
  for (const i of [15, 16, 17]) offerFile(S.A, i);
  vary(S);
  const cols = { M: column("M", coords("4d", "02"), S.M, log), A: column("A", coords("41", "01"), S.A, log) };
  return { log, S, slot: order === "MA" ? [cols.M, cols.A] : [cols.A, cols.M] };
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: ask the two stores at Withdraw

describe("coverage §11 ask the two stores", () => {
  for (const order of ["MA", "AM"] as const) {
    const ORDER = order === "MA" ? ORDER_MA : ORDER_AM;
    const label = order === "MA" ? "M, A" : "A, M";
    const route = (i: number) => SIX[i]!.c;

    test(`${label} probe: six pins, twelve lookups and verifications, 6,072 octets, no answers; the §9 relation`, () => {
      const w = withdraw(order);
      const meter = new DemandsWork();
      const run = probeOk(acquire("probe", "incoming", KEYS_W(), "indexed", null, w.slot, meter));
      // Pins first, in demand order, each on its own column's route with the exact q.
      const pins = calls(w.log, "pins");
      assert.deepEqual(pins.map((c) => c.route), ORDER.map(route));
      assert.deepEqual(pins.map((c) => c.arg).join(""), clean(published(`${label} Questions`)));
      assert.equal(calls(w.log, "answer").length, 0);
      // Then the lookups: the observation Ref and its receipt Ref for each demand, on that column's route.
      const looks = calls(w.log, "lookup");
      assert.deepEqual(looks.map((c) => c.route), ORDER.flatMap((i) => [route(i), route(i)]));
      assert.equal(looks.map((c) => c.arg).join(""), clean(published(`${label} Evidence addresses`)));
      assert.equal(looks.filter((_, x) => x % 2 === 0).map((c) => c.arg).join(""), clean(published(`${label} Pins`)));
      // The passes: all pins strictly before any lookup.
      assert.ok(w.log.findIndex((c) => c.kind === "lookup") === 6);
      // By hand: 678 of q + 6 × (302 + 167 + 263 + 167) of evidence = 6,072.
      assert.equal(678 + 6 * (302 + 167 + 263 + 167), 6_072);
      assert.deepEqual([meter.acquire.pins, meter.acquire.answers, meter.lookups, meter.verifications, meter.octets],
        [6, 0, 12, 12, 6_072]);
      assert.deepEqual([meter.acquire.columns, meter.acquire.questions, meter.acquire.questionOctets], [2, 6, 678]);
      assert.equal(meter.response.responseDecodes, 0);
      assert.equal(bytesOf(reportsValue(run)), clean(published("§9 Withdraw")));
      assert.deepEqual(links(run), order === "MA" ? [1, 3, 5, 0, 2, 4] : [0, 2, 4, 1, 3, 5]);
      // Every report leads to its own q, pin and file evidence.
      for (let r = 0; r < 6; r += 1) {
        const entry = demandAt(inspectReports(run).demands, reportAt(run, r).demand);
        const i = ORDER[reportAt(run, r).demand]!;
        assert.equal(hex(encodeRequest(entry.request)), clean(qSix(i)));
        const cov = inspectCoverage(entry.coverage);
        const st = stipulated(qSix(i), answerSix(i));
        assert.equal(hex(cov.issuers[0]!.observation.ref), st.pin);
        assert.equal(hex(cov.issuers[0]!.receipt!.bytes), hex(st.z));
        assert.equal(hex(cov.digest!), sha(answerSix(i)));
      }
    });

    test(`${label} strict: six answer calls, M asks 13,12,14 and A 16,15,17; 7,002 octets; the §10 read`, () => {
      const w = withdraw(order);
      const meter = new DemandsWork();
      const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot, meter));
      // Three passes in order: six pins, six answers, then twelve lookups.
      assert.deepEqual(w.log.map((c) => c.kind), [...Array(6).fill("pins"), ...Array(6).fill("answer"), ...Array(12).fill("lookup")]);
      const answers = calls(w.log, "answer");
      assert.deepEqual(answers.map((c) => c.arg).join(""), clean(published(`${label} Questions`)));
      assert.deepEqual(answers.filter((c) => c.route === "M").map((c) => c.arg), [13, 12, 14].map((i) => clean(qSix(i))));
      assert.deepEqual(answers.filter((c) => c.route === "A").map((c) => c.arg), [16, 15, 17].map((i) => clean(qSix(i))));
      assert.equal(calls(w.log, "lookup").map((c) => c.arg).join(""), clean(published(`${label} Evidence addresses`)));
      // By hand: 6,072 + five empty responses (570) + 243 + N (117) = 7,002.
      assert.equal(6_072 + 5 * 114 + 243 + N.length, 7_002);
      assert.deepEqual([meter.acquire.pins, meter.acquire.answers, meter.lookups, meter.verifications, meter.octets,
        meter.response.responseDecodes], [6, 6, 12, 12, 7_002, 6]);
      const nAt = order === "MA" ? 0 : 1;
      assert.deepEqual(summary(run), {
        bytes: clean(published("§10 Withdraw")), ranges: [[0, 1], [1, 1], [1, 1]], groups: [[[nAt, 0]]],
        misses: [0, 1, 2, 3, 4, 5].filter((d) => d !== nAt),
      });
      // The row at 13 needs n as its witness, through the retained q, pins, coverage and row evidence.
      const entry = demandAt(inspectStrict(run).demands, nAt);
      assert.ok(entry.mode === "strict");
      assert.equal(hex(encodeRequest(entry.request)), clean(qSix(13)));
      assert.equal(hex(inspectCoverage(entry.coverage).issuers[0]!.observation.ref), stipulated(qSix(13), ONLY_N).pin);
      const ev = rowEvidence(entry.response, 0);
      assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [n, hex(N), 0]);
      for (const d of strictMisses(run)) {
        const e = demandAt(inspectStrict(run).demands, d);
        assert.ok(e.mode === "strict");
        assert.equal(inspectResponse(e.response).rows, 0);
        assert.equal(hex(inspectCoverage(e.coverage).digest!), sha(NEG_EMPTY));
      }
    });
  }

  test("withhold the response at 17: the probe still succeeds, strict gives incomplete", () => {
    const vary = (s: { A: Store }) => { offerFile(s.A, 17, { response: null }); };
    assert.equal(bytesOf(reportsValue(probeOk(acquire("probe", "incoming", KEYS_W(), "indexed", null, withdraw("MA", vary).slot)))),
      clean(published("§9 Withdraw")));
    const w = withdraw("MA", vary);
    assert.equal(reason(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot)), "incomplete");
    // The empty answer at 14 is byte-identical and never reused for 17.
    assert.equal(calls(w.log, "answer").filter((c) => c.arg === clean(qSix(14))).length, 1);
  });

  for (const mode of ["probe", "strict"] as const) {
    test(`lose the proof on the observation at 13 (${mode}): incomplete; reach the other five and never 13's member`, () => {
      const w = withdraw("MA", (s) => { offerFile(s.M, 13, { withholdObservationProof: true }); });
      const meter = new DemandsWork();
      assert.equal(reason(acquire(mode, "incoming", KEYS_W(), "indexed", null, w.slot, meter)), "incomplete");
      assert.equal(meter.acquire.answers, mode === "strict" ? 6 : 0);
      assert.equal(meter.lookups, 11);
      const st = stipulated(qSix(13), ONLY_N);
      const looked = calls(w.log, "lookup").map((c) => c.arg);
      assert.ok(looked.includes(st.pin) && !looked.includes(sha(st.z)));
      for (const i of [16, 12, 15, 14, 17]) {
        const s = stipulated(qSix(i), answerSix(i));
        assert.ok(looked.includes(s.pin) && looked.includes(sha(s.z)), `${i}`);
      }
    });
  }

  /** Restore: A at revision 02; fresh evidence holds m at n. */
  function restore(oldPins: boolean) {
    const log: Call[] = [];
    const S = { M: store(), A: store() };
    for (const i of [12, 13, 14]) offerFile(S.M, i);
    for (const t of [mb, ma, n]) {
      const q = qW("A", t, "02");
      const resp = t === n ? ONLY_D : NEG_EMPTY;
      const st = stipulated(q, resp);
      offer(S.A, q, st, resp, t === n ? [M] : []);
      if (oldPins) {
        // The Withdraw pin for the same key at revision 01, with the old file bodies behind it.
        const old = [15, 16, 17].find((i) => SIX[i]!.t === t)!;
        const was = stipulated(qSix(old), answerSix(old));
        S.A.pins.set(clean(q), () => [pinOf(K, J, was.pin)]);
        S.A.held.set(was.pin, () => ({ bodies: [was.o], proofs: [author(was.o)] }));
      }
    }
    return { log, slot: [column("M", coords("4d", "02"), S.M, log), column("A", coords("41", "02"), S.A, log)] };
  }

  test("Restore: A's three q in b, a, n order; M's stay fixed; the §10 Restore read and an all-complete probe", () => {
    const r = restore(false);
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, r.slot));
    const toA = calls(r.log, "pins").filter((c) => c.route === "A").map((c) => c.arg).join("");
    assert.equal(toA, clean(published("Restore A in b, a, n order")));
    assert.deepEqual(calls(r.log, "pins").filter((c) => c.route === "M").map((c) => c.arg), [13, 12, 14].map((i) => clean(qSix(i))));
    assert.deepEqual(summary(run), {
      bytes: clean(published("§10 Restore")), ranges: [[0, 1], [1, 1], [1, 2]], groups: [[[0, 0]], [[5, 0]]], misses: [1, 2, 3, 4],
    });
    const p = probeOk(acquire("probe", "incoming", KEYS_W(), "indexed", null, restore(false).slot));
    assert.equal(bytesOf(reportsValue(p)), clean(published("§9 Withdraw")));
  });

  test("Restore with the old pins for A: both operations fail", () => {
    assert.equal(reason(acquire("probe", "incoming", KEYS_W(), "indexed", null, restore(true).slot)), "incomplete");
    assert.equal(reason(acquire("strict", "incoming", KEYS_W(), "indexed", null, restore(true).slot)), "incomplete");
  });

  test("no question goes to another name, and the probe never asks for a body or about m", () => {
    const w = withdraw("MA");
    acquire("probe", "incoming", KEYS_W(), "indexed", null, w.slot);
    const asked = new Set(w.log.map((c) => c.arg));
    assert.ok(!asked.has(ma) && !asked.has(mb) && !asked.has(m) && !asked.has(n));
    assert.deepEqual([...new Set(w.log.map((c) => c.route))].sort(), ["A", "M"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: one clock, two views; routes; rosters by key; hidden omissions; a dropped pin

describe("coverage §11 one clock, two views of the same act", () => {
  const KB = () => keys(SCHEMA.rt, [negK(mb)]);
  function views(flag: boolean, o: { keepOldResponse?: boolean; historyPin?: boolean } = {}) {
    const log: Call[] = [];
    const S = { M: store(), T: store() };
    const qm = qW("M", mb, "02", 0n);
    offer(S.M, qm, stipulated(qm, ONLY_N), ONLY_N, [N]);
    if (o.historyPin) {
      const old = stipulated(qSix(13), ONLY_N);
      S.M.pins.set(clean(qm), () => [pinOf(K, J, old.pin)]);
      S.M.held.set(old.pin, () => ({ bodies: [old.o], proofs: [author(old.o)] }));
    }
    const qt = qW("M", mb, "02", 0n, [[1, 0, flag]]);
    const resp = flag ? ONLY_N : NEG_EMPTY;
    offer(S.T, qt, stipulated(qt, resp), flag && !o.keepOldResponse ? resp : NEG_EMPTY, flag && !o.keepOldResponse ? [N] : []);
    const slot = [
      column("M", coords("4d", "02"), S.M, log),
      column("Timed", coords("4d", "02", "01", [[1, 0n, flag]]), S.T, log),
    ];
    return { log, slot };
  }

  test("Timed false: 2,510 charged octets; the union N with (0,0) and miss 1; each q on its own route", () => {
    // By hand: q 113 + 117; observations 302 + 306 and receipts 263 + 267 with four proofs of 167;
    // responses 243 + 114 and the candidate N of 117: 230 + 1,138 + 668 + 357 + 117 = 2,510.
    assert.equal(230 + (302 + 306 + 263 + 267) + 4 * 167 + 357 + 117, 2_510);
    const v = views(false);
    const meter = new DemandsWork();
    const run = readOk(acquire("strict", "incoming", KB(), "indexed", 0n, v.slot, meter));
    assert.equal(meter.octets, 2_510);
    assert.deepEqual(calls(v.log, "pins").map((c) => [c.route, c.arg]),
      [["M", clean(published("M q"))], ["Timed", clean(published("Timed, false q"))]]);
    assert.deepEqual(summary(run), { bytes: clean(published("§10 Withdraw")), ranges: [[0, 1]], groups: [[[0, 0]]], misses: [1] });
    const timed = demandAt(inspectStrict(run).demands, 1);
    assert.equal(hex(inspectCoverage(timed.coverage).issuers[0]!.observation.bytes), clean(published("Timed, false Observation")));
  });

  test("Timed true with fresh evidence: the same union, now (0,0) and (1,0), no miss", () => {
    const v = views(true);
    const run = readOk(acquire("strict", "incoming", KB(), "indexed", 0n, v.slot));
    assert.deepEqual(summary(run), { bytes: clean(published("§10 Withdraw")), ranges: [[0, 1]], groups: [[[0, 0], [1, 0]]], misses: [] });
    assert.equal(calls(v.log, "pins")[1]!.arg, clean(published("Timed, true q")));
  });

  test("keeping the old empty response after changing the flag fails; so does the history pin for M", () => {
    assert.equal(reason(acquire("strict", "incoming", KB(), "indexed", 0n, views(true, { keepOldResponse: true }).slot)), "incomplete");
    assert.equal(reason(acquire("strict", "incoming", KB(), "indexed", 0n, views(false, { historyPin: true }).slot)), "incomplete");
    assert.equal(reason(acquire("probe", "incoming", KB(), "indexed", 0n, views(false, { historyPin: true }).slot)), "incomplete");
  });
});

// D (receipts §1, §2, §7): body at a, source 53, revision 01, boundary 50, history.
const QD = lab("body", REF_KEY_T, refKey(a));
const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const E_RESP = response(REF_KEY_T, HEADER_T, []);
const C = wrap(K, COVERAGE, receipt(QD, "02", sha(H)));
const O = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C)]));
const UX = wrap(K, COVERAGE, receipt(QD, "02", null));
const YX = wrap(J, OBSERVATION, observation(QD, K, "30", [sha(UX)]));
const KD = () => keys(SCHEMA.ref, [refK(a)]);
const D_COORDS = coords("53", "01", "50");

describe("coverage §11 one question on two routes", () => {
  test("the published bodies of receipts §2 and §7", () => {
    assert.equal(sha(C), "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2");
    assert.equal(sha(O), "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d");
    assert.deepEqual([UX.length, sha(UX)], [206, "33f26a74d6408cd188aac066ed86166c7e17275289129d86cd1b7ee4a1913d19"]);
    assert.deepEqual([YX.length, sha(YX)], [278, "1afce2cd7b6032f935622b6d8570f5835b5eb67021e82f0961dc2c4dbb778f3f"]);
  });

  function routes(o: { mirror: "Yx" | "O"; mirrorCandidates?: Uint8Array[]; mirrorWithoutO?: boolean }) {
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    if (o.mirror === "Yx") offer(S.Mirror, QD, { o: YX, z: UX, pin: sha(YX) }, null);
    else offer(S.Mirror, QD, { o: O, z: C, pin: sha(O) }, H, o.mirrorCandidates ?? [A]);
    if (o.mirrorWithoutO) S.Mirror.held.set(sha(O), () => null);
    return { log, slot: [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)] };
  }

  test("Mirror unavailable under Yx, L complete under O: both decisions in a probe; strict incomplete", () => {
    const r = routes({ mirror: "Yx" });
    const run = probeOk(acquire("probe", "body", KD(), "indexed", null, r.slot));
    const expected = relation(REF_KEY_T, [["L", "complete", refKey(a), 2], ["Mirror", "unavailable", refKey(a), 2]]);
    assert.deepEqual([unhex(expected).length, sha(expected)], [209, "1361d02bda45b322190e6545f6e36ae7184056052814b7e8d47d1ca1378ad9ed"]);
    assert.equal(bytesOf(reportsValue(run)), clean(expected));
    // The q delivered to each route is byte-identical; each route sees only its own evidence.
    const pins = calls(r.log, "pins");
    assert.deepEqual(pins.map((c) => [c.route, c.arg]), [["Mirror", clean(QD)], ["L", clean(QD)]]);
    assert.deepEqual(calls(r.log, "lookup").map((c) => [c.route, c.arg]),
      [["Mirror", sha(YX)], ["Mirror", sha(UX)], ["L", sha(O)], ["L", sha(C)]]);
    assert.equal(reason(acquire("strict", "body", KD(), "indexed", null, routes({ mirror: "Yx" }).slot)), "incomplete");
  });

  test("both names under O and C with H and A: one row with both contributions", () => {
    const meter = new DemandsWork();
    const run = readOk(acquire("strict", "body", KD(), "indexed", null, routes({ mirror: "O" }).slot, meter));
    assert.deepEqual(summary(run), { bytes: clean(H), ranges: [[0, 1]], groups: [[[0, 0], [1, 0]]], misses: [] });
    // Each position has its own cache: four lookups.
    assert.equal(meter.lookups, 4);
  });

  test("drop A from Mirror's reply alone: incomplete even though L has A", () => {
    assert.equal(reason(acquire("strict", "body", KD(), "indexed", null, routes({ mirror: "O", mirrorCandidates: [] }).slot)), "incomplete");
  });

  test("omit O on Mirror's evidence route: both operations incomplete although L can supply that Ref", () => {
    for (const mode of ["probe", "strict"] as const) {
      assert.equal(reason(acquire(mode, "body", KD(), "indexed", null, routes({ mirror: "O", mirrorWithoutO: true }).slot)), "incomplete");
    }
  });
});

describe("rosters by key, hidden omissions and a dropped pin", () => {
  test("the same column gives different rosters by key: at 13 also J silent; both issuers there, only K at 12 and 14", () => {
    const q13 = qSix(13);
    const S = wrap(K, OBSERVATION, observation(q13, J, "05", []));
    const w = withdraw("MA", (s) => {
      const st = stipulated(q13, ONLY_N);
      s.M.pins.set(clean(q13), () => [pinOf(K, J, st.pin), pinOf(J, K, sha(S))]);
      s.M.held.set(sha(S), () => ({ bodies: [S], proofs: [author(S)] }));
    });
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot));
    const issuers = (d: number) => inspectCoverage(demandAt(inspectStrict(run).demands, d).coverage).issuers.map((x) => hex(x.issuer));
    assert.deepEqual(issuers(0), [J, K].sort());
    assert.deepEqual(issuers(2), [K]);
    assert.deepEqual(issuers(4), [K]);
    assert.equal(summary(run).bytes, clean(published("§10 Withdraw")));
  });

  // T from coverage §8 (as in 3.23): six pointers, read under Left and Right.
  const R_T = tg.ref(a);
  const N_T = tg.entity(a);
  const T_POINTERS: [string, string, string | null][] =
    [["x", R_T, null], ["x", R_T, "c"], ["y", R_T, null], ["x", R_T, null], ["x", N_T, null], ["y", R_T, "d"]];
  const T_BODY = unhex(bodyHex({ pointers: T_POINTERS }));
  const t = sha(T_BODY);
  const K_N = incomingKey({ target: N_T });
  const K_R = incomingKey({ target: R_T });
  const tRow = (key: string, i: number) => row(key, pointer(T_POINTERS[i]![2], i, t, T_POINTERS[i]![0], T_POINTERS[i]![1]));
  const AT_N = response(INCOMING_T.t, POINTER_T, [tRow(K_N, 4)]);
  const AT_R = response(INCOMING_T.t, POINTER_T, [0, 2, 3, 1, 5].map((i) => tRow(K_R, i)));
  const AT_R_NO3 = response(INCOMING_T.t, POINTER_T, [0, 2, 1, 5].map((i) => tRow(K_R, i)));
  const T_EMPTY = response(INCOMING_T.t, POINTER_T, []);
  const T_UNION = response(INCOMING_T.t, POINTER_T, [tRow(K_N, 4), ...[0, 2, 3, 1, 5].map((i) => tRow(K_R, i))]);
  const KT = () => keys(SCHEMA.t, [[["target", { kind: "ref", address: unhex(a) }]], [["target", { kind: "entity", name: unhex(a) }]]]);

  function sides(left: { n: string; r: string }) {
    const log: Call[] = [];
    const S = { Left: store(), Right: store() };
    const q = (name: string, key: string) => qHex(utf8hex(name), "01", "01", null, "incoming", INCOMING_T.t, key);
    const put = (s: Store, name: string, key: string, resp: string) => {
      const qq = q(name, key);
      offer(s, qq, stipulated(qq, resp), resp, [T_BODY]);
    };
    put(S.Left, "Left", K_N, left.n);
    put(S.Left, "Left", K_R, left.r);
    put(S.Right, "Right", K_N, AT_N);
    put(S.Right, "Right", K_R, AT_R);
    return [column("Left", coords(utf8hex("Left"), "01"), S.Left, log), column("Right", coords(utf8hex("Right"), "01"), S.Right, log)];
  }

  test("T is the body of coverage §8 and the union its published set", () => {
    assert.equal(T_BODY.length, 313);
    assert.deepEqual([unhex(T_UNION).length, sha(T_UNION)], [801, "9fbe25fd961fd066ed6c686c54f4d104054b5b17eb7a2bc846e00de2bdcbaa07"]);
  });

  test("hidden omissions of §10 refuse before merging; Left empty at both keys passes with six rows from Right", () => {
    assert.equal(reason(acquire("strict", "incoming", KT(), "indexed", null, sides({ n: AT_N, r: AT_R_NO3 }))), "incomplete");
    assert.equal(reason(acquire("strict", "incoming", KT(), "indexed", null, sides({ n: AT_N, r: T_EMPTY }))), "incomplete");
    const meter = new DemandsWork();
    const run = readOk(acquire("strict", "incoming", KT(), "indexed", null, sides({ n: T_EMPTY, r: T_EMPTY }), meter));
    assert.equal(summary(run).bytes, clean(T_UNION));
    assert.deepEqual(strictMisses(run), [0, 2]);
    // The refusals happened before any union row was merged.
    const refusing = new DemandsWork();
    acquire("strict", "incoming", KT(), "indexed", null, sides({ n: AT_N, r: AT_R_NO3 }), refusing);
    assert.deepEqual([refusing.strict.refusals, refusing.strict.received, refusing.acquire.refusals], [1, 0, 1]);
  });

  test("drop the first pin while supplying its candidate and an absent response: N decoded, later demands reached", () => {
    const w = withdraw("MA", (s) => {
      s.M.pins.set(clean(qSix(13)), () => [pinOf(K, J, null)]);
      s.M.answers.set(clean(qSix(13)), () => ({ response: null, candidates: [N] }));
    });
    const meter = new DemandsWork();
    assert.equal(reason(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot, meter)), "incomplete");
    assert.equal(meter.acquire.answers, 6);
    assert.equal(meter.response.decodes, 1);
    assert.equal(meter.lookups, 10);
    assert.deepEqual(calls(w.log, "lookup").map((c) => c.route), ["A", "A", "M", "M", "A", "A", "M", "M", "A", "A"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: every index and key shape; clock; empty K; batch; the wide fraction

/** A probe with an empty roster at every position: it records each q and refuses incomplete. */
function questionsOf(index: IndexName, k: Value, slot: { name: string; c: Coords }[], at: bigint | null = null, access: "indexed" | "batch" = "indexed") {
  const log: Call[] = [];
  const cols: Column[] = slot.map(({ name, c }) => ({
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      log.push({ route: name, kind: "pins", arg: hex(encodeRequest(args[0] as Request)) });
      return [];
    },
    lookup: () => { throw new Error("no lookup without a pin"); },
  }));
  const result = acquire("probe", index, k, access, at, cols);
  return { result, qs: log.map((c) => c.arg), routes: log.map((c) => c.route) };
}

describe("every index, incoming shape and coordinate", () => {
  const R = refT(a);
  const cases: [IndexName, ValueType, ValueInput, string, string][] = [
    ["body", SCHEMA.ref, [["ref", R]], REF_KEY_T, refKey(a)],
    ["pointers", SCHEMA.ref, [["ref", R]], REF_KEY_T, refKey(a)],
    ["proof", SCHEMA.ref, [["ref", R]], REF_KEY_T, refKey(a)],
    ["author", SCHEMA.author, [["author", { kind: "key", key: unhex(K) }]], AUTHOR_KEY_T, authorKey(K)],
    ["location", SCHEMA.location, [["locator", { kind: "text", value: "L" }], ["scheme", { kind: "text", value: "at" }]],
      LOCATION_KEY_T, locationKey("L", "at")],
    ["incoming", SCHEMA.t, [["target", R]], INCOMING_T.t, incomingKey({ target: tg.ref(a) })],
    ["incoming", SCHEMA.rt, [["role", { kind: "text", value: "x" }], ["target", R]], INCOMING_T.rt, incomingKey({ role: "x", target: tg.ref(a) })],
    ["incoming", SCHEMA.ct, [["context", { kind: "none" }], ["target", R]], INCOMING_T.ct,
      incomingKey({ context: null, target: tg.ref(a) })],
    ["incoming", SCHEMA.crt, [["context", { kind: "some", value: { kind: "text", value: "c" } }], ["role", { kind: "text", value: "x" }], ["target", R]],
      INCOMING_T.crt, incomingKey({ context: "c", role: "x", target: tg.ref(a) })],
  ];
  for (const [index, schema, key, keyT, keyHex] of cases) {
    test(`${index} with key type ${keyT.slice(0, 24)}…: the exact q`, () => {
      const r = questionsOf(index, keys(schema, [key]), [{ name: "L", c: D_COORDS }]);
      assert.equal(reason(r.result), "incomplete");
      assert.deepEqual(r.qs, [clean(lab(index, keyT, keyHex))]);
    });
  }

  test("receipts §1: the published q; context None and context omitted are different questions", () => {
    const r = questionsOf("body", KD(), [{ name: "L", c: D_COORDS }]);
    assert.deepEqual([r.qs[0]!.length / 2, sha(r.qs[0]!)], [89, "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b"]);
    const none = questionsOf("incoming", keys(SCHEMA.ct, [[["context", { kind: "none" }], ["target", R]]]), [{ name: "L", c: D_COORDS }]);
    const omitted = questionsOf("incoming", keys(SCHEMA.t, [[["target", R]]]), [{ name: "L", c: D_COORDS }]);
    assert.notEqual(none.qs[0], omitted.qs[0]);
  });

  test("a changed boundary alone and different revisions give distinct q at equal keys, kept per column", () => {
    const r = questionsOf("body", KD(), [
      { name: "x", c: D_COORDS }, { name: "y", c: coords("53", "01", "51") }, { name: "z", c: coords("53", "0102", "50") },
    ]);
    assert.deepEqual(r.qs, [lab("body", REF_KEY_T, refKey(a)), qHex("53", "01", "51", null, "body", REF_KEY_T, refKey(a)),
      qHex("53", "0102", "50", null, "body", REF_KEY_T, refKey(a))].map(clean));
    assert.deepEqual(r.routes, ["x", "y", "z"]);
  });

  test("the clock and the eight cutoffs of receipts §4", () => {
    const D = 1n << 64n;
    const eight: [number, bigint, boolean][] =
      [[0, 1n, false], [1, -D - 1n, false], [1, -1n, false], [1, -1n, true], [1, 0n, false], [2, 0n, true], [3, 0n, true], [4, 0n, false]];
    const at0 = questionsOf("body", KD(), [{ name: "L", c: D_COORDS }], 0n);
    assert.deepEqual([at0.qs[0]!.length / 2, sha(at0.qs[0]!)], [89, "5a2e2728deea91341befc26cc94f94121695c221e4548c0f5447c73fd6077e87"]);
    const two = questionsOf("body", KD(), [{ name: "L", c: coords("53", "01", "50", [[1, 0n, false], [3, -1n, true]]) }]);
    assert.deepEqual([two.qs[0]!.length / 2, sha(two.qs[0]!)], [97, "b36f890d225d906e9126b8b4d3acea9bd2499bf24e97a9e1b8810881840c03c3"]);
    const all = questionsOf("body", KD(), [{ name: "L", c: coords("53", "01", "50", eight) }], D);
    assert.deepEqual([all.qs[0]!.length / 2, sha(all.qs[0]!)], [141, "0281f5f96d23f19d650862fdc31dc70bf400773fd3d098ef214aa7a9a2229ec6"]);
    // A swapped pair, swapped flags or a duplicate: an invalid column throws TypeError before any call.
    for (const bad of [[eight[2]!, eight[1]!], [eight[3]!, eight[2]!], [eight[0]!, eight[0]!]] as [number, bigint, boolean][][]) {
      const r = (() => { try { return questionsOf("body", KD(), [{ name: "L", c: coords("53", "01", "50", bad) }]); } catch (e) { return e; } })();
      assert.ok(r instanceof TypeError);
    }
  });

  test("Number keys in typed order, not byte order: q follow K", () => {
    // Number(-1) sorts before Number(2), while the CBOR of 2 (02) sorts before that of -1 (20).
    const num = (x: bigint): ValueInput => [["target", { kind: "number", numerator: x, denominator: 1n }]];
    const k = keys(SCHEMA.t, [num(2n), num(-1n)]);
    const r = questionsOf("incoming", k, [{ name: "L", c: D_COORDS }]);
    assert.deepEqual(r.qs, [-1, 2].map((x) => clean(lab("incoming", INCOMING_T.t, ar(tg.num(x, 1))))));
    assert.ok(clean(ar(tg.num(2, 1))) < clean(ar(tg.num(-1, 1))));
  });

  test("empty K: the exact typed empty result with no requests, in both modes", () => {
    const none = keys(SCHEMA.rt, []);
    const meter = new DemandsWork();
    const p = probeOk(acquire("probe", "incoming", none, "indexed", null, withdraw("MA").slot, meter));
    assert.equal(bytesOf(reportsValue(p)), clean(relation(RT, [])));
    const w = withdraw("MA");
    const s = readOk(acquire("strict", "incoming", none, "indexed", null, w.slot, meter));
    assert.equal(bytesOf(strictValue(s)), clean(NEG_EMPTY));
    assert.equal(w.log.length, 0);
    assert.deepEqual([meter.acquire.columns, meter.acquire.questions, meter.acquire.pins, meter.lookups, meter.octets], [4, 0, 0, 0, 0]);
  });

  test("a body hit on a batch slot", () => {
    const log: Call[] = [];
    const s = store();
    offer(s, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const run = readOk(acquire("strict", "body", KD(), "batch", null, [column("L", D_COORDS, s, log)]));
    assert.equal(summary(run).bytes, clean(H));
  });

  test("batch all at one empty record, and the all index refused on indexed access even for a probe or empty K", () => {
    const qa = lab("all", ALL_KEY_T, ALL_KEY);
    const z = wrap(K, COVERAGE, receipt(qa, "02", sha(response(ALL_KEY_T, HEADER_T, []))));
    const o = wrap(J, OBSERVATION, observation(qa, K, "61", [sha(z)]));
    const log: Call[] = [];
    const s = store();
    offer(s, qa, { o, z, pin: sha(o) }, null);
    const one = keys(SCHEMA.all, [[]]);
    const run = probeOk(acquire("probe", "all", one, "batch", null, [column("L", D_COORDS, s, log)]));
    const expected = relation(ALL_KEY_T, [["L", "complete", ALL_KEY, 2]]);
    assert.deepEqual([unhex(expected).length, sha(expected)], [106, "b360d74a5a5cea73f8f8f8cca4d46483de7754aec81fbd618f1312344510eaa0"]);
    assert.equal(bytesOf(reportsValue(run)), clean(expected));
    assert.deepEqual(calls(log, "pins").map((c) => c.arg), [clean(qa)]);
    // One empty record needs every column: one q per column, in slot order.
    const both = questionsOf("all", one, [{ name: "z", c: D_COORDS }, { name: "a", c: coords("41", "01", "50") }], null, "batch");
    assert.deepEqual(both.qs, [clean(qa), clean(qHex("41", "01", "50", null, "all", ALL_KEY_T, ALL_KEY))]);
    assert.deepEqual(both.routes, ["z", "a"]);
    for (const mode of ["probe", "strict"] as const) {
      for (const k of [one, keys(SCHEMA.all, [])]) {
        const l: Call[] = [];
        assert.throws(() => acquire(mode, "all", k, "indexed", null, [column("L", D_COORDS, s, l)]), TypeError);
        assert.equal(l.length, 0);
      }
    }
  });

  test("the wide fraction on a K made separately: the two embedded questions spend 1,048,576 units; assembly passes", () => {
    const XW = (w: number) => 1n << BigInt(8 * (w - 1));
    const [nm, dn] = [XW(512), XW(1_024) + 1n];
    const km = new ValueWork();
    const k = keys(SCHEMA.t, [[["target", { kind: "number", numerator: nm, denominator: dn }]]], km);
    assert.equal(km.work.fractions, 524_288);
    const q = lab("incoming", INCOMING_T.t, ar(tg.num(nm, dn)));
    const z = wrap(K, COVERAGE, receipt(q, "02", null));
    const o = wrap(J, OBSERVATION, observation(q, K, "62", [sha(z)]));
    const s = store();
    offer(s, q, { o, z, pin: sha(o) }, null);
    const meter = new DemandsWork();
    const run = probeOk(acquire("probe", "incoming", k, "indexed", null, [column("L", D_COORDS, s, [])], meter));
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    assert.equal(bytesOf(reportsValue(run)), clean(relation(INCOMING_T.t, [["L", "unavailable", ar(tg.num(nm, dn)), 2]])));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: checks before callbacks, host shapes, ownership and the three passes

describe("checks before any call out, host shapes and ownership", () => {
  const quiet = (name: string, c: Coords = D_COORDS): Column => ({
    name, ...c,
    pins: () => { throw new Error("no pin call"); },
    lookup: () => { throw new Error("no lookup"); },
    answer: () => { throw new Error("no answer"); },
  });

  test("a bad last column, a hole and duplicate names throw TypeError before any callback", () => {
    const bad = { ...quiet("y"), revision: new Uint8Array(0) };
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, [quiet("x"), bad]), TypeError);
    const holey: Column[] = [quiet("x")];
    holey.length = 2;
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, holey), TypeError);
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, [quiet("x"), quiet("x")]), TypeError);
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, [quiet("\ud800")]), TypeError);
    assert.throws(() => acquire("strict", "body", KD(), "indexed", null, [{ ...quiet("x"), answer: undefined } as unknown as Column]), TypeError);
  });

  test("a later field cannot change a coordinate or cutoff already read, even with empty and non-ASCII names", () => {
    const source = unhex("53");
    const first: [number, bigint, boolean] = [0, -1n, false];
    const seen: string[] = [];
    const col = {
      ...quiet(""), source,
      get revision() { source.fill(0); return unhex("01"); },
      cutoffs: [first, [1, 0n, true]] as const,
      get pins() {
        first[1] = 17n;
        return (q: Request) => { seen.push(hex(encodeRequest(q))); return []; };
      },
    };
    const second = { ...quiet("é"), pins: (q: Request) => { seen.push(hex(encodeRequest(q))); return []; } };
    const third = { ...second, name: "e\u0301" };
    const r = acquire("probe", "body", KD(), "indexed", null, [col, second, third]);
    assert.deepEqual(r, { ok: false, reason: "incomplete" });
    const expected = lab("body", REF_KEY_T, refKey(a), null, [[0, -1, false], [1, 0, true]]);
    const plain = lab("body", REF_KEY_T, refKey(a));
    assert.deepEqual(seen, [expected, plain, plain]);
  });

  test("operation shapes: K and meter, mode, access, index, key schema and clock, each a TypeError", () => {
    const slot = [quiet("x")];
    const bad: unknown[][] = [
      ["probe", "body", {}, "indexed", null, slot],
      ["sometimes", "body", KD(), "indexed", null, slot],
      ["probe", "body", KD(), "random", null, slot],
      ["probe", "Body", KD(), "indexed", null, slot],
      ["probe", "pointers", keys(SCHEMA.author, []), "indexed", null, slot],
      ["probe", "body", KD(), "indexed", 0, slot],
      ["probe", "body", KD(), "indexed", null, {}],
    ];
    for (const args of bad) assert.throws(() => (acquire as (...x: unknown[]) => unknown)(...args), TypeError, JSON.stringify(args.slice(0, 4)));
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, slot, {} as DemandsWork), TypeError);
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, []), TypeError);
  });

  test("hostile getters propagate unchanged; one read per field; an answer getter on a probe is never read", () => {
    const boom = new Error("host");
    const thrower = { ...quiet("x") };
    Object.defineProperty(thrower, "boundary", { get() { throw boom; } });
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, [thrower]), (e) => e === boom);

    const reads: string[] = [];
    const s = store();
    offer(s, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const real = column("L", D_COORDS, s, []);
    const watched = new Proxy(real, {
      get(target, p, r) {
        if (typeof p === "string") reads.push(p);
        if (p === "answer") throw new Error("a probe read the answer");
        return Reflect.get(target, p, r);
      },
    });
    probeOk(acquire("probe", "body", KD(), "indexed", null, [watched]));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup"]);
    reads.length = 0;
    const strictWatched = new Proxy(real, { get(target, p, r) { if (typeof p === "string") reads.push(p); return Reflect.get(target, p, r); } });
    readOk(acquire("strict", "body", KD(), "indexed", null, [strictWatched]));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"]);
  });

  test("offset and shared views: the real extents are copied as read", () => {
    const big = unhex("ff53ff");
    const shared = new Uint8Array(new SharedArrayBuffer(1));
    shared[0] = 0x01;
    const r = questionsOf("body", KD(), [{ name: "L", c: { source: big.subarray(1, 2), revision: shared, boundary: unhex("50"), cutoffs: [] } }]);
    assert.deepEqual(r.qs, [clean(QD)]);
  });

  test("malformed replies throw TypeError; host errors from callbacks propagate unchanged", () => {
    const boom = new Error("pins down");
    const one = (over: Partial<Column>) => [{ ...quiet("x"), ...over } as Column];
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, one({ pins: () => { throw boom; } })), (e) => e === boom);
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, one({ pins: () => ({}) as never })), TypeError);
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, one({ pins: () => [{ issuer: unhex(K), pin: 1 }] as never })), TypeError);
    for (const reply of [null, 7, { candidates: [] }, { response: null }, { response: "x", candidates: [] }, { response: null, candidates: [1] }]) {
      assert.throws(() => acquire("strict", "body", KD(), "indexed", null, one({ pins: () => [], answer: () => reply as never })), TypeError);
    }
    assert.throws(() => acquire("probe", "body", KD(), "indexed", null, one({ pins: () => [pinOf(K, J, sha(O))], lookup: () => 3 as never })),
      TypeError);
  });

  test("later callbacks mutate the slot, earlier rosters, responses and candidate buffers: nothing changes", () => {
    const w = withdraw("MA");
    const rosters: RosterEntry[][] = [];
    const replies: StrictAnswer[] = [];
    const slot = w.slot.map((c) => ({
      ...c,
      pins: (q: Request) => {
        for (const r of rosters) { r.length = 0; }
        for (const col of w.slot) { (col.source as Uint8Array).fill(0x7a); (col.cutoffs as unknown[]).push([9, 0n, true]); }
        const pins = c.pins;
        const r = [...pins(q)].map((e) => ({ issuer: new Uint8Array(e.issuer), pin: e.pin === null ? null : { ...e.pin } }));
        rosters.push(r);
        // Corrupt every earlier roster's bytes in place.
        for (const old of rosters.slice(0, -1)) for (const e of old) e.issuer.fill(0);
        return r;
      },
      answer: (q: Request) => {
        for (const old of replies) { old.response?.fill(0); for (const x of old.candidates) (x as Uint8Array).fill(0); }
        const answer = c.answer!;
        const r = answer(q);
        const copy = { response: r.response === null ? null : new Uint8Array(r.response), candidates: r.candidates.map((x) => new Uint8Array(x)) };
        replies.push(copy);
        return copy;
      },
    }));
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, slot));
    assert.equal(summary(run).bytes, clean(published("§10 Withdraw")));
    assert.deepEqual(summary(run).groups, [[[0, 0]]]);
  });

  test("the answer object's plausible roster, pin and q are never read", () => {
    const w = withdraw("MA");
    const slot = w.slot.map((c) => ({
      ...c,
      answer: (q: Request) => {
        const answer = c.answer!;
        const r = answer(q);
        const reply = { response: r.response, candidates: r.candidates };
        for (const p of ["roster", "pin", "pins", "q", "request", "issuer"]) {
          Object.defineProperty(reply, p, { get() { throw new Error(`read ${p}`); } });
        }
        return reply;
      },
    }));
    readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, slot));
  });

  test("nest and repeat calls on one meter: local state, accumulated counts", () => {
    const meter = new DemandsWork();
    const w = withdraw("MA");
    let nested = 0;
    const slot = w.slot.map((c) => ({
      ...c,
      pins: (q: Request) => {
        if (nested++ === 0) readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, withdraw("AM").slot, meter));
        const pins = c.pins;
        return pins(q);
      },
    }));
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, slot, meter));
    assert.equal(summary(run).bytes, clean(published("§10 Withdraw")));
    assert.deepEqual([meter.acquire.calls, meter.acquire.pins, meter.acquire.answers, meter.lookups, meter.octets], [2, 12, 12, 24, 14_004]);
    readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, withdraw("MA").slot, meter));
    assert.deepEqual([meter.acquire.calls, meter.lookups, meter.octets], [3, 36, 21_006]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: ceilings, exactly and one step over

describe("ceilings at the limit and one step over", () => {
  const empty = (name: string, c: Coords = D_COORDS): Column => ({
    name, ...c, pins: () => [], lookup: () => { throw new Error("no lookup"); }, answer: () => ({ response: null, candidates: [] }),
  });
  /** A slot whose first entry throws if read: a limit must stop before any entry. */
  function untouchable(length: number): Column[] {
    const slot = new Array<Column>(length);
    Object.defineProperty(slot, 0, { get() { throw new Error("an entry was read"); } });
    return slot;
  }
  const refs = (count: number) => keys(SCHEMA.ref, Array.from({ length: count }, (_, i) => refK(sha(Uint8Array.of(i >> 8, i & 255)))));

  test("the comparison itself checks the product and charges every question before the first pin", () => {
    const meter = new DemandsWork();
    let calls = 0;
    const input = {
      mode: "probe", index: "body", keys: KD(), access: "indexed", at: null,
      slot: ["a", "b"].map(name => ({
        ...empty(name),
        pins: () => {
          calls += 1;
          assert.deepEqual([meter.demands, meter.octets], [2, 2 * 89]);
          return [];
        },
      })),
    } as const;
    assert.throws(() => compareAcquisition({ ...input, keys: refs(513) }, meter), ExecutionLimit);
    assert.equal(calls, 0);
    assert.deepEqual(compareAcquisition(input, meter), { ok: false, reason: "incomplete" });
    assert.equal(calls, 2);
  });

  test("c at 1,024 on empty K fits; 1,025 stops before any entry", () => {
    assert.equal(MAX_COLUMNS, 1_024);
    const meter = new DemandsWork();
    const slot = Array.from({ length: 1_024 }, (_, j) => empty(`c${j}`));
    probeOk(acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null, slot, meter));
    assert.equal(meter.acquire.columns, 1_024);
    assert.throws(() => acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null, untouchable(1_025)), ExecutionLimit);
  });

  test("k × c at 1,024 reaches every pin call; 1,025 stops before any entry", () => {
    assert.equal(MAX_POSITIONS, 1_024);
    const meter = new DemandsWork();
    assert.equal(reason(acquire("probe", "body", refs(1_024), "indexed", null, [empty("L")], meter)), "incomplete");
    assert.equal(meter.acquire.pins, 1_024);
    assert.throws(() => acquire("probe", "body", refs(1_025), "indexed", null, untouchable(1)), ExecutionLimit);
    assert.throws(() => acquire("probe", "body", refs(41), "indexed", null, untouchable(25)), ExecutionLimit);
  });

  test("65,536 cutoffs split across two columns fit; one more stops before any entry of the second list", () => {
    const list = (count: number, trap = false) => {
      const l: [number, bigint, boolean][] = Array.from({ length: count }, (_, i) => [1, BigInt(i), false]);
      if (trap) Object.defineProperty(l, 0, { get() { throw new Error("an entry of the second list was read"); } });
      return l;
    };
    const meter = new DemandsWork();
    probeOk(acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null,
      [empty("x", coords("53", "01", "50", list(32_768))), empty("y", coords("53", "01", "50", list(32_768)))], meter));
    assert.equal(meter.acquire.cutoffs, 65_536);
    assert.throws(() => acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null,
      [empty("x", coords("53", "01", "50", list(32_768))), empty("y", coords("53", "01", "50", list(32_769, true)))]), ExecutionLimit);
  });

  test("two body questions of 8,388,608 octets each fit and reach both pin calls; one more revision octet stops before either", () => {
    // Prefix 31 + source 2 + revision 5 + r + boundary 2 + cutoffs 1 + clock 1; index 5; key pair 45.
    const r = 8_388_516;
    assert.equal(31 + 2 + 5 + r + 2 + 1 + 1 + 5 + 45, 8_388_608);
    const two = keys(SCHEMA.ref, [refK(a), refK(mb)]);
    let pins = 0;
    const col = (rev: number): Column => ({ ...empty("L", { source: unhex("53"), revision: new Uint8Array(rev), boundary: unhex("50"), cutoffs: [] }), pins: () => { pins += 1; return []; } });
    const meter = new DemandsWork();
    assert.equal(reason(acquire("probe", "body", two, "indexed", null, [col(r)], meter)), "incomplete");
    assert.deepEqual([pins, meter.acquire.questionOctets, meter.octets], [2, 16_777_216, 16_777_216]);
    pins = 0;
    assert.throws(() => acquire("probe", "body", two, "indexed", null, [col(r + 1)]), ExecutionLimit);
    assert.equal(pins, 0);
  });

  test("empty K: two prefixes of 8,388,608 fit exactly; one more octet in either stops", () => {
    const r = 8_388_566;
    assert.equal(31 + 2 + 5 + r + 2 + 1 + 1, 8_388_608);
    const col = (name: string, rev: number) => empty(name, { source: unhex("53"), revision: new Uint8Array(rev), boundary: unhex("50"), cutoffs: [] });
    const meter = new DemandsWork();
    probeOk(acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null, [col("x", r), col("y", r)], meter));
    assert.equal(meter.acquire.prefixOctets, 16_777_216);
    assert.throws(() => acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null, [col("x", r + 1), col("y", r)]), ExecutionLimit);
    assert.throws(() => acquire("probe", "body", keys(SCHEMA.ref, []), "indexed", null, [col("x", r), col("y", r + 1)]), ExecutionLimit);
  });

  test("a candidate excess split across two strict replies stops before reading the second list", () => {
    const list = (count: number, trap: boolean) => {
      const l = Array.from({ length: count }, () => new Uint8Array(0));
      if (trap) Object.defineProperty(l, 0, { get() { throw new Error("the second list was read"); } });
      return l;
    };
    const col = (name: string, count: number, trap: boolean): Column => ({ ...empty(name), answer: () => ({ response: null, candidates: list(count, trap) }) });
    const meter = new DemandsWork();
    assert.equal(reason(acquire("strict", "body", KD(), "indexed", null, [col("x", 2_048, false), col("y", 2_048, false)], meter)), "incomplete");
    assert.equal(meter.candidates, 4_096);
    assert.throws(() => acquire("strict", "body", KD(), "indexed", null, [col("x", 2_048, false), col("y", 2_049, true)]), ExecutionLimit);
  });

  test("D with A and 4,091 empty candidates: exactly 4,096 with O and C; one more stops before C's entries", () => {
    function d(extra: number) {
      const s = store();
      const cands = [A, ...Array.from({ length: 4_091 + extra }, () => new Uint8Array(0))];
      offer(s, QD, { o: O, z: C, pin: sha(O) }, H, cands);
      let readC = false;
      s.held.set(sha(C), () => {
        const bodies = [C];
        Object.defineProperty(bodies, 0, { get() { readC = true; return C; } });
        return { bodies, proofs: [author(C)] };
      });
      return { slot: [column("D", D_COORDS, s, [])], wasRead: () => readC };
    }
    const meter = new DemandsWork();
    const ok = d(0);
    const run = readOk(acquire("strict", "body", KD(), "indexed", null, ok.slot, meter));
    assert.equal(summary(run).bytes, clean(H));
    assert.equal(meter.candidates, 4_096);
    const over = d(1);
    assert.throws(() => acquire("strict", "body", KD(), "indexed", null, over.slot), ExecutionLimit);
    assert.equal(over.wasRead(), false);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test is small and runs alone.

describe("named faults", () => {
  const mirrorL = () => {
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.Mirror, QD, { o: YX, z: UX, pin: sha(YX) }, null);
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    return { log, slot: [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)] };
  };

  test("fault: dropping a column at equal q", () => {
    const run = probeOk(acquire("probe", "body", KD(), "indexed", null, mirrorL().slot));
    assert.equal(inspectReports(run).rows, 2);
  });

  test("fault: routing in name order", () => {
    // Slot Mirror, L: L sorts first by name, yet the first question goes to Mirror's route.
    const r = mirrorL();
    probeOk(acquire("probe", "body", KD(), "indexed", null, r.slot));
    assert.deepEqual(calls(r.log, "pins").map((c) => c.route), ["Mirror", "L"]);
    assert.deepEqual(calls(r.log, "lookup").map((c) => c.route), ["Mirror", "Mirror", "L", "L"]);
  });

  test("fault: omitting a cutoff", () => {
    const r = questionsOf("body", KD(), [{ name: "L", c: coords("53", "01", "50", [[1, 0n, false], [3, -1n, true]]) }]);
    assert.equal(sha(r.qs[0]!), "b36f890d225d906e9126b8b4d3acea9bd2499bf24e97a9e1b8810881840c03c3");
  });

  test("fault: replacing Time(0) by history", () => {
    const r = questionsOf("body", KD(), [{ name: "L", c: D_COORDS }], 0n);
    assert.equal(sha(r.qs[0]!), "5a2e2728deea91341befc26cc94f94121695c221e4548c0f5447c73fd6077e87");
  });

  test("fault: losing explicit None", () => {
    const k = keys(SCHEMA.ct, [[["context", { kind: "none" }], ["target", refT(a)]]]);
    const r = questionsOf("incoming", k, [{ name: "L", c: D_COORDS }]);
    assert.deepEqual(r.qs, [clean(lab("incoming", INCOMING_T.ct, incomingKey({ context: null, target: tg.ref(a) })))]);
  });

  test("fault: sharing one roster across keys", () => {
    const q13 = qSix(13);
    const S = wrap(K, OBSERVATION, observation(q13, J, "05", []));
    const w = withdraw("MA", (s) => {
      s.M.pins.set(clean(q13), () => [pinOf(K, J, stipulated(q13, ONLY_N).pin), pinOf(J, K, sha(S))]);
      s.M.held.set(sha(S), () => ({ bodies: [S], proofs: [author(S)] }));
    });
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot));
    const count = (d: number) => inspectCoverage(demandAt(inspectStrict(run).demands, d).coverage).issuers.length;
    assert.deepEqual([count(0), count(2), count(4)], [2, 1, 1]);
  });

  test("fault: asking for answers on a probe", () => {
    const w = withdraw("MA");
    probeOk(acquire("probe", "incoming", KEYS_W(), "indexed", null, w.slot));
    assert.equal(calls(w.log, "answer").length, 0);
  });

  test("fault: calling answers before pins", () => {
    const w = withdraw("MA");
    readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot));
    assert.deepEqual(w.log.slice(0, 7).map((c) => c.kind), [...Array(6).fill("pins"), "answer"]);
  });

  test("fault: trusting reply pins", () => {
    // Mirror's caller pin is Yx (unavailable). Its reply offers H, a plausible roster and pin for
    // the complete O, and its route holds O and C: none of that may select a pin.
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.Mirror, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    offer(S.Mirror, QD, { o: YX, z: UX, pin: sha(YX) }, null);
    S.Mirror.answers.set(clean(QD), () => ({
      response: unhex(H), candidates: [A], roster: [pinOf(K, J, sha(O))], pins: [pinOf(K, J, sha(O))], pin: unhex(sha(O)),
    }));
    S.Mirror.held.set(sha(O), () => ({ bodies: [O], proofs: [author(O)] }));
    S.Mirror.held.set(sha(C), () => ({ bodies: [C], proofs: [author(C)] }));
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const slot = [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)];
    assert.equal(reason(acquire("strict", "body", KD(), "indexed", null, slot)), "incomplete");
    assert.ok(!calls(log, "lookup").some((c) => c.route === "Mirror" && c.arg === sha(O)));
  });

  test("fault: borrowing candidates across names", () => {
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    offer(S.Mirror, QD, { o: O, z: C, pin: sha(O) }, H, []);
    const slot = [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)];
    assert.equal(reason(acquire("strict", "body", KD(), "indexed", null, slot)), "incomplete");
  });

  test("fault: keeping a mutable earlier response", () => {
    const w = withdraw("MA");
    let first: Uint8Array | null = null;
    const slot = w.slot.map((c) => ({
      ...c,
      answer: (q: Request) => {
        const answer = c.answer!;
        const r = answer(q);
        const response = r.response === null ? null : new Uint8Array(r.response);
        if (first === null) first = response;
        else first.fill(0);
        return { response, candidates: r.candidates };
      },
    }));
    const run = readOk(acquire("strict", "incoming", KEYS_W(), "indexed", null, slot));
    assert.equal(summary(run).bytes, clean(published("§10 Withdraw")));
  });

  test("fault: skipping a strict answer at a missing pin", () => {
    const w = withdraw("MA", (s) => { s.M.pins.set(clean(qSix(13)), () => [pinOf(K, J, null)]); });
    acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot);
    assert.equal(calls(w.log, "answer").length, 6);
  });

  test("fault: stopping after a missing response", () => {
    const w = withdraw("MA", (s) => { offerFile(s.M, 13, { response: null }); });
    const meter = new DemandsWork();
    assert.equal(reason(acquire("strict", "incoming", KEYS_W(), "indexed", null, w.slot, meter)), "incomplete");
    assert.deepEqual([meter.acquire.answers, meter.lookups], [6, 12]);
  });

  test("fault: skipping the implied-row check", () => {
    // Twin has M's coordinates, so one scope: at b it answers empty under its own complete
    // evidence while M's witness n implies the row N there.
    const log: Call[] = [];
    const S = { M: store(), Twin: store() };
    for (const i of [12, 13, 14]) offerFile(S.M, i);
    for (const i of [12, 14]) offerFile(S.Twin, i);
    offer(S.Twin, qSix(13), stipulated(qSix(13), NEG_EMPTY, "09"), NEG_EMPTY);
    const slot = [column("M", coords("4d", "02"), S.M, log), column("Twin", coords("4d", "02"), S.Twin, log)];
    assert.equal(reason(acquire("strict", "incoming", KEYS_W(), "indexed", null, slot)), "incomplete");
  });

  test("fault: revalidating the wide fraction", () => {
    const XW = (w: number) => 1n << BigInt(8 * (w - 1));
    const [nm, dn] = [XW(512), XW(1_024) + 1n];
    const k = keys(SCHEMA.t, [[["target", { kind: "number", numerator: nm, denominator: dn }]]]);
    const q = lab("incoming", INCOMING_T.t, ar(tg.num(nm, dn)));
    const z = wrap(K, COVERAGE, receipt(q, "02", null));
    const o = wrap(J, OBSERVATION, observation(q, K, "62", [sha(z)]));
    const s = store();
    offer(s, q, { o, z, pin: sha(o) }, null);
    assert.equal(inspectReports(probeOk(acquire("probe", "incoming", k, "indexed", null, [column("L", D_COORDS, s, [])]))).rows, 1);
  });
});
