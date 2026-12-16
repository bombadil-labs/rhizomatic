// Slice 3.25 (docs/alg2/3-25-reuse.md): when can a reader reuse an answer? A fixed sequence of
// already authorized operations, acquired and compared up to assembly (coverage §12, spec/alg2/04
// §§3–5, 06 §3, 14 §2).
//
// Every request, body, typed response, receipt, observation, proof and report relation below is
// assembled by the hand encoder and signer of ./hand.ts, or transcribed from the withdrawal file
// by hand. Each published length and hash of coverage §12 is checked against hand bytes before the
// witness sees anything. The entry numbers, call counts, delivered octets and union results are
// derived from the §12 table and the earlier sections by hand, in the comments beside each check.
// Each callback is keyed: it accepts exactly the listed inputs, throws on anything else, records
// its route and exact argument, and checks that it is called as a plain function with one argument.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { acquire, type Column, type StrictAnswer } from "../src/acquire.ts";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import * as decisions from "../src/internal/decisions.ts";
import { runSequence } from "../src/internal/decisions.ts";
import type { SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { assembleReports, inspectReports, reportAt, reportsValue } from "../src/probe.ts";
import { encodeRequest, isRequest, type Request } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import {
  acquireSequence, isSequence, MAX_SLOT_ENTRIES, MAX_STEPS, MAX_USES, type SequenceResult, type SequenceStep,
  sequenceEntries, sequenceEntry, sequenceStep, sequenceSteps, type Sequence,
} from "../src/sequence.ts";
import { assembleStrict, contributorsAt, inspectStrict, type StrictRead, strictMisses, strictRange } from "../src/strict.ts";
import { encodeValue, inspectValue, makeValue, type Value, ValueWork, type ValueInput, type ValueType } from "../src/value.ts";
import {
  a, A, ALL_KEY, ALL_KEY_T, ar, author, B, b, clean, COVERAGE, HEADER_T, hex, INCOMING_T, incomingKey, J, K, lab, LOCATION_KEY_T, locationKey, m, M,
  ma, mb, N, n, OBSERVATION, observation, POINTER_T, pointer, qHex, rec, receipt, REF_KEY_T, refKey, response, row, sha, tg, tx,
  unhex, withdrawalEvidence, wrap, header, A_SPEC,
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

const RT = INCOMING_T.rt;
const neg = (t: string) => ar(tx("negates"), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const N_AND_D = response(RT, POINTER_T, [ROW_N, ROW_D]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);

/** Questions 12–17 of coverage §6 for M (source 4d) or A (source 41) at a revision. */
const qW = (c: "M" | "A", t: string, rev: string) => qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t));
const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};
const qSix = (i: number) => qW(SIX[i]!.c, SIX[i]!.t, SIX[i]!.c === "M" ? "02" : "01");
const answerSix = (i: number) => (i === 13 ? ONLY_N : NEG_EMPTY);

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// The §12 table, by hand. Step 0 probe M,A at b,n; step 1 strict A,M at b,a; step 2 strict M,A
// at b,n; step 3 probe A at a,n; step 4 strict A at n. Key i, then slot column j.
const USES: readonly (readonly number[])[] = [[13, 16, 14, 17], [16, 13, 15, 12], [13, 16, 14, 17], [15, 17], [17]];
// Entries numbered by first use: 13→0, 16→1, 14→2, 17→3, 15→4, 12→5.
const FIRST = [13, 16, 14, 17, 15, 12];
const ENTRY = (i: number) => FIRST.indexOf(i);
// First strict uses: step 1 asks 16,13,15,12; step 2 adds 14,17.
const FIRST_STRICT = [16, 13, 15, 12, 14, 17];
const STEP0_REL = relation(RT, [["A", "complete", neg(mb), 1], ["A", "complete", neg(n), 1], ["M", "complete", neg(mb), 1], ["M", "complete", neg(n), 1]]);
const STEP3_REL = relation(RT, [["A", "complete", neg(ma), 1], ["A", "complete", neg(n), 1]]);

const TABLE: [string, string, number, string][] = [
  ["Every use", USES.flat().map(qSix).join(""), 1_695, "e61cb6d62f7d7d917e52ee361941c62fdad2026b05b2e53b4b75e2083f54972c"],
  ["First uses", FIRST.map(qSix).join(""), 678, "af4a655593a45c0c1849b105331971779909aa17cdf472a1cbdbeb92aab554de"],
  ["First strict uses", FIRST_STRICT.map(qSix).join(""), 678, "c5d0f8fba78eff41eb9be1213b447cadf16446997fb938d430428bda36852423"],
  ["Step 0", STEP0_REL, 385, "cae7c8dc71370fbd14667272b72936c957ee6326948449985bb53d106da71c54"],
  ["Step 3", STEP3_REL, 243, "7108ed22a0a16426d2e9cb73bb6f11709103aca794e41a91f7894ef36d10aa96"],
  // Earlier published values reused as expected results.
  ["§10 Withdraw", ONLY_N, 243, "984097a433563a670343d3af7ca6464cb57f799a11dfd603603cbd82bba4bd07"],
  ["§10 Restore", N_AND_D, 372, "2db2063f2b822a2f0c56b920e43085f218e9a300c8efcd2b26257ce971024e18"],
  ["§10 Start", NEG_EMPTY, 114, "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768"],
];
const published = (name: string) => TABLE.find((x) => x[0] === name)![1];

const FILE = withdrawalEvidence();

describe("coverage §12 lengths and hashes, by hand", () => {
  test("every item of the Withdraw table, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    // Every q at Withdraw is 113 octets: 15 uses make 1,695 and six entries 678.
    for (const i of FIRST) assert.equal(unhex(qSix(i)).length, 113);
  });
  test("the file holds exactly the stipulated bodies and author proofs at Withdraw", () => {
    for (const i of FIRST) {
      const s = stipulated(qSix(i), answerSix(i));
      assert.equal(hex(FILE.observations.get(clean(qSix(i)))!), hex(s.o), `observation ${i}`);
      assert.equal(hex(FILE.receipts.get(sha(s.z))!), hex(s.z), `receipt ${i}`);
      assert.equal(hex(FILE.proofs.get(s.pin)!), hex(author(s.o)));
      assert.equal(hex(FILE.proofs.get(sha(s.z))!), hex(author(s.z)));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Keyed routes

type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] } | null;
interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
const store = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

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
      ref.fill(0);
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
}

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const TEXT: ValueType = { kind: "text" };
const TARGET: ValueType = { kind: "target" };
const OPT_TEXT: ValueType = { kind: "option", of: TEXT };
const recT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const SCHEMA = {
  ref: recT(["ref", { kind: "ref" }]),
  all: recT(),
  location: recT(["locator", TEXT], ["scheme", TEXT]),
  t: recT(["target", TARGET]),
  rt: recT(["role", TEXT], ["target", TARGET]),
  ct: recT(["context", OPT_TEXT], ["target", TARGET]),
};
const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
const negK = (h: string): ValueInput => [["role", { kind: "text", value: "negates" }], ["target", refT(h)]];
const refK = (h: string): ValueInput => [["ref", refT(h)]];
/** A checked key Set, each built separately on its own meter: equal keys are never shared handles. */
function keys(schema: ValueType, input: readonly ValueInput[], meter = new ValueWork()): Value {
  const r = makeValue(T_SET(schema), input, meter);
  assert.ok(r.ok, "fixture keys");
  return r.value;
}
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const T: Record<string, string> = { b: mb, a: ma, n };
const negKeys = (...names: string[]) => keys(SCHEMA.rt, names.map((x) => negK(T[x]!)));

const step = (mode: "probe" | "strict", slot: number[], k: Value, index: SequenceStep["index"] = "incoming", access: "indexed" | "batch" = "indexed"): SequenceStep =>
  ({ mode, access, index, keys: k, slot });

function seqOk(r: SequenceResult): Sequence {
  assert.ok(r.ok, `expected a sequence, got ${r.ok ? "" : `${r.reason} at ${r.step}`}`);
  assert.ok(isSequence(r.sequence));
  return r.sequence;
}
const verdict = (r: SequenceResult | ReturnType<typeof runSequence>) =>
  ("outcome" in r ? (r.outcome === "passed" ? "passed" : `${r.outcome} at ${r.step}`) : r.ok ? "passed" : `${r.reason} at ${r.step}`);
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);
const entriesOf = (s: Sequence) =>
  Array.from({ length: sequenceSteps(s) }, (_, t) => Array.from({ length: demandCount(sequenceStep(s, t).demands) }, (_, d) => sequenceEntry(s, t, d)));

function reportsOf(s: Sequence, t: number, meter = new DemandsWork()) {
  const f = sequenceStep(s, t);
  return assembleReports(f.index, f.keys, f.names, f.demands, meter);
}
function readOf(s: Sequence, t: number, meter = new DemandsWork()): StrictRead {
  const f = sequenceStep(s, t);
  const r = assembleStrict(f.index, f.keys, f.names, f.demands, meter);
  assert.ok(r.ok, "assembled strict read");
  return r.read;
}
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

// ---------------------------------------------------------------------------------------------
// Evidence 1: ask about the withdrawal again

/** Columns 0 = M and 1 = A at Withdraw, over fresh stores and one log. */
function withdraw(vary: (s: { M: Store; A: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  for (const i of [12, 13, 14]) offerFile(S.M, i);
  for (const i of [15, 16, 17]) offerFile(S.A, i);
  vary(S);
  return { log, columns: [column("M", coords("4d", "02"), S.M, log), column("A", coords("41", "01"), S.A, log)] };
}
/** Restore: A at revision 02 with fresh pins and evidence; the response at n now gives D from m. */
function restore() {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  for (const i of [12, 13, 14]) offerFile(S.M, i);
  for (const t of [mb, ma, n]) {
    const q = qW("A", t, "02");
    const resp = t === n ? ONLY_D : NEG_EMPTY;
    offer(S.A, q, stipulated(q, resp), resp, t === n ? [M] : []);
  }
  return { log, columns: [column("M", coords("4d", "02"), S.M, log), column("A", coords("41", "02"), S.A, log)] };
}
const M_ = 0;
const A_ = 1;
/** The five steps of §12, each key Set built afresh. */
const STEPS = (): SequenceStep[] => [
  step("probe", [M_, A_], negKeys("b", "n")),
  step("strict", [A_, M_], negKeys("b", "a")),
  step("strict", [M_, A_], negKeys("n", "b")),
  step("probe", [A_], negKeys("n", "a")),
  step("strict", [A_], negKeys("n")),
];

describe("coverage §12 ask about the withdrawal again", () => {
  test("fifteen uses, six entries; every entry number; the callbacks by route, argument and order", () => {
    const w = withdraw();
    const meter = new DemandsWork();
    const s = seqOk(acquireSequence(null, w.columns, STEPS(), meter));
    // By hand from the table: the entry at each (step, demand).
    assert.deepEqual(entriesOf(s), USES.map((u) => u.map(ENTRY)));
    assert.deepEqual(entriesOf(s), [[0, 1, 2, 3], [1, 0, 4, 5], [0, 1, 2, 3], [4, 3], [3]]);
    assert.deepEqual([sequenceSteps(s), sequenceEntries(s)], [5, 6]);
    // Every use, recovered by visiting each position once, is the published concatenation.
    const every = entriesOf(s).flatMap((e, t) => e.map((_, d) => hex(encodeRequest(demandAt(sequenceStep(s, t).demands, d).request))));
    assert.equal(every.join(""), clean(published("Every use")));
    // Pins once per entry on first use, in first-use order, each on its own column's route.
    const route = (i: number) => SIX[i]!.c;
    assert.deepEqual(calls(w.log, "pins").map((c) => [c.route, c.arg]), FIRST.map((i) => [route(i), clean(qSix(i))]));
    assert.equal(calls(w.log, "pins").map((c) => c.arg).join(""), clean(published("First uses")));
    // Answers once per entry on first strict use.
    assert.deepEqual(calls(w.log, "answer").map((c) => [c.route, c.arg]), FIRST_STRICT.map((i) => [route(i), clean(qSix(i))]));
    assert.equal(calls(w.log, "answer").map((c) => c.arg).join(""), clean(published("First strict uses")));
    // The order of the passes: step 0 four pins then eight lookups; step 1 two pins, four answers,
    // four lookups; step 2 two answers. Nothing after.
    assert.deepEqual(w.log.map((c) => c.kind), [
      ...Array(4).fill("pins"), ...Array(8).fill("lookup"),
      ...Array(2).fill("pins"), ...Array(4).fill("answer"), ...Array(4).fill("lookup"),
      ...Array(2).fill("answer"),
    ]);
    // Lookups: each entry's observation pin then its receipt, on its own route, on first use only.
    const evidence = FIRST.flatMap((i) => { const st = stipulated(qSix(i), answerSix(i)); return [[route(i), st.pin], [route(i), sha(st.z)]]; });
    assert.deepEqual(calls(w.log, "lookup").map((c) => [c.route, c.arg]), evidence);
    // Totals by hand: 15 uses, six entries, 12 lookups and verifications, six typed response decodes
    // and one strict candidate decode (N at 13); 7,002 delivered octets as in §11.
    assert.deepEqual([meter.sequence.uses, meter.sequence.useOctets, meter.sequence.entries, meter.sequence.hits], [15, 1_695, 6, 9]);
    assert.deepEqual([meter.sequence.pins, meter.sequence.answers, meter.lookups, meter.verifications], [6, 6, 12, 12]);
    assert.deepEqual([meter.response.responseDecodes, meter.response.decodes, meter.octets, meter.demands], [6, 1, 7_002, 6]);
    // Cumulative row checks: step 1 adds four strict entries, step 2 two more; steps 0, 3 and 4 add none.
    assert.deepEqual([meter.sequence.rowChecks, meter.sequence.rowCheckEntries, meter.sequence.implied.positions], [2, 10, 10]);
    assert.equal(meter.implied.positions, 0, "no local assembly check yet");
  });

  test("per step: pins 4,2,0,0,0; answers 0,4,2,0,0; delivered 4,048, 6,774, 7,002, 7,002, 7,002", () => {
    // By hand: step 0 delivers four q of 113 and four entries of evidence (302 + 167 + 263 + 167):
    // 452 + 3,596 = 4,048. Step 1 adds two q and their evidence (2,024), four responses (3 × 114 +
    // 243) and N (117): 6,774. Step 2 adds the two empty responses at 14 and 17: 7,002.
    assert.equal(4 * 113 + 4 * (302 + 167 + 263 + 167), 4_048);
    assert.equal(4_048 + 2 * (113 + 899) + 3 * 114 + 243 + N.length, 6_774);
    assert.equal(6_774 + 2 * 114, 7_002);
    const cumulative = [1, 2, 3, 4, 5].map((t) => {
      const meter = new DemandsWork();
      seqOk(acquireSequence(null, withdraw().columns, STEPS().slice(0, t), meter));
      return [meter.sequence.pins, meter.sequence.answers, meter.octets];
    });
    assert.deepEqual(cumulative, [[4, 0, 4_048], [6, 4, 6_774], [6, 6, 7_002], [6, 6, 7_002], [6, 6, 7_002]]);
  });

  test("the costs of the sequence and of each assembler, reported separately", (t) => {
    const sm = new DemandsWork();
    const s = seqOk(acquireSequence(null, withdraw().columns, STEPS(), sm));
    const json = (x: unknown) => JSON.stringify(x);
    t.diagnostic(`sequence: ${json(sm.sequence)} joint: ${json({ demands: sm.demands, rosters: sm.rosters, candidates: sm.candidates, octets: sm.octets, lookups: sm.lookups, verifications: sm.verifications, hashes: sm.hashes, addresses: sm.addresses, repeats: sm.repeats, inventories: sm.inventories, responseDecodes: sm.response.responseDecodes, decodes: sm.response.decodes })}`);
    for (const x of [0, 3]) {
      const pm = new DemandsWork();
      reportsOf(s, x, pm);
      t.diagnostic(`assembleReports step ${x}: ${json(pm.probe)}`);
      assert.deepEqual([pm.probe.positions, pm.implied.checks, pm.lookups], [x === 0 ? 4 : 2, 0, 0]);
    }
    for (const x of [1, 2, 4]) {
      const rm = new DemandsWork();
      readOf(s, x, rm);
      t.diagnostic(`assembleStrict step ${x}: ${json(rm.strict)} local implied: ${json(rm.implied)}`);
      assert.deepEqual([rm.implied.checks, rm.implied.positions, rm.lookups, rm.verifications], [1, x === 4 ? 1 : 4, 0, 0]);
    }
  });

  test("both assemblers on each step: bytes, links, all paths to n and the misses; local checks four, four and one", () => {
    const s = seqOk(acquireSequence(null, withdraw().columns, STEPS()));
    const am = new DemandsWork();
    // Step 0: the reports of A at b and n, then M at b and n; local demand positions 1,3,0,2.
    const r0 = reportsOf(s, 0, am);
    assert.equal(bytesOf(reportsValue(r0)), clean(published("Step 0")));
    assert.deepEqual(Array.from({ length: 4 }, (_, r) => reportAt(r0, r).demand), [1, 3, 0, 2]);
    // Steps 1 and 2 each yield N; its contributor moves from (1,0) to (0,0); misses 0,2,3 then 1,2,3.
    const r1 = readOf(s, 1, am);
    assert.deepEqual(summary(r1), { bytes: clean(published("§10 Withdraw")), ranges: [[0, 1], [1, 1]], groups: [[[1, 0]]], misses: [0, 2, 3] });
    const r2 = readOf(s, 2, am);
    assert.deepEqual(summary(r2), { bytes: clean(published("§10 Withdraw")), ranges: [[0, 1], [1, 1]], groups: [[[0, 0]]], misses: [1, 2, 3] });
    // Step 3: A at a and n; step 4: the empty incoming set at n.
    const r3 = reportsOf(s, 3, am);
    assert.equal(bytesOf(reportsValue(r3)), clean(published("Step 3")));
    assert.deepEqual([reportAt(r3, 0).demand, reportAt(r3, 1).demand], [0, 1]);
    const r4 = readOf(s, 4, am);
    assert.deepEqual(summary(r4), { bytes: clean(published("§10 Start")), ranges: [[0, 0]], groups: [], misses: [0] });
    // The local row checks of assembleStrict: four, four and one strict positions.
    assert.equal(am.implied.positions, 4 + 4 + 1);
    assert.equal(am.implied.checks, 3);

    // Both paths to n lead to entry 0, M's answer at b, backed by n at pointer 0: one shared response.
    const atN = [[1, 1], [2, 0]].map(([t, d]) => {
      assert.equal(sequenceEntry(s, t!, d!), 0);
      const e = demandAt(sequenceStep(s, t!).demands, d!);
      assert.ok(e.mode === "strict");
      assert.equal(hex(encodeRequest(e.request)), clean(qSix(13)));
      const ev = rowEvidence(e.response, 0);
      assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [n, hex(N), 0]);
      return e.response;
    });
    assert.equal(atN[0], atN[1]);
    // Step 3's first report leads to step 1's completed miss at demand 2 (entry 4).
    assert.equal(sequenceEntry(s, 3, reportAt(r3, 0).demand), 4);
    assert.equal(sequenceEntry(s, 1, 2), 4);
    assert.ok(strictMisses(r1).includes(2));
    // Entry 3: probes (0,3) and (3,1), strict misses (2,3) and (4,0).
    const uses3: [number, number, string][] = [];
    entriesOf(s).forEach((e, t) => e.forEach((x, d) => { if (x === 3) uses3.push([t, d, demandAt(sequenceStep(s, t).demands, d).mode]); }));
    assert.deepEqual(uses3, [[0, 3, "probe"], [2, 3, "strict"], [3, 1, "probe"], [4, 0, "strict"]]);
    assert.ok(strictMisses(r2).includes(3) && strictMisses(r4).includes(0));
    // Neither probe consumes the empty response: probe uses carry only q and coverage.
    for (const [t, d] of [[0, 3], [3, 1]] as const) {
      const e = demandAt(sequenceStep(s, t).demands, d);
      assert.deepEqual(Object.keys(e).sort(), ["coverage", "mode", "request"]);
      assert.equal(hex(inspectCoverage(e.coverage).digest!), sha(NEG_EMPTY));
    }
  });

  test("withhold the empty response at 17: the probe keeps its commitment; incomplete at step 2", () => {
    const w = withdraw((s) => offerFile(s.A, 17, { response: null }));
    const r = acquireSequence(null, w.columns, STEPS());
    assert.equal(verdict(r), "incomplete at 2");
    assert.deepEqual(Object.keys(r).sort(), ["ok", "reason", "step"]);
    // Nothing after step 2 calls out; just step 0 retains four commitments without any response.
    assert.equal(calls(w.log, "answer").length, 6);
    const s = seqOk(acquireSequence(null, withdraw((x) => offerFile(x.A, 17, { response: null })).columns, STEPS().slice(0, 1)));
    for (let d = 0; d < 4; d += 1) {
      const e = demandAt(sequenceStep(s, 0).demands, d);
      assert.equal(e.mode, "probe");
      assert.equal(hex(inspectCoverage(e.coverage).digest!), sha(answerSix(USES[0]![d]!)));
    }
  });

  test("withhold the observation proof at 17 instead: incomplete at step 0; no later step calls out", () => {
    const w = withdraw((s) => offerFile(s.A, 17, { withholdObservationProof: true }));
    const r = acquireSequence(null, w.columns, STEPS());
    assert.equal(verdict(r), "incomplete at 0");
    assert.deepEqual(Object.keys(r).sort(), ["ok", "reason", "step"]);
    assert.deepEqual([calls(w.log, "pins").length, calls(w.log, "answer").length], [4, 0]);
  });

  test("Restore in a separate call on the same meter: fresh pins; N and D at step 2, only D at step 4", () => {
    const meter = new DemandsWork();
    seqOk(acquireSequence(null, withdraw().columns, STEPS(), meter));
    const r = restore();
    const s = seqOk(acquireSequence(null, r.columns, STEPS(), meter));
    // No cross-call reuse: M's q are byte-identical to Withdraw's and are asked again.
    assert.deepEqual(calls(r.log, "pins").filter((c) => c.route === "M").map((c) => c.arg), [13, 14, 12].map((i) => clean(qSix(i))));
    assert.deepEqual([meter.sequence.calls, meter.sequence.pins, meter.sequence.answers, meter.sequence.entries], [2, 12, 12, 12]);
    assert.deepEqual(entriesOf(s), [[0, 1, 2, 3], [1, 0, 4, 5], [0, 1, 2, 3], [4, 3], [3]]);
    assert.equal(bytesOf(reportsValue(reportsOf(s, 0))), clean(published("Step 0")));
    assert.equal(bytesOf(reportsValue(reportsOf(s, 3))), clean(published("Step 3")));
    assert.deepEqual(summary(readOf(s, 1)), { bytes: clean(published("§10 Withdraw")), ranges: [[0, 1], [1, 1]], groups: [[[1, 0]]], misses: [0, 2, 3] });
    // Step 2 at b,n under M,A: N from M at b (0,0); D from A at n (3,0).
    assert.deepEqual(summary(readOf(s, 2)), { bytes: clean(published("§10 Restore")), ranges: [[0, 1], [1, 2]], groups: [[[0, 0]], [[3, 0]]], misses: [1, 2] });
    assert.deepEqual(summary(readOf(s, 4)), { bytes: clean(ONLY_D), ranges: [[0, 1]], groups: [[[0, 0]]], misses: [] });
    const d = demandAt(sequenceStep(s, 4).demands, 0);
    assert.ok(d.mode === "strict");
    assert.deepEqual([hex(rowEvidence(d.response, 0).ref), rowEvidence(d.response, 0).position], [m, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: an omission revealed later; which conflict wins

// D (receipts §1, §2, §7): body at a, source 53, revision 01, boundary 50, history.
const QD = lab("body", REF_KEY_T, refKey(a));
const H = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const E_RESP = response(REF_KEY_T, HEADER_T, []);
const C = wrap(K, COVERAGE, receipt(QD, "02", sha(H)));
const O = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C)]));
const QV = lab("pointers", REF_KEY_T, refKey(a));
const P_EMPTY = response(REF_KEY_T, POINTER_T, []);
const PA = response(REF_KEY_T, POINTER_T, [row(refKey(a), pointer(null, 0, a, "x", tg.bool(true)))]);
const U2 = wrap(K, COVERAGE, receipt(QV, "02", null));
const Y2 = wrap(J, OBSERVATION, observation(QV, K, "10", [sha(U2)]));
const U1 = wrap(K, COVERAGE, receipt(QV, "01", null));
const Y1 = wrap(J, OBSERVATION, observation(QV, K, "11", [sha(U1)]));
// §12: Mirror's complete commitment to E under token 32; L's to the empty pointers response under 33.
const MR = wrap(K, COVERAGE, receipt(QD, "02", sha(E_RESP)));
const MO = wrap(J, OBSERVATION, observation(QD, K, "32", [sha(MR)]));
const LR = wrap(K, COVERAGE, receipt(QV, "02", sha(P_EMPTY)));
const LO = wrap(J, OBSERVATION, observation(QV, K, "33", [sha(LR)]));
const D_COORDS = coords("53", "01", "50");
const KD = () => keys(SCHEMA.ref, [refK(a)]);

describe("coverage §12 published bodies of the second table", () => {
  test("Mirror and L pointers receipts and observations; D's bodies of §7", () => {
    assert.deepEqual([MR.length, sha(MR)], [239, "29dc7025fb74957fbf39f564aa37cb4e78d2c83db287900542ff1e9bb48125a4"]);
    assert.deepEqual([MO.length, sha(MO)], [278, "6d91e2a6cf30e921b093ec7a682b112b0d0103d67da1347e4c4e2a9ca70860e0"]);
    assert.deepEqual([LR.length, sha(LR)], [243, "527802e490d188eb6139213dd0bffb725b8d7c6f8bb91f9fc4f87f3911c16425"]);
    assert.deepEqual([LO.length, sha(LO)], [282, "92c056017c338bad962965b44484f9efc2187249c2459d73f78becc526b349c7"]);
    assert.equal(sha(C), "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2");
    assert.equal(sha(O), "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d");
    assert.deepEqual([unhex(QV).length, sha(QV)], [93, "4adaea22376c9a283625e2bae1dbab385d42f2f9081df3cb2549f9eaa41f9cf7"]);
    assert.deepEqual([U2.length, sha(U2)], [210, "5a7393e654a1ecb5dabd0e31755798caf87856787a0405f939bee0bc21e76cce"]);
    assert.deepEqual([Y2.length, sha(Y2)], [282, "6131253be1ac703d185212bea17ce03e34085f7e922447703bc51d05c5ded7e9"]);
    assert.deepEqual([U1.length, sha(U1)], [210, "ef15430398a1b93e92b763d7aee687dab1483c46498e463fcabf16febd643c34"]);
    assert.deepEqual([Y1.length, sha(Y1)], [282, "9125b9a84bbf9fe91ac4121c83f83759f8d1142a66fe2e59dbe4bd10dab187c7"]);
    assert.deepEqual([unhex(PA).length, sha(PA)], [184, "eb2b14e73c11aa4efa17ac76f3766ce22fc14aeb67657bf4c86e4119781513ae"]);
  });
});

/** Columns 0 = L and 1 = Mirror at D's coordinates. L holds D; Mirror answers E; L's pointers(a) answers P. */
function lab12(o: {
  pTo?: "LR" | "Y2" | "Y1";
  pCandidates?: Uint8Array[];
  withholdH?: boolean;
  mirror?: Coords;
  lBody?: "withheld";
  extra?: (s: { L: Store; Mirror: Store }, log: Call[]) => Column[];
} = {}) {
  const log: Call[] = [];
  const S = { L: store(), Mirror: store() };
  if (o.lBody === "withheld") {
    S.L.pins.set(clean(QD), () => [pinOf(K, J, null)]);
    S.L.answers.set(clean(QD), () => ({ response: null, candidates: [A] }));
  } else {
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, o.withholdH ? null : H, [A]);
  }
  const pTo = o.pTo ?? "LR";
  if (pTo === "LR") offer(S.L, QV, { o: LO, z: LR, pin: sha(LO) }, P_EMPTY, o.pCandidates ?? []);
  else if (pTo === "Y2") offer(S.L, QV, { o: Y2, z: U2, pin: sha(Y2) }, PA, [A]);
  else offer(S.L, QV, { o: Y1, z: U1, pin: sha(Y1) }, PA, [A]);
  const mc = o.mirror ?? D_COORDS;
  if (o.mirror === undefined) {
    offer(S.Mirror, QD, { o: MO, z: MR, pin: sha(MO) }, E_RESP);
  } else {
    // Narrowed to another boundary with fresh evidence for its own q.
    const q = qHex(hex(mc.source), hex(mc.revision), hex(mc.boundary), null, "body", REF_KEY_T, refKey(a));
    const z = wrap(K, COVERAGE, receipt(q, "02", sha(E_RESP)));
    const ob = wrap(J, OBSERVATION, observation(q, K, "34", [sha(z)]));
    offer(S.Mirror, q, { o: ob, z, pin: sha(ob) }, E_RESP);
  }
  const columns = [column("L", D_COORDS, S.L, log), column("Mirror", mc, S.Mirror, log)];
  if (o.extra !== undefined) columns.push(...o.extra(S, log));
  return { log, columns };
}
const L_ = 0;
const MIRROR = 1;
const op = (word: string): SequenceStep => {
  const probe = word.startsWith("probe ");
  const letter = probe ? word.slice(6) : word;
  const [slot, index] = letter === "E" ? [[MIRROR], "body"] : letter === "H" ? [[L_], "body"] : [[L_], "pointers"];
  return step(probe ? "probe" : "strict", slot as number[], KD(), index as SequenceStep["index"]);
};
const ops = (...words: string[]) => words.map(op);

describe("coverage §12 an omission revealed later", () => {
  const CASES: [string[], string][] = [
    [["probe E", "H", "probe E"], "passed"],
    [["probe E", "H", "E"], "incomplete at 2"],
    [["E", "E", "probe H", "H"], "incomplete at 3"],
    [["H", "probe H", "P"], "incomplete at 2"],
    [["P", "P", "H"], "incomplete at 2"],
  ];
  for (const [words, expected] of CASES) {
    test(`${words.join(", ")}: ${expected}`, () => {
      assert.equal(verdict(acquireSequence(null, lab12().columns, ops(...words))), expected);
    });
  }

  test("probe E, H, probe E: both probes retain the digest of E and supply no rows", () => {
    const s = seqOk(acquireSequence(null, lab12().columns, ops("probe E", "H", "probe E")));
    assert.deepEqual(entriesOf(s), [[0], [1], [0]]);
    for (const t of [0, 2]) {
      const e = demandAt(sequenceStep(s, t).demands, 0);
      assert.deepEqual([e.mode, hex(inspectCoverage(e.coverage).digest!)], ["probe", sha(E_RESP)]);
      assert.equal(bytesOf(reportsValue(reportsOf(s, t))), clean(relation(REF_KEY_T, [["Mirror", "complete", refKey(a), 2]])));
    }
  });

  test("P, P, H with just H's response withheld: incomplete at 2 from missing evidence", () => {
    assert.equal(verdict(acquireSequence(null, lab12({ withholdH: true }).columns, ops("P", "P", "H"))), "incomplete at 2");
  });

  test("P, P, probe H with A only as an unused candidate beside the first P: passes; no strict row establishes A", () => {
    const meter = new DemandsWork();
    const s = seqOk(acquireSequence(null, lab12({ pCandidates: [A] }).columns, ops("P", "P", "probe H"), meter));
    assert.deepEqual(entriesOf(s), [[0], [0], [1]]);
    assert.equal(meter.response.decodes, 1);
    // Without the candidate the same run passes too: it adds no row.
    seqOk(acquireSequence(null, lab12().columns, ops("P", "P", "probe H")));
  });

  test("Mirror narrowed to another boundary with fresh evidence: the E and H cases all pass", () => {
    const narrow = coords("53", "01", "51");
    for (const words of [["probe E", "H", "probe E"], ["probe E", "H", "E"], ["E", "E", "probe H", "H"]]) {
      assert.equal(verdict(acquireSequence(null, lab12({ mirror: narrow }).columns, ops(...words))), "passed", words.join(", "));
    }
  });

  test("V under Y2 after H passes, a second probe stays unavailable, a strict use refuses even with rows", () => {
    const s = seqOk(acquireSequence(null, lab12({ pTo: "Y2" }).columns, ops("H", "probe P", "probe P")));
    assert.deepEqual(entriesOf(s), [[0], [1], [1]]);
    assert.equal(bytesOf(reportsValue(reportsOf(s, 2))), clean(relation(REF_KEY_T, [["L", "unavailable", refKey(a), 2]])));
    assert.equal(verdict(acquireSequence(null, lab12({ pTo: "Y2" }).columns, ops("H", "probe P", "P"))), "incomplete at 2");
    assert.equal(verdict(acquireSequence(null, lab12({ pTo: "Y2" }).columns, ops("P"))), "incomplete at 0");
  });

  test("V under Y1: the qualification disagrees and step 1 refuses, in either order", () => {
    assert.equal(verdict(acquireSequence(null, lab12({ pTo: "Y1" }).columns, ops("H", "probe P"))), "incomplete at 1");
    assert.equal(verdict(acquireSequence(null, lab12({ pTo: "Y1" }).columns, ops("probe P", "H"))), "incomplete at 1");
  });
});

/** Identify the Refs x and y at one symbolic address in the continuing comparison only. */
const identify = (x: string, y: string) => (ref: Uint8Array) => (hex(ref) === y ? unhex(x) : ref);
const symbolic = (columns: Column[], steps: SequenceStep[], label: ((ref: Uint8Array) => Uint8Array) | null) =>
  verdict(runSequence(null, columns, steps, new DemandsWork(), label));

describe("coverage §12 which conflict wins?", () => {
  /** Step 0: P with unused B. Step 1: body(a) in slot L, Mirror; L's pin and response withheld, A supplied. */
  const conflict = (slot: number[], middle = false) => {
    const third = (_s: unknown, log: Call[]) => {
      const s = store();
      s.pins.set(clean(QD), () => [pinOf(K, J, null)]);
      s.answers.set(clean(QD), () => ({ response: null, candidates: [] }));
      return [column("Third", D_COORDS, s, log)];
    };
    const f = lab12({ pCandidates: [B], lBody: "withheld", extra: third });
    const steps = [op("P"), ...(middle ? [step("strict", [2], KD(), "body")] : []), step("strict", slot, KD(), "body")];
    return { ...f, steps };
  };

  for (const slot of [[L_, MIRROR], [MIRROR, L_]]) {
    test(`P with unused B, then body(a) at ${slot.map((x) => (x === L_ ? "L" : "Mirror")).join(", ")}: identity-conflict at 1 only when A and B are identified`, () => {
      const f = conflict(slot);
      assert.equal(symbolic(f.columns, f.steps, identify(a, b)), "identity-conflict at 1");
      // Mirror's evidence was reached too.
      const looked = calls(f.log, "lookup").filter((c) => c.route === "Mirror").map((c) => c.arg);
      assert.deepEqual(looked, [sha(MO), sha(MR)]);
      const g = conflict(slot);
      assert.equal(symbolic(g.columns, g.steps, null), "incomplete at 1");
      assert.equal(verdict(acquireSequence(null, conflict(slot).columns, conflict(slot).steps)), "incomplete at 1");
    });
  }

  test("a separate failing operation between them refuses at 1; the later conflict is never reached", () => {
    const f = conflict([L_, MIRROR], true);
    assert.equal(symbolic(f.columns, f.steps, identify(a, b)), "incomplete at 1");
    // Step 2 never called out: no question of L's body or Mirror.
    assert.ok(!f.log.some((c) => c.route === "Mirror" || (c.route === "L" && c.arg === clean(QD))));
  });

  test("strict H, then strict P with unused B: identity-conflict at 1 with the identification, incomplete at 1 without", () => {
    const run = (label: ((ref: Uint8Array) => Uint8Array) | null) => symbolic(lab12({ pCandidates: [B] }).columns, ops("H", "P"), label);
    assert.equal(run(identify(a, b)), "identity-conflict at 1");
    assert.equal(run(null), "incomplete at 1");
  });

  test("a coverage body reached by an earlier probe conflicts with a later strict candidate", () => {
    // Probe V under Y2 reaches U2; strict H then supplies A. Identify A and U2.
    const f = () => lab12({ pTo: "Y2" });
    assert.equal(symbolic(f().columns, ops("probe P", "H"), identify(a, sha(U2))), "identity-conflict at 1");
    assert.equal(symbolic(f().columns, ops("probe P", "H"), null), "passed");
  });

  test("a symbolic run returns no handles", () => {
    const r = runSequence(null, lab12().columns, ops("probe E", "H", "probe E"), new DemandsWork(), identify(a, b));
    assert.deepEqual(r, { outcome: "passed" });
  });
});

// §4 of coverage, across steps: the first read is body(a) yielding H with witness A.
describe("coverage §4 across steps, both orders where specified", () => {
  /** pointers(a) answered at L with PA, at Twin (same coordinates) or at Other (source 54) with the empty response. */
  const f4 = () => {
    const log: Call[] = [];
    const S = { L: store(), Twin: store(), Other: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const pa = stipulated(QV, PA, "40", "02");
    offer(S.L, QV, pa, PA, [A]);
    offer(S.Twin, QV, { o: LO, z: LR, pin: sha(LO) }, P_EMPTY);
    const qo = qHex("54", "01", "50", null, "pointers", REF_KEY_T, refKey(a));
    offer(S.Other, qo, stipulated(qo, P_EMPTY, "41", "02"), P_EMPTY);
    return { log, columns: [column("L", D_COORDS, S.L, log), column("Twin", D_COORDS, S.Twin, log), column("Other", coords("54", "01", "50"), S.Other, log)] };
  };
  const H4 = () => step("strict", [0], KD(), "body");
  const P4 = (c: number) => step("strict", [c], KD(), "pointers");

  test("pointers(a) returns the one pointer of A: success", () => {
    assert.equal(verdict(acquireSequence(null, f4().columns, [H4(), P4(0)])), "passed");
  });
  test("an empty pointers(a) under another name at the same coordinates: alone passes; after H, incomplete at 1; reversed, incomplete at 1", () => {
    assert.equal(verdict(acquireSequence(null, f4().columns, [P4(1)])), "passed");
    assert.equal(verdict(acquireSequence(null, f4().columns, [H4(), P4(1)])), "incomplete at 1");
    assert.equal(verdict(acquireSequence(null, f4().columns, [P4(1), H4()])), "incomplete at 1");
  });
  test("the empty pointers answer in another component is consistent, in either order", () => {
    assert.equal(verdict(acquireSequence(null, f4().columns, [H4(), P4(2)])), "passed");
    assert.equal(verdict(acquireSequence(null, f4().columns, [P4(2), H4()])), "passed");
  });
});

describe("inventory qualifications across steps", () => {
  /** H at L, then a probe of pointers(a) at a column with the given coordinates and its own qualification. */
  const across = (c: Coords, qual: "01" | "02") => {
    const log: Call[] = [];
    const S = { L: store(), V: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const q = qHex(hex(c.source), hex(c.revision), hex(c.boundary), null, "pointers", REF_KEY_T, refKey(a), c.cutoffs);
    offer(S.V, q, stipulated(q, null, "42", qual), null);
    return [column("L", D_COORDS, S.L, log), column("V", c, S.V, log)];
  };
  const run = (c: Coords, qual: "01" | "02") =>
    verdict(acquireSequence(null, across(c, qual), [step("strict", [0], KD(), "body"), step("probe", [1], KD(), "pointers")]));

  test("a changed cutoff stays in the inventory: qualification 1 after 2 refuses at 1; 2 passes", () => {
    const cut = coords("53", "01", "50", [[3, 0n, false]]);
    assert.equal(run(cut, "01"), "incomplete at 1");
    assert.equal(run(cut, "02"), "passed");
  });
  test("a different boundary separates the inventories: qualification 1 passes", () => {
    assert.equal(run(coords("53", "01", "51"), "01"), "passed");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: one binding, two names, distinct indexes and key types; batch all; empty steps; long keys

describe("reuse under one binding, distinct names, indexes and key types", () => {
  /** Mirror's E commitment with K's report and J silent under an independently pinned empty list. */
  const silent = () => {
    const log: Call[] = [];
    const s = store();
    offer(s, QD, { o: MO, z: MR, pin: sha(MO) }, E_RESP);
    const S = wrap(K, OBSERVATION, observation(QD, J, "05", []));
    s.pins.set(clean(QD), () => [pinOf(K, J, sha(MO)), pinOf(J, K, sha(S))]);
    s.held.set(sha(S), () => ({ bodies: [S], proofs: [author(S)] }));
    return { log, columns: [column("Mirror", D_COORDS, s, log)] };
  };

  for (const order of [["probe", "strict", "strict"], ["strict", "strict", "probe"]] as const) {
    test(`${order.join(", ")} under one binding with a silent issuer: one entry, one pin and one answer call`, () => {
      const f = silent();
      const meter = new DemandsWork();
      const s = seqOk(acquireSequence(null, f.columns, order.map((x) => step(x, [0], KD(), "body")), meter));
      assert.deepEqual([sequenceEntries(s), meter.sequence.pins, meter.sequence.answers, meter.lookups], [1, 1, 1, 3]);
      for (let t = 0; t < 3; t += 1) {
        const e = demandAt(sequenceStep(s, t).demands, 0);
        assert.equal(e.mode, order[t]);
        assert.deepEqual(inspectCoverage(e.coverage).issuers.map((x) => [hex(x.issuer), x.receipt === null]), [[J, true], [K, false]].sort());
        if (e.mode === "strict") assert.deepEqual(strictMisses(readOf(s, t)), [0]);
        else assert.equal(inspectReports(reportsOf(s, t)).rows, 1);
      }
    });
  }

  /** Two names at equal q of §11: Mirror under Yx or O, L under O. */
  const twoNames = (mirror: "Yx" | "O") => {
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    if (mirror === "O") offer(S.Mirror, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    else {
      const ux = wrap(K, COVERAGE, receipt(QD, "02", null));
      const yx = wrap(J, OBSERVATION, observation(QD, K, "30", [sha(ux)]));
      offer(S.Mirror, QD, { o: yx, z: ux, pin: sha(yx) }, null);
    }
    return { log, columns: [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)] };
  };

  test("two names at equal q with different reports: two entries, each asked once", () => {
    const f = twoNames("Yx");
    const s = seqOk(acquireSequence(null, f.columns, [step("probe", [0, 1], KD(), "body"), step("probe", [1], KD(), "body")]));
    assert.deepEqual(entriesOf(s), [[0, 1], [1]]);
    assert.deepEqual(calls(f.log, "pins").map((c) => [c.route, c.arg]), [["Mirror", clean(QD)], ["L", clean(QD)]]);
    assert.equal(bytesOf(reportsValue(reportsOf(s, 0))),
      clean(relation(REF_KEY_T, [["L", "complete", refKey(a), 2], ["Mirror", "unavailable", refKey(a), 2]])));
  });

  test("two names at equal q with identical replies: two entries, two answers; the read keeps both contributions", () => {
    const f = twoNames("O");
    const meter = new DemandsWork();
    const s = seqOk(acquireSequence(null, f.columns, [step("probe", [0, 1], KD(), "body"), step("strict", [1, 0], KD(), "body")], meter));
    assert.deepEqual(entriesOf(s), [[0, 1], [1, 0]]);
    assert.deepEqual(calls(f.log, "answer").map((c) => c.route), ["L", "Mirror"]);
    assert.deepEqual(summary(readOf(s, 1)), { bytes: clean(H), ranges: [[0, 1]], groups: [[[0, 0], [1, 0]]], misses: [] });
  });

  test("body and proof at one Ref are distinct entries; so are omitted context and explicit None on one Target", () => {
    const log: Call[] = [];
    const s0 = store();
    offer(s0, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const qp = lab("proof", REF_KEY_T, refKey(a));
    offer(s0, qp, stipulated(qp, null, "43", "02"), null);
    const qt = lab("incoming", INCOMING_T.t, incomingKey({ target: tg.ref(a) }));
    const qc = lab("incoming", INCOMING_T.ct, incomingKey({ context: null, target: tg.ref(a) }));
    offer(s0, qt, stipulated(qt, null, "44", "02"), null);
    offer(s0, qc, stipulated(qc, null, "45", "02"), null);
    const cols = [column("L", D_COORDS, s0, log)];
    const kt = keys(SCHEMA.t, [[["target", refT(a)]]]);
    const kc = keys(SCHEMA.ct, [[["context", { kind: "none" }], ["target", refT(a)]]]);
    const s = seqOk(acquireSequence(null, cols, [
      step("probe", [0], KD(), "body"), step("probe", [0], KD(), "proof"), step("probe", [0], kt), step("probe", [0], kc),
      step("probe", [0], keys(SCHEMA.ct, [[["context", { kind: "none" }], ["target", refT(a)]]])),
    ]));
    assert.deepEqual(entriesOf(s), [[0], [1], [2], [3], [3]]);
    assert.deepEqual(calls(log, "pins").map((c) => c.arg), [QD, qp, qt, qc].map(clean));
  });

  test("a reused batch all is rejected with indexed access before any call out, even on an apparent hit", () => {
    const log: Call[] = [];
    const s0 = store();
    const cols = [column("L", D_COORDS, s0, log)];
    const all = () => keys(SCHEMA.all, [[]]);
    assert.throws(() => acquireSequence(null, cols, [step("probe", [0], all(), "all", "batch"), step("probe", [0], all(), "all", "indexed")]), TypeError);
    assert.equal(log.length, 0);
    // The batch alone calls out with exactly one empty-record question.
    const qa = lab("all", ALL_KEY_T, ALL_KEY);
    offer(s0, qa, stipulated(qa, null, "46", "02"), null);
    const s = seqOk(acquireSequence(null, cols, [step("probe", [0], all(), "all", "batch"), step("probe", [0], all(), "all", "batch")]));
    assert.deepEqual(entriesOf(s), [[0], [0]]);
  });

  test("empty steps are kept; an empty sequence with zero columns passes", () => {
    const f = lab12();
    const empty = keys(SCHEMA.ref, []);
    const s = seqOk(acquireSequence(null, f.columns, [step("probe", [L_], empty, "body"), op("H"), step("strict", [L_, MIRROR], keys(SCHEMA.ref, []), "body")]));
    assert.deepEqual(entriesOf(s), [[], [0], []]);
    assert.equal(bytesOf(reportsValue(reportsOf(s, 0))), clean(relation(REF_KEY_T, [])));
    assert.deepEqual(summary(readOf(s, 2)), { bytes: clean(response(REF_KEY_T, HEADER_T, [])), ranges: [], groups: [], misses: [] });
    assert.deepEqual(sequenceStep(s, 2).names, ["L", "Mirror"]);
    const none = seqOk(acquireSequence(null, [], []));
    assert.deepEqual([sequenceSteps(none), sequenceEntries(none)], [0, 0]);
  });

  test("a shorter shared prefix splits an earlier branch without losing either descendant", () => {
    const refs = ["00".repeat(32), "00".repeat(31) + "01", "01".repeat(32), "00".repeat(16) + "ff".repeat(16)];
    const s0 = store();
    for (const ref of refs) {
      const q = lab("body", REF_KEY_T, refKey(ref));
      offer(s0, q, stipulated(q, null), null);
    }
    const probe = (r: string[]) => step("probe", [0], keys(SCHEMA.ref, r.map(refK)), "body");
    const steps = [...refs.map((r) => probe([r])), probe(refs)];
    const s = seqOk(acquireSequence(null, [column("L", D_COORDS, s0, [])], steps));
    assert.deepEqual(entriesOf(s), [[0], [1], [2], [3], [0, 1, 3, 2]]);
  });

  test("long equal-length keys sharing a prefix: each question octet compared at most once", () => {
    // Four locators of 4,096 octets equal but for their last letter, probed in three steps.
    const loc = (x: string) => "z".repeat(4_095) + x;
    const LETTERS = ["a", "b", "c", "d"];
    const log: Call[] = [];
    const s0 = store();
    for (const [i, x] of LETTERS.entries()) {
      const q = lab("location", LOCATION_KEY_T, locationKey(loc(x), "at"));
      offer(s0, q, stipulated(q, null, `5${i}`, "02"), null);
    }
    const kl = () => keys(SCHEMA.location, LETTERS.map((x): ValueInput => [["locator", { kind: "text", value: loc(x) }], ["scheme", { kind: "text", value: "at" }]]));
    const meter = new DemandsWork();
    const s = seqOk(acquireSequence(null, [column("L", D_COORDS, s0, log)], [0, 1, 2].map(() => step("probe", [0], kl(), "location")), meter));
    assert.deepEqual(entriesOf(s), [[0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 3]]);
    // By hand: the question is the index Text and the key pair, 9 + 4 + 4,109 = 4,122 octets.
    const question = unhex(tx("location") + ar(LOCATION_KEY_T, locationKey(loc("a"), "at"))).length;
    const q = unhex(lab("location", LOCATION_KEY_T, locationKey(loc("a"), "at"))).length;
    // The second locator splits the first leaf at its last letter, just before the
    // scheme. Two more locators compare only the common prefix. Each hit compares
    // the prefix and the remaining span, reaching every octet exactly once.
    const prefix = question - 1 - unhex(tx("at")).length;
    assert.deepEqual([meter.sequence.uses, meter.sequence.hits, meter.sequence.indexOctets], [12, 8, 12 * question]);
    assert.deepEqual([meter.sequence.comparisons, meter.sequence.comparedOctets], [3 + 8 * 2, 3 * prefix + 1 + 8 * question]);
    assert.ok(meter.sequence.comparedOctets <= meter.sequence.indexOctets && meter.sequence.indexOctets <= meter.sequence.useOctets);
    assert.equal(meter.sequence.useOctets, 12 * q);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: preflight, ownership, nested calls and errors

describe("checks before any call out, ownership and errors", () => {
  const quiet = (name: string, extra: Partial<Column> = {}): Column => ({
    name, ...D_COORDS,
    pins: () => { throw new Error("no pin call"); },
    lookup: () => { throw new Error("no lookup"); },
    answer: () => { throw new Error("no answer"); },
    ...extra,
  });

  test("only the runner can seal responses and coverage from snapshots", () => {
    // A caller of checkAt could change the supplied bytes after it returned a checked handle.
    for (const name of ["checkAt", "decideAt", "runSnaps"]) assert.equal(Object.hasOwn(decisions, name), false, name);
  });

  test("the reused response and supporting body keep their verified bytes after the caller clears both", () => {
    const input = unhex(H);
    const body = A.slice();
    const L = { ...lab12().columns[0]!, answer: () => ({ response: input, candidates: [body] }) };
    const s = seqOk(acquireSequence(null, [L], ops("H", "probe H", "H")));
    input.fill(0);
    body.fill(0);
    for (const i of [0, 2]) {
      const demand = demandAt(sequenceStep(s, i).demands, 0);
      assert.ok(demand.mode === "strict");
      const r = inspectResponse(demand.response);
      assert.deepEqual(r.bytes, unhex(H));
      assert.equal(sha(r.bytes), hex(r.digest));
      assert.deepEqual(rowEvidence(demand.response, 0).body, A);
    }
  });

  test("reject an unknown index before reading the keys", () => {
    const bad = { ...op("H"), index: "unknown", get keys(): Value { throw new Error("keys read"); } };
    assert.throws(() => acquireSequence(null, [quiet("L")], [bad as unknown as SequenceStep]), { name: "TypeError", message: /index/ });
  });

  test("the whole input is checked before callbacks: a bad last step or last column throws TypeError", () => {
    const f = lab12();
    const bad = [op("H"), op("P"), step("strict", [2], KD(), "body")];
    assert.throws(() => acquireSequence(null, f.columns, bad), { name: "TypeError", message: /slot entry/ });
    assert.throws(() => acquireSequence(null, [...f.columns, { ...quiet("Q"), name: 7 as unknown as string }], ops("H", "P")), TypeError);
    assert.throws(() => acquireSequence(null, [...f.columns, quiet("L")], ops("H")), { name: "TypeError", message: /distinct/ });
    // Steps come before columns: a bad slot entry wins over a bad column.
    assert.throws(() => acquireSequence(null, [{ ...quiet("Q"), name: 7 as unknown as string }], [step("probe", [1], KD(), "body")]),
      { name: "TypeError", message: /slot entry/ });
    assert.equal(f.log.length, 0);
  });

  test("meter, clock, arrays, mode, access, schema, all, slot shape and holes", () => {
    const cols = [quiet("L")];
    const k = KD();
    assert.throws(() => acquireSequence(null, cols, [], {} as DemandsWork), TypeError);
    assert.throws(() => acquireSequence(1 as unknown as bigint, cols, []), TypeError);
    assert.throws(() => acquireSequence(null, {} as Column[], []), TypeError);
    assert.throws(() => acquireSequence(null, cols, {} as SequenceStep[]), TypeError);
    assert.throws(() => acquireSequence(null, cols, [{ ...step("probe", [0], k, "body"), mode: "read" as "probe" }]), TypeError);
    assert.throws(() => acquireSequence(null, cols, [{ ...step("probe", [0], k, "body"), access: "all" as "batch" }]), TypeError);
    assert.throws(() => acquireSequence(null, cols, [step("probe", [0], k, "incoming")]), TypeError);
    assert.throws(() => acquireSequence(null, cols, [step("probe", [0], {} as Value, "body")]), TypeError);
    assert.throws(() => acquireSequence(null, cols, [step("probe", [0], {} as Value, "nope" as "body")]), { name: "TypeError", message: /index/ });
    assert.throws(() => acquireSequence(null, cols, [step("probe", [], k, "body")]), { name: "TypeError", message: /at least one/ });
    assert.throws(() => acquireSequence(null, cols, [step("probe", [], keys(SCHEMA.ref, []), "body")]), TypeError);
    assert.throws(() => acquireSequence(null, [quiet("L"), quiet("M")], [step("probe", [1, 1], k, "body")]), { name: "TypeError", message: /once/ });
    assert.throws(() => acquireSequence(null, cols, [step("probe", [0.5], k, "body")]), TypeError);
    const holes: SequenceStep[] = [];
    holes.length = 1;
    assert.throws(() => acquireSequence(null, cols, holes), { name: "TypeError", message: /step is missing/ });
    const sparse: Column[] = [];
    sparse.length = 1;
    assert.throws(() => acquireSequence(null, sparse, []), { name: "TypeError", message: /column is missing/ });
  });

  test("a slot with an inherited entry is refused, on the sequence and on the original acquire", () => {
    const inherited = <T>(x: T): T[] => {
      const arr: T[] = [];
      arr.length = 1;
      Object.setPrototypeOf(arr, Object.assign(Object.create(Array.prototype) as object, { 0: x }));
      return arr;
    };
    const f = lab12();
    assert.throws(() => acquireSequence(null, f.columns, [step("strict", inherited(0), KD(), "body")]), { name: "TypeError", message: /slot entry is missing/ });
    assert.throws(() => acquireSequence(null, inherited(f.columns[0]!), []), { name: "TypeError", message: /column is missing/ });
    assert.throws(() => acquire("strict", "body", KD(), "indexed", null, inherited(f.columns[0]!)), { name: "TypeError", message: /column is missing/ });
    assert.equal(f.log.length, 0);
  });

  test("an answer whose candidates getter clears its response: the response was owned first, on both entry points", () => {
    const clearing = (): Column[] => {
      const f = lab12();
      const L = f.columns[0]!;
      return [{
        ...L,
        answer: (q: Request) => {
          const answer = L.answer!;
          const r = answer(q);
          const buf = r.response === null ? null : new Uint8Array(r.response);
          return { response: buf, get candidates() { buf?.fill(0); return r.candidates; } };
        },
      }, f.columns[1]!];
    };
    seqOk(acquireSequence(null, clearing(), ops("H", "probe P", "H")));
    const r = acquire("strict", "body", KD(), "indexed", null, [clearing()[0]!]);
    assert.ok(r.ok);
  });

  test("a throwing answer getter on a probe-only column is never read; a strict slot needs a function even on empty keys", () => {
    const f = lab12();
    const probeOnly = { ...f.columns[1]!, get answer(): never { throw new Error("read the answer of a probe-only column"); } };
    seqOk(acquireSequence(null, [f.columns[0]!, probeOnly], ops("H", "probe E")));
    assert.throws(() => acquireSequence(null, [f.columns[0]!, probeOnly], [op("H"), step("strict", [1], keys(SCHEMA.ref, []), "body")]),
      { message: /probe-only/ });
    assert.throws(() => acquireSequence(null, [f.columns[0]!, { ...f.columns[1]!, answer: undefined } as unknown as Column],
      [step("strict", [1], keys(SCHEMA.ref, []), "body")]), { name: "TypeError", message: /answer function/ });
  });

  test("changing a later slot and column during the first callback changes nothing", () => {
    const f = lab12();
    const steps = ops("probe E", "H");
    const columns = f.columns.slice();
    const mirror = columns[1]!;
    let mutated = false;
    columns[1] = {
      ...mirror,
      pins: (q: Request) => {
        if (!mutated) {
          mutated = true;
          (steps[1]!.slot as number[])[0] = 1; // point H at Mirror
          (steps as SequenceStep[])[1] = op("E");
          columns[0] = { ...columns[0]!, pins: () => { throw new Error("a later route was replaced"); } };
          (columns[0] as { name: string }).name = "Mirror";
        }
        const pins = mirror.pins;
        return pins(q);
      },
    };
    const s = seqOk(acquireSequence(null, columns, steps));
    assert.deepEqual(sequenceStep(s, 1).names, ["L"]);
    assert.deepEqual(calls(f.log, "answer").map((c) => c.route), ["L"]);
  });

  test("inspection copies cannot change the run; positions throw RangeError; forgeries TypeError", () => {
    const s = seqOk(acquireSequence(null, lab12().columns, ops("probe E", "H")));
    const fields = sequenceStep(s, 1);
    fields.names.push("x");
    fields.names[0] = "Mirror";
    assert.deepEqual(sequenceStep(s, 1).names, ["L"]);
    assert.throws(() => sequenceStep(s, 2), RangeError);
    assert.throws(() => sequenceStep(s, -1), RangeError);
    assert.throws(() => sequenceEntry(s, 0, 1), RangeError);
    assert.throws(() => sequenceEntry(s, 0, 0.5), RangeError);
    assert.throws(() => sequenceSteps({} as Sequence), TypeError);
    assert.throws(() => sequenceStep(Object.create(s) as Sequence, 0), TypeError);
    assert.ok(!isSequence({}));
  });

  test("a failed later strict step exposes no earlier probe; host errors propagate unchanged", () => {
    const r = acquireSequence(null, lab12({ withholdH: true }).columns, ops("probe E", "H"));
    assert.deepEqual(r, { ok: false, reason: "incomplete", step: 1 });
    const boom = new Error("host stop");
    const f = lab12();
    const cols = [{ ...f.columns[0]!, answer: () => { throw boom; } }, f.columns[1]!];
    assert.throws(() => acquireSequence(null, cols, ops("probe E", "H")), (e) => e === boom);
  });

  test("nested calls on one meter keep their own state", () => {
    const meter = new DemandsWork();
    const f = lab12();
    let inner: SequenceResult | null = null;
    const L = f.columns[0]!;
    const cols = [{
      ...L,
      pins: (q: Request) => {
        if (inner === null) inner = acquireSequence(null, lab12().columns, ops("E", "E"), meter);
        const pins = L.pins;
        return pins(q);
      },
    }, f.columns[1]!];
    const s = seqOk(acquireSequence(null, cols, ops("H", "probe E", "H"), meter));
    assert.deepEqual(entriesOf(s), [[0], [1], [0]]);
    assert.deepEqual(entriesOf(seqOk(inner!)), [[0], [0]]);
    assert.equal(meter.sequence.calls, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: limits

describe("local limits: steps, slot entries, uses, the wide key and the shared 3.20 totals", () => {
  const quiet = (name: string): Column => ({
    name, ...D_COORDS,
    pins: () => { throw new Error("no pin call"); },
    lookup: () => { throw new Error("no lookup"); },
    answer: () => { throw new Error("no answer"); },
  });

  test("16 steps fit; 17 stop before any step is read", () => {
    const empty = () => step("probe", [0], keys(SCHEMA.ref, []), "body");
    assert.equal(MAX_STEPS, 16);
    seqOk(acquireSequence(null, [quiet("L")], Array.from({ length: 16 }, empty)));
    const steps = Array.from({ length: 17 }, empty);
    (steps as unknown[])[0] = null; // never read
    assert.throws(() => acquireSequence(null, [quiet("L")], steps), ExecutionLimit);
  });

  test("1,024 slot entries summed over steps fit, with a repeated slot on empty keys; one more stops", () => {
    assert.equal(MAX_SLOT_ENTRIES, 1_024);
    const cols = Array.from({ length: 65 }, (_, i) => quiet(`c${i}`));
    const wide = Array.from({ length: 64 }, (_, i) => i);
    const empty = keys(SCHEMA.ref, []);
    const steps = Array.from({ length: 16 }, () => step("probe", wide, empty, "body"));
    seqOk(acquireSequence(null, cols, steps));
    const over = steps.slice();
    over[15] = step("probe", [...wide, 64], empty, "body");
    assert.throws(() => acquireSequence(null, cols, over), ExecutionLimit);
  });

  test("1,024 uses fit; one more use made entirely of repeats stops before any callback", () => {
    assert.equal(MAX_USES, 1_024);
    const refs = Array.from({ length: 512 }, (_, i) => sha(i.toString(16).padStart(4, "0")));
    const k = () => keys(SCHEMA.ref, refs.map(refK));
    let pinCalls = 0;
    const col: Column = { ...quiet("L"), pins: () => { pinCalls += 1; return []; } };
    // Empty rosters avoid bulk signing: step 0 asks 512 pins and refuses incomplete.
    assert.equal(verdict(acquireSequence(null, [col], [step("probe", [0], k(), "body"), step("probe", [0], k(), "body")])), "incomplete at 0");
    assert.equal(pinCalls, 512);
    pinCalls = 0;
    const over = [step("probe", [0], k(), "body"), step("probe", [0], k(), "body"), step("probe", [0], keys(SCHEMA.ref, [refK(refs[0]!)]), "body")];
    assert.throws(() => acquireSequence(null, [col], over), ExecutionLimit);
    assert.equal(pinCalls, 0);
  });

  test("the 3.22 wide key in two probes: both pass with 1,048,576 fraction units spent once", () => {
    const XW = (w: number) => 1n << BigInt(8 * (w - 1));
    const [nm, dn] = [XW(512), XW(1_024) + 1n];
    const kw = () => keys(SCHEMA.t, [[["target", { kind: "number", numerator: nm, denominator: dn }]]]);
    const q = lab("incoming", INCOMING_T.t, ar(tg.num(nm, dn)));
    const s0 = store();
    offer(s0, q, stipulated(q, null, "62", "02"), null);
    const meter = new DemandsWork();
    const s = seqOk(acquireSequence(null, [column("L", D_COORDS, s0, [])], [step("probe", [0], kw()), step("probe", [0], kw())], meter));
    assert.equal(meter.work.fractions, FRACTION_BUDGET);
    assert.deepEqual(entriesOf(s), [[0], [0]]);
    for (const t of [0, 1]) assert.equal(inspectReports(reportsOf(s, t)).rows, 1);
  });

  /** D of §7: probe then strict H with A, at L. */
  const dRun = () => {
    const s0 = store();
    offer(s0, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const log: Call[] = [];
    return { log, columns: [column("L", D_COORDS, s0, log)], steps: [step("probe", [0], KD(), "body"), step("strict", [0], KD(), "body")] };
  };
  const lowered = (o: Partial<typeof LIMITS> & { useOctets?: number }): SequenceLimits =>
    ({ joint: { ...LIMITS, ...o }, useOctets: o.useOctets ?? 16_777_216 });

  test("D: 89 question octets twice logically; 89 + 851 + 251 + 78 = 1,269 delivered", () => {
    // By hand: q 89; O 278 and C 239 with two author proofs of 167 = 851; H 251; A 78.
    assert.deepEqual([unhex(QD).length, O.length + C.length + 2 * 167, unhex(H).length, A.length], [89, 851, 251, 78]);
    const meter = new DemandsWork();
    const d = dRun();
    seqOk(acquireSequence(null, d.columns, d.steps, meter));
    assert.deepEqual([meter.sequence.useOctets, meter.octets, meter.candidates], [178, 1_269, 5]);
  });

  test("delivered octets: 1,269 fit, the replayed q costs nothing; 1,268 stops on A", () => {
    const d = dRun();
    assert.equal(verdict(runSequence(null, d.columns, d.steps, new DemandsWork(), null, lowered({ octets: 1_269 }))), "passed");
    const e = dRun();
    const meter = new DemandsWork();
    assert.throws(() => runSequence(null, e.columns, e.steps, meter, null, lowered({ octets: 1_268 })), ExecutionLimit);
    assert.deepEqual([meter.octets, meter.response.candidates], [1_269 - 78, 0]);
    assert.equal(calls(e.log, "answer").length, 1);
  });

  test("candidates: five fit; at four, stop before reading the strict candidate after the four evidence items", () => {
    const d = dRun();
    assert.equal(verdict(runSequence(null, d.columns, d.steps, new DemandsWork(), null, lowered({ candidates: 5 }))), "passed");
    const e = dRun();
    const meter = new DemandsWork();
    assert.throws(() => runSequence(null, e.columns, e.steps, meter, null, lowered({ candidates: 4 })), ExecutionLimit);
    assert.deepEqual([meter.candidates, meter.response.candidates], [4, 0]);
  });

  test("logical q octets: 178 fit; 177 stop on step 1's repeated q before its first callback", () => {
    const d = dRun();
    assert.equal(verdict(runSequence(null, d.columns, d.steps, new DemandsWork(), null, lowered({ useOctets: 178 }))), "passed");
    const e = dRun();
    assert.throws(() => runSequence(null, e.columns, e.steps, new DemandsWork(), null, lowered({ useOctets: 177 })), ExecutionLimit);
    assert.equal(calls(e.log, "answer").length, 0);
    assert.equal(calls(e.log, "pins").length, 1);
  });

  test("private limits can only be lowered and are not reachable from acquireSequence", () => {
    const d = dRun();
    assert.throws(() => runSequence(null, d.columns, d.steps, new DemandsWork(), null, lowered({ octets: LIMITS.octets + 1 })), TypeError);
    assert.throws(() => runSequence(null, d.columns, d.steps, new DemandsWork(), null, lowered({ useOctets: 16_777_217 })), TypeError);
    assert.equal(acquireSequence.length, 3);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: small named guards, one per fault. Each runs alone in well under a second.

describe("small named faults", () => {
  /** Mirror's E commitment with J silent beside K, one binding. */
  const silentMirror = () => {
    const log: Call[] = [];
    const s = store();
    offer(s, QD, { o: MO, z: MR, pin: sha(MO) }, E_RESP);
    const S = wrap(K, OBSERVATION, observation(QD, J, "05", []));
    s.pins.set(clean(QD), () => [pinOf(K, J, sha(MO)), pinOf(J, K, sha(S))]);
    s.held.set(sha(S), () => ({ bodies: [S], proofs: [author(S)] }));
    return { log, columns: [column("Mirror", D_COORDS, s, log)] };
  };

  test("fault: reusing by q across names", () => {
    const log: Call[] = [];
    const S = { Mirror: store(), L: store() };
    offer(S.L, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    offer(S.Mirror, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const cols = [column("Mirror", D_COORDS, S.Mirror, log), column("L", D_COORDS, S.L, log)];
    const s = seqOk(acquireSequence(null, cols, [step("probe", [0, 1], KD(), "body")]));
    assert.deepEqual(entriesOf(s), [[0, 1]]);
    assert.deepEqual(calls(log, "pins").map((c) => c.route), ["Mirror", "L"]);
  });

  test("fault: using local position as identity", () => {
    const s = seqOk(acquireSequence(null, lab12({ pTo: "Y2" }).columns, ops("H", "probe P")));
    assert.deepEqual(entriesOf(s), [[0], [1]]);
  });

  test("fault: ignoring the index", () => {
    const log: Call[] = [];
    const s0 = store();
    offer(s0, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const qp = lab("proof", REF_KEY_T, refKey(a));
    offer(s0, qp, stipulated(qp, null, "43", "02"), null);
    const s = seqOk(acquireSequence(null, [column("L", D_COORDS, s0, log)], [step("probe", [0], KD(), "body"), step("probe", [0], KD(), "proof")]));
    assert.deepEqual(entriesOf(s), [[0], [1]]);
  });

  test("fault: asking pins again on first strict use", () => {
    const meter = new DemandsWork();
    seqOk(acquireSequence(null, silentMirror().columns, [step("probe", [0], KD(), "body"), step("strict", [0], KD(), "body")], meter));
    assert.equal(meter.sequence.pins, 1);
  });

  test("fault: treating a probe as a strict miss", () => {
    const s = seqOk(acquireSequence(null, lab12().columns, ops("probe E", "H", "probe E")));
    assert.equal(demandAt(sequenceStep(s, 0).demands, 0).mode, "probe");
  });

  test("fault: repeating an answer call", () => {
    const f = silentMirror();
    seqOk(acquireSequence(null, f.columns, [step("strict", [0], KD(), "body"), step("strict", [0], KD(), "body")]));
    assert.equal(calls(f.log, "answer").length, 1);
  });

  test("fault: returning strict rows to a later probe", () => {
    const s = seqOk(acquireSequence(null, lab12().columns, ops("E", "probe E")));
    const e = demandAt(sequenceStep(s, 1).demands, 0);
    assert.deepEqual(Object.keys(e).sort(), ["coverage", "mode", "request"]);
  });

  test("fault: losing a repeated use", () => {
    const s = seqOk(acquireSequence(null, lab12().columns, ops("probe E", "probe E")));
    assert.deepEqual(entriesOf(s), [[0], [0]]);
  });

  test("fault: dropping unused earlier candidates", () => {
    const f = lab12({ pCandidates: [B], lBody: "withheld" });
    assert.equal(symbolic(f.columns, [op("P"), step("strict", [L_, MIRROR], KD(), "body")], identify(a, b)), "identity-conflict at 1");
  });

  test("fault: resetting inventory between steps", () => {
    assert.equal(verdict(acquireSequence(null, lab12({ pTo: "Y1" }).columns, ops("H", "probe P"))), "incomplete at 1");
  });

  test("fault: testing implied rows only within steps", () => {
    assert.equal(verdict(acquireSequence(null, lab12().columns, ops("H", "probe H", "P"))), "incomplete at 2");
  });

  test("fault: checking only new answers for omissions", () => {
    assert.equal(verdict(acquireSequence(null, lab12().columns, ops("P", "P", "H"))), "incomplete at 2");
  });

  test("fault: running past the first refusal", () => {
    const f = lab12({ withholdH: true });
    assert.equal(verdict(acquireSequence(null, f.columns, ops("H", "E"))), "incomplete at 0");
    assert.ok(!f.log.some((c) => c.route === "Mirror"));
  });

  test("fault: resetting delivery limits", () => {
    const s0 = store();
    offer(s0, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const cols = [column("L", D_COORDS, s0, [])];
    const steps = [step("probe", [0], KD(), "body"), step("strict", [0], KD(), "body")];
    assert.throws(() => runSequence(null, cols, steps, new DemandsWork(), null, { joint: { ...LIMITS, octets: 1_268 }, useOctets: 16_777_216 }), ExecutionLimit);
  });

  test("fault: skipping the logical charge for hits", () => {
    const s0 = store();
    offer(s0, QD, { o: O, z: C, pin: sha(O) }, H, [A]);
    const cols = [column("L", D_COORDS, s0, [])];
    const steps = [step("probe", [0], KD(), "body"), step("probe", [0], KD(), "body")];
    assert.throws(() => runSequence(null, cols, steps, new DemandsWork(), null, { joint: LIMITS, useOctets: 177 }), ExecutionLimit);
  });

  test("fault: reading candidates before owning the response", () => {
    const f = lab12();
    const L = f.columns[0]!;
    const cols = [{
      ...L,
      answer: (q: Request) => {
        const answer = L.answer!;
        const r = answer(q);
        const buf = r.response === null ? null : new Uint8Array(r.response);
        return { response: buf, get candidates() { buf?.fill(0); return r.candidates; } };
      },
    }, f.columns[1]!];
    assert.equal(verdict(acquireSequence(null, cols, ops("H"))), "passed");
  });
});
