// Slice 3.26 (docs/alg2/3-26-whole.md): who cited this assertion? One authorized whole discovery
// (spec/alg2/08-discovery.md §§1–2, 5 and 7, discovery §§1, 2, 7 and 8, coverage §§6–12).
//
// Every request, body, typed response, receipt, observation, proof and expected Set below is
// assembled by the hand encoder and signer of ./hand.ts, or transcribed from the withdrawal file
// by hand. Each published length and hash of discovery §8 is checked against hand bytes before the
// witness sees anything. Visit orders, demand numbers, contributions, misses, call counts and
// delivered octets are derived by hand from the §8 tables and chapter 08 §2, in the comments beside
// each check. Each callback is keyed: it accepts exactly the listed inputs, throws on anything
// else, records its route and exact argument, and stops any faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import {
  discover, discoveryContributors, discoveryDemand, discoveryMisses, discoveryValue, discoveryVisit, inspectDiscovery,
  isDiscovery, type Discovery, type DiscoveryResult,
} from "../src/discover.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import {
  buildPointerUnion, citingRefs, decodeValue, incomingRefKeys, reachedRefs, setSize,
  checkExpression, checkOperation, encodeValue, ExpressionWork, inspectValue, makeValue, runExpression, runOperation, type Value,
  ValueWork, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, hex, INCOMING_T, J, K, M, m, ma, mb, N, n, OBSERVATION, observation, pointer,
  POINTER_T, qHex, rec, receipt, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
/** A standalone Set(Pointer) with its rows already in Pointer order. */
const pointerSet = (rows: readonly string[]) => HEAD + ar("0d", POINTER_T) + ar(...rows);
/** A standalone Set({ref Ref}) with its Refs already in value order. */
const refSet = (refs: readonly string[]) => HEAD + ar("0d", rec(["ref", "06"])) + ar(...refs.map((r) => ar(bs(r))));
const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const neg = (t: string) => roleKey("negates", t);
const NEG_EMPTY = response(RT, POINTER_T, []);
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);
const P_N = pointer(null, 0, n, "negates", tg.ref(mb));
const P_M = pointer(null, 0, m, "negates", tg.ref(n));

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

/** The finite callback guard: no test here makes more than this many calls. */
const GUARD = 400;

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
  const guard = () => { if (log.length >= GUARD) throw new Error("the callback guard stopped a traversal"); };
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      guard();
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
      guard();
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
      guard();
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
/** Offer q with fresh stipulated evidence for resp. */
const offerFresh = (s: Store, q: string, resp: string, candidates: Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
/** The delivered octets of one offered demand: q, both evidence bodies, their proofs, the response and candidates. */
const delivered = (q: string, resp: string, candidates: readonly Uint8Array[] = [], token = "01", qual = "01") => {
  const st = stipulated(q, resp, token, qual);
  return unhex(q).length + st.o.length + author(st.o).length + st.z.length + author(st.z).length + unhex(resp).length +
    candidates.reduce((x, c) => x + c.length, 0);
};

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const SEEDS_T: ValueType = T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] });
const ROLES_T: ValueType = T_SET({ kind: "record", fields: [["role", { kind: "text" }]] });
/** A checked Set({ref Ref}), built on its own meter. */
function seedsOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture seeds");
  return r.value;
}
/** A checked Set({role Text}), built on its own meter. */
function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);

function ok(r: DiscoveryResult): Discovery {
  assert.ok(r.ok, `expected a discovery, got ${r.ok ? "" : r.reason}`);
  assert.ok(isDiscovery(r.run));
  return r.run;
}
const reason = (r: DiscoveryResult) => (r.ok ? "passed" : r.reason);

/** Everything a reader recovers from a run, by direct access. */
function summary(run: Discovery) {
  const f = inspectDiscovery(run);
  return {
    bytes: bytesOf(f.value),
    reached: bytesOf(f.reached),
    visits: Array.from({ length: f.visits }, (_, i) => hex(discoveryVisit(run, i))),
    groups: Array.from({ length: f.rows }, (_, r) => discoveryContributors(run, r).map((x) => [x.demand, x.row])),
    misses: discoveryMisses(run),
  };
}
/** The q of every demand in visit order. */
const questionsOf = (run: Discovery) => {
  const d = inspectDiscovery(run).demands;
  return Array.from({ length: demandCount(d) }, (_, p) => hex(encodeRequest(demandAt(d, p).request)));
};

// ---------------------------------------------------------------------------------------------
// §8 From one withdrawal to the next: seed b alone, role negates, slot M,A

/** Coverage §6 questions on M (source 4d) or A (source 41) at a revision. */
const qW = (c: "M" | "A", t: string, rev: string) => qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t));
const FILE = withdrawalEvidence();

/** Question i of coverage §6 at Withdraw, with the file's bodies and proofs and stipulated pins. */
function offerFile(s: Store, q: string, resp: string | null, candidates: Uint8Array[], answer: string) {
  const st = stipulated(q, answer);
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  offer(s, q, { o: fo, z: fz, pin: st.pin }, resp, candidates, { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}
// The Withdraw questions in demand order: visit b (M 13, A 16), then visit n (M 14, A 17).
const Q13 = qW("M", mb, "02");
const Q16 = qW("A", mb, "01");
const Q14 = qW("M", n, "02");
const Q17 = qW("A", n, "01");

type Snapshot = "start" | "withdraw" | "restore" | "copy";
/**
 * The stores of one snapshot. Start: M and A both at revision 01, before n, every answer empty
 * (questions at b only). Withdraw: the file, M at revision 02. Restore: A at revision 02 with m.
 * Copy: A at revision 03 with n and m.
 */
function snapshot(at: Snapshot, vary: (s: { M: Store; A: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  const mrev = at === "start" ? "01" : "02";
  const arev = at === "restore" ? "02" : at === "copy" ? "03" : "01";
  if (at === "start") {
    offerFresh(S.M, qW("M", mb, "01"), NEG_EMPTY);
    offerFresh(S.A, Q16, NEG_EMPTY);
  } else if (at === "withdraw") {
    offerFile(S.M, Q13, ONLY_N, [N], ONLY_N);
    offerFile(S.A, Q16, NEG_EMPTY, [], NEG_EMPTY);
    offerFile(S.M, Q14, NEG_EMPTY, [], NEG_EMPTY);
    offerFile(S.A, Q17, NEG_EMPTY, [], NEG_EMPTY);
  } else {
    offerFile(S.M, Q13, ONLY_N, [N], ONLY_N);
    offerFile(S.M, Q14, NEG_EMPTY, [], NEG_EMPTY);
    offerFresh(S.M, qW("M", m, "02"), NEG_EMPTY);
    if (at === "copy") offerFresh(S.A, qW("A", mb, arev), ONLY_N, [N]);
    else offerFresh(S.A, qW("A", mb, arev), NEG_EMPTY);
    offerFresh(S.A, qW("A", n, arev), ONLY_D, [M]);
    offerFresh(S.A, qW("A", m, arev), NEG_EMPTY);
  }
  vary(S);
  const cols = { M: column("M", coords("4d", mrev), S.M, log), A: column("A", coords("41", arev), S.A, log) };
  return { log, S, MA: [cols.M, cols.A], AM: [cols.A, cols.M] };
}

const TABLE8: [string, string, number, string][] = [
  ["Empty Pointer result", pointerSet([]), 80, "09f7c2fb4df397432aa7828d038a354e19f8c4bbcccc16c848e7e99615f25c1a"],
  ["Withdraw result", pointerSet([P_N]), 163, "dcfa44412ca28356d55074df80782561e6b5e8b7f4e11606fd93ef87dcecf748"],
  // m precedes n by Ref: both have context None and position 0.
  ["Restore and Copy result", pointerSet([P_M, P_N]), 246, "fb6e757b141d0cfcb0feaabb4d559ac459ca312a407df9970f0ac8b08e11f98c"],
  // Reached in value order, by Ref octets: m (0d…) precedes b (b6…), which precedes n (ed…).
  ["Reached at Withdraw", refSet([mb, n]), 111, "f52553f0750c0a820bb9fff197af2fe8baa82a3a0c343f46a2b5c51bad47b236"],
  ["Reached at Restore and Copy", refSet([m, mb, n]), 146, "a3aadfcec3af7a8853996f3c6ff91509c764c6a5780998efeea9be78aa6aec23"],
  ["Withdraw questions", [Q13, Q16, Q14, Q17].join(""), 452, "371ab230ac7eb5346a0fd629fd576c52b67f37f1f5c355c8c51d34b8ffd77260"],
  ["Withdraw pins", [Q13, Q16, Q14, Q17].map((q) => stipulated(q, q === Q13 ? ONLY_N : NEG_EMPTY).pin).join(""), 128,
    "b1250cc9aa4a0bb2801c3db079c8ac1c7f47d94afa5c0809c53b0ad61ddb508c"],
  ["Restore questions", [Q13, qW("A", mb, "02"), Q14, qW("A", n, "02"), qW("M", m, "02"), qW("A", m, "02")].join(""), 678,
    "2ceae41ed8156fe32ebe765a3a426639bcdd83af4530dc21c1d9f25c8aa486ef"],
  ["Restore pins", [[Q13, ONLY_N], [qW("A", mb, "02"), NEG_EMPTY], [Q14, NEG_EMPTY], [qW("A", n, "02"), ONLY_D], [qW("M", m, "02"), NEG_EMPTY],
    [qW("A", m, "02"), NEG_EMPTY]].map(([q, r]) => stipulated(q!, r!).pin).join(""), 192,
    "601cfbea2828c91af82877634d1ebd5bfb9de912cc986f005b6a1858ff595293"],
];
const published = (name: string) => clean(TABLE8.find((x) => x[0] === name)![1]);

describe("discovery §8 lengths and hashes, by hand", () => {
  test("every item of the withdrawal table, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE8) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    // The Pointer order of the Restore result: equal context and position, so Ref order.
    assert.ok(m < n, "m precedes n by Ref");
    assert.ok(m < mb && mb < n, "m precedes b, which precedes n, by Ref");
  });
  test("the withdrawal file holds the stipulated bodies and author proofs of the four questions", () => {
    for (const q of [Q13, Q16, Q14, Q17]) {
      const st = stipulated(q, q === Q13 ? ONLY_N : NEG_EMPTY);
      assert.equal(hex(FILE.observations.get(clean(q))!), hex(st.o));
      assert.equal(hex(FILE.receipts.get(sha(st.z))!), hex(st.z));
      assert.equal(hex(FILE.proofs.get(st.pin)!), hex(author(st.o)));
    }
  });
});

describe("discovery §8 from one withdrawal to the next", () => {
  test("Withdraw: visits b,n; n at 0 from (0,0); misses 1,2,3; four pins, answers, decodes; eight lookups; 4,750 octets", () => {
    const w = snapshot("withdraw");
    const meter = new DemandsWork();
    const run = ok(discover(seedsOf(mb), rolesOf("negates"), null, w.MA, meter));
    assert.deepEqual(summary(run), {
      bytes: published("Withdraw result"), reached: published("Reached at Withdraw"), visits: [mb, n], groups: [[[0, 0]]], misses: [1, 2, 3],
    });
    assert.equal(questionsOf(run).join(""), published("Withdraw questions"));
    // The calls: per visit all pins, then all answers, then each position's two lookups.
    const rq = [[Q13, "M"], [Q16, "A"], [Q14, "M"], [Q17, "A"]] as const;
    assert.deepEqual(w.log.map((c) => [c.route, c.kind]), [0, 1].flatMap((v) => [
      [rq[2 * v]![1], "pins"], [rq[2 * v + 1]![1], "pins"], [rq[2 * v]![1], "answer"], [rq[2 * v + 1]![1], "answer"],
      [rq[2 * v]![1], "lookup"], [rq[2 * v]![1], "lookup"], [rq[2 * v + 1]![1], "lookup"], [rq[2 * v + 1]![1], "lookup"],
    ]));
    assert.deepEqual(calls(w.log, "pins").map((c) => c.arg), rq.map(([q]) => clean(q)));
    assert.deepEqual(calls(w.log, "answer").map((c) => c.arg), rq.map(([q]) => clean(q)));
    assert.deepEqual(calls(w.log, "lookup").map((c) => c.arg),
      rq.flatMap(([q]) => { const st = stipulated(q, q === Q13 ? ONLY_N : NEG_EMPTY); return [st.pin, sha(st.z)]; }));
    assert.equal(calls(w.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published("Withdraw pins"));
    // By hand: four q of 113, four sets of evidence of 899, three empty responses of 114, 243 and N.
    const octets = delivered(Q13, ONLY_N, [N]) + delivered(Q16, NEG_EMPTY) + delivered(Q14, NEG_EMPTY) + delivered(Q17, NEG_EMPTY);
    assert.equal(octets, 4 * 113 + 4 * 899 + 3 * 114 + 243 + 117);
    assert.equal(octets, 4_750);
    assert.deepEqual([meter.discover.pins, meter.discover.answers, meter.lookups, meter.verifications, meter.response.responseDecodes],
      [4, 4, 8, 8, 4]);
    assert.deepEqual([meter.octets, meter.demands, meter.discover.visits, meter.discover.received, meter.discover.rowChecks], [4_750, 4, 2, 1, 1]);
    // Each pair leads through its demand to q, evidence and the exact pointer.
    const e = demandAt(inspectDiscovery(run).demands, 0);
    assert.ok(e.mode === "strict");
    assert.equal(hex(encodeRequest(e.request)), clean(Q13));
    const ev = rowEvidence(e.response, 0);
    assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [n, hex(N), 0]);
    assert.deepEqual(discoveryDemand(run, 1, 0, 1), { demand: 3, rows: 0 });
  });

  test("Start: b alone, both misses; reversed slot at Withdraw; Restore and Copy in both slot orders", () => {
    const start = snapshot("start");
    const meter = new DemandsWork();
    const startRun = ok(discover(seedsOf(mb), rolesOf("negates"), null, start.MA, meter));
    assert.deepEqual(summary(startRun), {
      bytes: published("Empty Pointer result"), reached: bytesOf(seedsOf(mb)), visits: [mb], groups: [], misses: [0, 1],
    });
    // At Start M and A both have revision 01 (discovery §11): M's question at b is not Withdraw's 13.
    const startQuestions = [qW("M", mb, "01"), qW("A", mb, "01")].map(clean);
    assert.deepEqual(questionsOf(startRun), startQuestions);
    assert.notEqual(startQuestions[0], clean(Q13));
    assert.deepEqual([startQuestions.join("").length / 2, sha(startQuestions.join(""))],
      [226, "1b24f34b0d1e5fb0662266da702bf945b7e992828bb039a6d3af57db18136436"]);
    // Two q, two evidence sets and two empty responses.
    assert.equal(meter.octets, delivered(qW("M", mb, "01"), NEG_EMPTY) + delivered(Q16, NEG_EMPTY));
    assert.equal(meter.octets, 2_252);

    // Withdraw reversed: A then M at each visit. N now comes from demand 1; misses 0,2,3.
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").AM))), {
      bytes: published("Withdraw result"), reached: published("Reached at Withdraw"), visits: [mb, n], groups: [[[1, 0]]], misses: [0, 2, 3],
    });

    // Restore: visits b,n,m. m at 0 from A at n (3,0); n at 0 from M at b (0,0); misses 1,2,4,5.
    const r = snapshot("restore");
    const rm = new DemandsWork();
    const restore = ok(discover(seedsOf(mb), rolesOf("negates"), null, r.MA, rm));
    assert.deepEqual(summary(restore), {
      bytes: published("Restore and Copy result"), reached: published("Reached at Restore and Copy"), visits: [mb, n, m],
      groups: [[[3, 0]], [[0, 0]]], misses: [1, 2, 4, 5],
    });
    assert.equal(questionsOf(restore).join(""), published("Restore questions"));
    assert.equal(calls(r.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published("Restore pins"));
    // The two questions at m have no counterpart at Withdraw; A's at b and n change with its revision.
    const atM = questionsOf(restore).slice(4);
    for (const q of atM) assert.ok(![Q13, Q16, Q14, Q17].map(clean).includes(q));
    assert.ok(!questionsOf(restore).includes(clean(Q16)) && !questionsOf(restore).includes(clean(Q17)));
    const restoreOctets = delivered(Q13, ONLY_N, [N]) + delivered(qW("A", mb, "02"), NEG_EMPTY) + delivered(Q14, NEG_EMPTY) +
      delivered(qW("A", n, "02"), ONLY_D, [M]) + delivered(qW("M", m, "02"), NEG_EMPTY) + delivered(qW("A", m, "02"), NEG_EMPTY);
    assert.deepEqual([restoreOctets, rm.octets], [7_248, 7_248]);
    // The Restore pair at m leads to A's question at n and m's pointer 0.
    const e3 = demandAt(inspectDiscovery(restore).demands, 3);
    assert.ok(e3.mode === "strict");
    assert.deepEqual([hex(encodeRequest(e3.request)), hex(rowEvidence(e3.response, 0).ref), rowEvidence(e3.response, 0).position],
      [clean(qW("A", n, "02")), m, 0]);

    // Copy: N twice, from M and A at b; misses 2,4,5. 7,494 octets: the nonempty A answer at b and N.
    const c = snapshot("copy");
    const cm = new DemandsWork();
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, c.MA, cm))), {
      bytes: published("Restore and Copy result"), reached: published("Reached at Restore and Copy"), visits: [mb, n, m],
      groups: [[[3, 0]], [[0, 0], [1, 0]]], misses: [2, 4, 5],
    });
    assert.equal(cm.octets, restoreOctets - unhex(NEG_EMPTY).length + unhex(ONLY_N).length + N.length);
    assert.equal(cm.octets, 7_494);
    // Copy reversed: A at b (0,0) and M at b (1,0) for n; A at n (2,0) for m; misses 3,4,5.
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("copy").AM))).groups, [[[2, 0]], [[0, 0], [1, 0]]]);
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("copy").AM))).misses, [3, 4, 5]);
  });

  test("losses: either response at m, question 17's response, or A's witness n at Copy each refuse incomplete", () => {
    const seeds = () => seedsOf(mb);
    const roles = () => rolesOf("negates");
    for (const at of ["M", "A"] as const) {
      const r = snapshot("restore", (s) => { s[at].answers.set(clean(qW(at, m, "02")), () => ({ response: null, candidates: [] })); });
      assert.equal(reason(discover(seeds(), roles(), null, r.MA)), "incomplete", `drop ${at} at m`);
      // Both final misses were still asked: three visits, six answers.
      assert.equal(calls(r.log, "answer").length, 6);
    }
    const w = snapshot("withdraw", (s) => { s.A.answers.set(clean(Q17), () => ({ response: null, candidates: [] })); });
    assert.equal(reason(discover(seeds(), roles(), null, w.MA)), "incomplete");
    // Copy: A's nonempty response at b without its witness n fails individually; M's equal row cannot repair it.
    const c = snapshot("copy", (s) => { s.A.answers.set(clean(qW("A", mb, "03")), () => ({ response: unhex(ONLY_N), candidates: [] })); });
    assert.equal(reason(discover(seeds(), roles(), null, c.MA)), "incomplete");
    // An unused m beside the committed empty answer at 17 adds no edge: the Withdraw result, two visits.
    const u = snapshot("withdraw", (s) => { s.A.answers.set(clean(Q17), () => ({ response: unhex(NEG_EMPTY), candidates: [M] })); });
    const run = ok(discover(seeds(), roles(), null, u.MA));
    assert.deepEqual(summary(run).visits, [mb, n]);
    assert.equal(summary(run).bytes, published("Withdraw result"));
  });

  test("A's qualification 2 at n with fresh evidence: each answer passes, together incomplete; qualification 1 restores success", () => {
    const w = snapshot("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02"));
    assert.equal(reason(discover(seedsOf(mb), rolesOf("negates"), null, w.MA)), "incomplete");
    // Every individual answer still passes: all four positions were asked and decided.
    assert.deepEqual([calls(w.log, "pins").length, calls(w.log, "answer").length, calls(w.log, "lookup").length], [4, 4, 8]);
    // Each visit alone passes: seed n alone, with A at qualification 2 throughout.
    const alone = snapshot("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02"));
    assert.equal(reason(discover(seedsOf(n), rolesOf("negates"), null, alone.MA)), "passed");
    const back = snapshot("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "01"));
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, back.MA))).misses, [1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------------------------
// §8 Two roles and two paths: seed f; L holds a,c; R holds a,b,d; roles quotes before uses

const LS: Record<string, BodySpec> = {};
LS.f = { pointers: [["finding", tg.text("result"), null]] };
const F = unhex(bodyHex(LS.f));
const f = sha(F);
LS.a = { pointers: [["uses", tg.ref(f), null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
const Aa = unhex(bodyHex(LS.a));
const a = sha(Aa);
LS.b = { pointers: [["quotes", tg.ref(f), null]] };
const Bb = unhex(bodyHex(LS.b));
const b = sha(Bb);
LS.c = { pointers: [["uses", tg.ref(a), null], ["uses", tg.ref(b), null]] };
const Cc = unhex(bodyHex(LS.c));
const c = sha(Cc);
LS.d = { pointers: [["uses", tg.ref(c), null]] };
const Dd = unhex(bodyHex(LS.d));
const d = sha(Dd);

/** The question of component L (ASCII 4c) or R (52) at a role and target; revision and boundary 01. */
const qLR = (comp: "L" | "R", role: string, t: string) =>
  qHex(comp === "L" ? "4c" : "52", "01", "01", null, "incoming", RT, roleKey(role, t));
/** A Pointer row at (role, Ref(t)) from the body named ref at position pos, context optional. */
const hit = (role: string, t: string, ref: string, pos: number, ctx: string | null = null) =>
  row(roleKey(role, t), pointer(ctx, pos, ref, role, tg.ref(t)));
const BODY: Record<string, Uint8Array> = { f: F, a: Aa, b: Bb, c: Cc, d: Dd };
const REF: Record<string, string> = { f, a, b, c, d };

// The twenty demands by hand, visit f,a,b,c,d; quotes then uses; L then R. Each entry: the rows in
// Pointer order (context None first, then position, then Ref) and the supporting bodies, once each.
interface Demand2 { readonly comp: "L" | "R"; readonly role: string; readonly t: string; readonly rows: string[]; readonly bodies: Uint8Array[] }
const TWENTY: Demand2[] = [];
for (const at of ["f", "a", "b", "c", "d"]) for (const role of ["quotes", "uses"]) for (const comp of ["L", "R"] as const) {
  TWENTY.push({ comp, role, t: REF[at]!, rows: [], bodies: [] });
}
const set2 = (p: number, rows: string[], bodies: string[]) => { TWENTY[p] = { ...TWENTY[p]!, rows, bodies: bodies.map((x) => BODY[x]!) }; };
set2(0, [hit("quotes", f, a, 2, "c")], ["a"]); // L quotes f: a at 2 (context "c")
set2(1, [hit("quotes", f, b, 0), hit("quotes", f, a, 2, "c")], ["b", "a"]); // R: b at 0 (None) before a at 2 (Some)
set2(2, [hit("uses", f, a, 0), hit("uses", f, a, 1)], ["a"]); // L uses f: a at 0 and 1; the Occurrence at 3 never matches
set2(3, [hit("uses", f, a, 0), hit("uses", f, a, 1)], ["a"]);
set2(6, [hit("uses", a, c, 0)], ["c"]); // L uses a: c at 0
set2(10, [hit("uses", b, c, 1)], ["c"]); // L uses b: c at 1
set2(15, [hit("uses", c, d, 0)], ["d"]); // R uses c: d at 0
const resp2 = (x: Demand2) => response(RT, POINTER_T, x.rows);

function twoPaths(order: "LR" | "RL" = "LR", vary: (s: { L: Store; R: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { L: store(), R: store() };
  for (const x of TWENTY) offerFresh(S[x.comp], qLR(x.comp, x.role, x.t), resp2(x), x.bodies);
  vary(S);
  const L = column("L", coords("4c", "01"), S.L, log);
  const R = column("R", coords("52", "01"), S.R, log);
  return { log, S, slot: order === "LR" ? [L, R] : [R, L] };
}
const P2 = {
  b0: pointer(null, 0, b, "quotes", tg.ref(f)), d0: pointer(null, 0, d, "uses", tg.ref(c)),
  a0: pointer(null, 0, a, "uses", tg.ref(f)), c0: pointer(null, 0, c, "uses", tg.ref(a)),
  a1: pointer(null, 1, a, "uses", tg.ref(f)), c1: pointer(null, 1, c, "uses", tg.ref(b)),
  a2: pointer("c", 2, a, "quotes", tg.ref(f)),
};
const TABLE2: [string, string, number, string][] = [
  ["f", hex(F), 90, f], ["a", hex(Aa), 247, a], ["b", hex(Bb), 116, b], ["c", hex(Cc), 157, c], ["d", hex(Dd), 114, d],
  ["Questions", TWENTY.map((x) => qLR(x.comp, x.role, x.t)).join(""), 2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  ["Pins", TWENTY.map((x) => stipulated(qLR(x.comp, x.role, x.t), resp2(x)).pin).join(""), 640, "40d10d352b6ecf83da77b320838e411cfc2840557c88dad594a572df4c3a5f18"],
  ["Responses", TWENTY.map(resp2).join(""), 3_526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
  // Reached in value order by Ref octets: f (21…), b (57…), d (66…), a (6f…), c (bb…).
  ["Reached", refSet([f, b, d, a, c]), 216, "4b2319215952b13d58a86e537f31d2b8524ce12683095982097f918da40edbe7"],
  // Context None first; then position; then Ref: b,d,a,c at 0; a,c at 1; then a at 2 with Some("c").
  ["Result", pointerSet([P2.b0, P2.d0, P2.a0, P2.c0, P2.a1, P2.c1, P2.a2]), 646, "ac8028136c9ffff195273c8b0be7bd3257a1f374507e914471acc9027b7659e3"],
  ["Result with uses alone", pointerSet([P2.d0, P2.a0, P2.c0, P2.a1]), 400, "0def57899e161a26aef1bcb9e1960f57f380e4737bf31a489ff91407e606ef78"],
];
const published2 = (name: string) => clean(TABLE2.find((x) => x[0] === name)![1]);
// The contributions of the published table, in result order.
const GROUPS2 = [[[1, 0]], [[15, 0]], [[2, 0], [3, 0]], [[6, 0]], [[2, 1], [3, 1]], [[10, 0]], [[0, 0], [1, 1]]];

describe("discovery §8 two roles and two paths", () => {
  test("every body, question, pin, response and result of the table, by hand", () => {
    for (const [name, h, octets, digest] of TABLE2) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.ok(f < b && b < d && d < a && a < c, "the Ref order of the reached Set");
  });

  test("five visits, twenty demands, forty lookups, 25,178 octets, ten received rows, seven rows, 52 nodes, thirteen misses", () => {
    const w = twoPaths();
    const meter = new DemandsWork();
    const run = ok(discover(seedsOf(f), rolesOf("uses", "quotes"), null, w.slot, meter));
    const misses = TWENTY.map((x, p) => (x.rows.length === 0 ? p : -1)).filter((p) => p >= 0);
    assert.equal(misses.length, 13);
    assert.deepEqual(summary(run), {
      bytes: published2("Result"), reached: published2("Reached"), visits: [f, a, b, c, d], groups: GROUPS2, misses,
    });
    assert.equal(questionsOf(run).join(""), published2("Questions"));
    assert.equal(calls(w.log, "lookup").map((x) => x.arg).filter((_, i) => i % 2 === 0).join(""), published2("Pins"));
    const octets = TWENTY.reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), resp2(y), y.bodies), 0);
    assert.equal(octets, 25_178);
    assert.deepEqual([meter.discover.visits, meter.demands, meter.lookups, meter.verifications, meter.octets], [5, 20, 40, 40, 25_178]);
    assert.deepEqual([meter.discover.received, meter.discover.rows, meter.discover.nodes, meter.discover.misses, meter.discover.contributors],
      [10, 7, 52, 13, 10]);
    // 9 + 6u + h with u = 7 and only a at 2 carrying context Some.
    assert.equal(9 + 6 * 7 + 1, 52);
    // Each component gets just two questions at c: demands 12 to 15.
    assert.deepEqual(calls(w.log, "pins").slice(12, 16).map((x) => [x.route, x.arg]),
      [["L", clean(qLR("L", "quotes", c))], ["R", clean(qLR("R", "quotes", c))], ["L", clean(qLR("L", "uses", c))], ["R", clean(qLR("R", "uses", c))]]);
    // Both paths into c: (6,0) from a and (10,0) from b, each leading to c's own pointer.
    for (const [p, pos, t] of [[6, 0, a], [10, 1, b]] as const) {
      const e = demandAt(inspectDiscovery(run).demands, p);
      assert.ok(e.mode === "strict");
      assert.deepEqual([hex(encodeRequest(e.request)), hex(rowEvidence(e.response, 0).ref), rowEvidence(e.response, 0).position],
        [clean(qLR("L", "uses", t)), c, pos]);
    }
    assert.deepEqual(discoveryDemand(run, 3, 1, 1), { demand: 15, rows: 1 });
    assert.equal(meter.discover.rowChecks, 1);
    // Every demand by (visit, role, component): its q, route and size, misses included.
    const ds = inspectDiscovery(run).demands;
    for (let i = 0; i < 5; i += 1) for (let j = 0; j < 2; j += 1) for (let k = 0; k < 2; k += 1) {
      const link = discoveryDemand(run, i, j, k);
      const x = TWENTY[link.demand]!;
      assert.equal(link.demand, (i * 2 + j) * 2 + k);
      assert.deepEqual([x.comp, x.role, x.t, link.rows], [["L", "R"][k], ["quotes", "uses"][j], [f, a, b, c, d][i], x.rows.length]);
      assert.equal(hex(encodeRequest(demandAt(ds, link.demand).request)), clean(qLR(x.comp, x.role, x.t)));
    }
  });

  test("the reversed slot visits f,b,a,c,d; every contributing pair leads to the same component and occurrence", () => {
    const routeOf = (run: Discovery, w: { slot: Column[] }) => (p: number) => {
      const e = demandAt(inspectDiscovery(run).demands, p);
      assert.ok(e.mode === "strict");
      return [inspectDiscovery(run).names[p % 2], hex(encodeRequest(e.request))];
    };
    const trace = (run: Discovery, w: { slot: Column[] }) => Array.from({ length: inspectDiscovery(run).rows }, (_, r) =>
      discoveryContributors(run, r).map(({ demand, row: x }) => {
        const e = demandAt(inspectDiscovery(run).demands, demand);
        assert.ok(e.mode === "strict");
        const ev = rowEvidence(e.response, x);
        return [...routeOf(run, w)(demand), hex(ev.ref), ev.position].join("/");
      }).sort());
    const lr = twoPaths("LR");
    const rl = twoPaths("RL");
    const one = ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, lr.slot));
    const two = ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, rl.slot));
    assert.deepEqual(summary(two).visits, [f, b, a, c, d]);
    assert.equal(summary(two).bytes, published2("Result"));
    assert.equal(summary(two).reached, published2("Reached"));
    assert.deepEqual(trace(two, rl), trace(one, lr));
    assert.deepEqual(inspectDiscovery(two).names, ["R", "L"]);
  });

  test("uses alone, the empty Text, zero roles and zero seeds", () => {
    const uses = twoPaths();
    const u = ok(discover(seedsOf(f), rolesOf("uses"), null, uses.slot));
    // Visits f,a,c,d; demands 0–1 at f, 2–3 at a, 4–5 at c, 6–7 at d. Seeing c's body as evidence cannot add b.
    assert.deepEqual(summary(u), {
      bytes: published2("Result with uses alone"), reached: bytesOf(seedsOf(f, a, c, d)), visits: [f, a, c, d],
      groups: [[[5, 0]], [[0, 0], [1, 0]], [[2, 0]], [[0, 1], [1, 1]]], misses: [3, 4, 6, 7],
    });
    // The empty Text: both components asked at f, both miss.
    const e = twoPaths("LR", (s) => {
      for (const comp of ["L", "R"] as const) offerFresh(s[comp], qLR(comp, "", f), NEG_EMPTY);
    });
    assert.deepEqual(summary(ok(discover(seedsOf(f), rolesOf(""), null, e.slot))), {
      bytes: published("Empty Pointer result"), reached: bytesOf(seedsOf(f)), visits: [f], groups: [], misses: [0, 1],
    });
    assert.deepEqual(calls(e.log, "pins").map((x) => x.arg), [clean(qLR("L", "", f)), clean(qLR("R", "", f))]);
    // Zero roles: f reached, nothing asked.
    const z = twoPaths();
    const zm = new DemandsWork();
    assert.deepEqual(summary(ok(discover(seedsOf(f), rolesOf(), null, z.slot, zm))), {
      bytes: published("Empty Pointer result"), reached: bytesOf(seedsOf(f)), visits: [], groups: [], misses: [],
    });
    // Zero seeds: nothing reached, nothing asked.
    assert.deepEqual(summary(ok(discover(seedsOf(), rolesOf("uses"), null, z.slot, zm))), {
      bytes: published("Empty Pointer result"), reached: bytesOf(seedsOf()), visits: [], groups: [], misses: [],
    });
    assert.deepEqual([z.log.length, zm.demands, zm.discover.rowChecks, zm.discover.columns], [0, 0, 0, 4]);
  });

  test("seed c too: the same answer, one visit per Ref, both c occurrences kept", () => {
    const w = twoPaths();
    const run = ok(discover(seedsOf(c, f), rolesOf("quotes", "uses"), null, w.slot));
    // Seeds in typed order f (21…) then c (bb…); then a, b from f and d from c.
    const s = summary(run);
    assert.deepEqual(s.visits, [f, c, a, b, d]);
    assert.equal(s.bytes, published2("Result"));
    assert.equal(s.reached, published2("Reached"));
    assert.equal(calls(w.log, "answer").length, 20);
    // The c rows still come from the visits of a (demand 2 × 4 + 2 = 10) and b (14).
    assert.deepEqual([s.groups[3], s.groups[5]], [[[10, 0]], [[14, 0]]]);
  });

  test("separately built operands and permuted, repeated deliveries give the same run", () => {
    const base = summary(ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths().slot)));
    // Repeated seeds and roles in another order collapse to equal Sets.
    const again = twoPaths("LR", (s) => {
      // Permute and repeat the candidates of the two-row responses at f.
      s.R.answers.set(clean(qLR("R", "quotes", f)), () => ({ response: unhex(resp2(TWENTY[1]!)), candidates: [Aa, Bb, Aa] }));
      s.L.answers.set(clean(qLR("L", "uses", f)), () => ({ response: unhex(resp2(TWENTY[2]!)), candidates: [Aa, Aa] }));
    });
    assert.deepEqual(summary(ok(discover(seedsOf(f, f), rolesOf("uses", "quotes", "uses"), null, again.slot))), base);
  });

  test("a landed projection reads the answer; the answer and one row wrapped cost as equal rebuilt values", () => {
    const ours = discoveryValue(ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths().slot)));
    const type = inspectValue(ours).type;
    const op = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["row"], "ref"]]]]], [["R", "relation", type]]);
    assert.ok(op.ok);
    const projected = runOperation(op.operation, [["R", ours]]);
    assert.ok(projected.ok);
    // The citing Refs b,d,a,c: the reached Set less the seed f, which no row cites.
    assert.equal(bytesOf(projected.run.result), clean(refSet([b, d, a, c])));
    const rebuilt = makeValue(type, inspectValue(ours).value);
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
    assert.equal(wrapped(ours), 1 + 1 + 52, "the record's type and payload, then the 52 nodes of the answer");
    const rowWrap = (v: Value) => {
      const o = checkOperation(["project", ["R"], ["record", [["x", ["row"]]]]], [["R", "relation", type]]);
      assert.ok(o.ok);
      const r = runOperation(o.operation, [["R", v]]);
      assert.ok(r.ok);
      return r.run.resultNodes;
    };
    assert.equal(rowWrap(ours), rowWrap(rebuilt.value));
  });
});

// ---------------------------------------------------------------------------------------------
// §8 A conflict behind an omission; §7 where exploration stops on failure

import { runDiscover } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";

// Two unequal bodies by K without times, one note pointer each with no context.
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
/** File both notes at one symbolic address in the identity comparison only. */
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
const outcome = (r: ReturnType<typeof runDiscover>) => r.outcome;
// Demand numbers by (visit, role, component) under L,R: (i × 2 + j) × 2 + k.
const AT = (visit: number, role: number, comp: number) => (visit * 2 + role) * 2 + comp;

describe("discovery §8 a conflict behind an omission, in both slot orders", () => {
  /** R's quotes request at d supplies both notes as unused candidates beside its committed empty answer. */
  const notesAtD = (s: { L: Store; R: Store }) => {
    s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
  };
  /** L's uses request about a: commit to and supply an empty response. c's body at b proves the omission. */
  const omitAtA = (s: { L: Store; R: Store }) => offerFresh(s.L, qLR("L", "uses", a), NEG_EMPTY);

  for (const order of ["LR", "RL"] as const) {
    test(`${order}: the omission at a still follows c, then d; with symbolic notes at d identity-conflict, with real Refs incomplete`, () => {
      const w = twoPaths(order, omitAtA);
      assert.equal(reason(discover(seedsOf(f), rolesOf("quotes", "uses"), null, w.slot)), "incomplete");
      // Exploration finished: all twenty demands asked, including both questions at d.
      assert.equal(calls(w.log, "answer").length, 20);
      for (const comp of ["L", "R"] as const) assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qLR(comp, "uses", d))));
      const sym = twoPaths(order, (s) => { omitAtA(s); notesAtD(s); });
      assert.equal(outcome(runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, sym.slot, new DemandsWork(), notesCollide)), "identity-conflict");
      const real = twoPaths(order, (s) => { omitAtA(s); notesAtD(s); });
      assert.equal(reason(discover(seedsOf(f), rolesOf("quotes", "uses"), null, real.slot)), "incomplete");
    });

    test(`${order}: a withheld response at a; the conflict is reached by way of b, also with one note at the failed request about a`, () => {
      const withheld = (s: { L: Store; R: Store }, cands: Uint8Array[] = [Cc]) =>
        s.L.answers.set(clean(qLR("L", "uses", a)), () => ({ response: null, candidates: cands }));
      const viaB = twoPaths(order, (s) => { withheld(s); notesAtD(s); });
      assert.equal(outcome(runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, viaB.slot, new DemandsWork(), notesCollide)), "identity-conflict");
      // Under real addresses the original refusal: the withheld response gives incomplete.
      assert.equal(reason(discover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths(order, (s) => { withheld(s); notesAtD(s); }).slot)), "incomplete");
      // One note only at the failed request about a, the other only at d.
      const split = twoPaths(order, (s) => {
        withheld(s, [Cc, NOTE1]);
        s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE2] }));
      });
      assert.equal(outcome(runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, split.slot, new DemandsWork(), notesCollide)), "identity-conflict");
      // Also withhold L's uses response at b: no valid row reaches c or d; neither receives a request.
      const cut = twoPaths(order, (s) => {
        withheld(s);
        s.L.answers.set(clean(qLR("L", "uses", b)), () => ({ response: null, candidates: [Cc] }));
        notesAtD(s);
      });
      assert.equal(outcome(runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, cut.slot, new DemandsWork(), notesCollide)), "incomplete");
      for (const t of [c, d]) assert.ok(!cut.log.some((x) => x.kind === "pins" && [qLR("L", "uses", t), qLR("R", "uses", t), qLR("L", "quotes", t), qLR("R", "quotes", t)].map(clean).includes(x.arg)));
      // c as an additional seed reaches the conflict again.
      const seeded = twoPaths(order, (s) => {
        withheld(s);
        s.L.answers.set(clean(qLR("L", "uses", b)), () => ({ response: null, candidates: [Cc] }));
        notesAtD(s);
      });
      assert.equal(outcome(runDiscover(seedsOf(f, c), rolesOf("quotes", "uses"), null, seeded.slot, new DemandsWork(), notesCollide)), "identity-conflict");
      const seededReal = twoPaths(order, (s) => {
        withheld(s);
        s.L.answers.set(clean(qLR("L", "uses", b)), () => ({ response: null, candidates: [Cc] }));
        notesAtD(s);
      });
      assert.equal(reason(discover(seedsOf(f, c), rolesOf("quotes", "uses"), null, seededReal.slot)), "incomplete");
    });

    test(`${order}: R's qualification changed at one early question; the inventory disagreement still lets the conflict at d win`, () => {
      const changed = (s: { L: Store; R: Store }) => offerFresh(s.R, qLR("R", "quotes", f), resp2(TWENTY[1]!), [Bb, Aa], "02", "02");
      const plain = twoPaths(order, changed);
      assert.equal(reason(discover(seedsOf(f), rolesOf("quotes", "uses"), null, plain.slot)), "incomplete");
      assert.equal(calls(plain.log, "answer").length, 20, "exploration finished");
      const sym = twoPaths(order, (s) => { changed(s); notesAtD(s); });
      assert.equal(outcome(runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, sym.slot, new DemandsWork(), notesCollide)), "identity-conflict");
    });
  }

  test("a symbolic run returns only its outcome, even when it passes", () => {
    const r = runDiscover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths().slot, new DemandsWork(), (x) => x);
    assert.deepEqual(Object.keys(r), ["outcome"]);
    assert.equal(r.outcome, "passed");
  });
});

// §7: S = A union B, D = {d7}; A returns n7 negating d7, B lacks a response for the same key.
const D7_SPEC: BodySpec = { pointers: [["finding", tg.text("d"), null]] };
const D7 = unhex(bodyHex(D7_SPEC));
const d7 = sha(D7);
const N7 = unhex(bodyHex({ pointers: [["negates", tg.ref(d7), null]] }));
const n7 = sha(N7);
const qAB = (comp: "A" | "B", t: string) => qHex(comp === "A" ? "41" : "42", "01", "01", null, "incoming", RT, neg(t));
const AT_D7 = response(RT, POINTER_T, [row(neg(d7), pointer(null, 0, n7, "negates", tg.ref(d7)))]);

function section7(vary: (s: { A: Store; B: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { A: store(), B: store() };
  offerFresh(S.A, qAB("A", d7), AT_D7, [N7]);
  offer(S.B, qAB("B", d7), stipulated(qAB("B", d7), NEG_EMPTY), null); // B's response is missing
  offerFresh(S.A, qAB("A", n7), NEG_EMPTY);
  offerFresh(S.B, qAB("B", n7), NEG_EMPTY);
  vary(S);
  return { log, AB: [column("A", coords("41", "01"), S.A, log), column("B", coords("42", "01"), S.B, log)],
    BA: [column("B", coords("42", "01"), S.B, log), column("A", coords("41", "01"), S.A, log)] };
}
/** A conflict at n7: the request at Ref(n7) in A supplies both notes. */
const conflictAtN7 = (s: { A: Store; B: Store }) =>
  s.A.answers.set(clean(qAB("A", n7)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));

describe("discovery §7 whole discovery through A when B fails", () => {
  for (const order of ["AB", "BA"] as const) {
    test(`${order}: incomplete; with a conflict at n identity-conflict; withholding A's route removes the deeper lookup`, () => {
      const plain = section7();
      assert.equal(reason(discover(seedsOf(d7), rolesOf("negates"), null, plain[order])), "incomplete");
      assert.ok(calls(plain.log, "answer").some((x) => x.arg === clean(qAB("A", n7))), "n is reached through A");
      const sym = section7(conflictAtN7);
      assert.equal(outcome(runDiscover(seedsOf(d7), rolesOf("negates"), null, sym[order], new DemandsWork(), notesCollide)), "identity-conflict");
      assert.equal(reason(discover(seedsOf(d7), rolesOf("negates"), null, section7(conflictAtN7)[order])), "incomplete");
      // Withhold A's response at d too: no valid route to n. The deeper lookup disappears.
      const none = section7((s) => {
        conflictAtN7(s);
        s.A.answers.set(clean(qAB("A", d7)), () => ({ response: null, candidates: [N7] }));
      });
      assert.equal(outcome(runDiscover(seedsOf(d7), rolesOf("negates"), null, none[order], new DemandsWork(), notesCollide)), "incomplete");
      assert.ok(!none.log.some((x) => x.arg === clean(qAB("A", n7)) || x.arg === clean(qAB("B", n7))));
    });

    test(`${order}: a wrong commitment or a missing author proof on A's route; the present candidate n never rescues it`, () => {
      // A commits to the empty answer but supplies n's row and n.
      const wrong = section7((s) => {
        conflictAtN7(s);
        offer(s.A, qAB("A", d7), stipulated(qAB("A", d7), NEG_EMPTY), AT_D7, [N7]);
      });
      assert.equal(outcome(runDiscover(seedsOf(d7), rolesOf("negates"), null, wrong[order], new DemandsWork(), notesCollide)), "incomplete");
      assert.ok(!wrong.log.some((x) => x.arg === clean(qAB("A", n7))));
      // The observation of A's coverage at d lacks its author proof.
      const unproved = section7((s) => {
        conflictAtN7(s);
        const st = stipulated(qAB("A", d7), AT_D7);
        offer(s.A, qAB("A", d7), st, AT_D7, [N7], { o: [] });
      });
      assert.equal(outcome(runDiscover(seedsOf(d7), rolesOf("negates"), null, unproved[order], new DemandsWork(), notesCollide)), "incomplete");
      assert.ok(!unproved.log.some((x) => x.arg === clean(qAB("A", n7))));
    });
  }
});

// ---------------------------------------------------------------------------------------------
// §§1–2 whole cases before any standing filter; the symbolic cycle; a signed chain

import { walkLinks } from "../src/internal/discover.ts";

/** One component W (source 57) holding every body of a case; one strict answer per listed question. */
function oneStore(bodies: Record<string, BodySpec>, role: string, targets: readonly string[], vary: (s: Store) => void = () => {}) {
  const log: Call[] = [];
  const S = store();
  const built = Object.fromEntries(Object.entries(bodies).map(([k, spec]) => [k, unhex(bodyHex(spec))]));
  for (const t of targets) {
    // The rows at (role, Ref(t)): every pointer with that role and target, None before Some, then position, then Ref.
    const hits: { ref: string; pos: number; ctx: string | null; body: Uint8Array }[] = [];
    for (const [, body] of Object.entries(built)) {
      const spec = bodies[Object.keys(built).find((k) => built[k] === body)!]!;
      spec.pointers.forEach(([r, tgt, ctx], pos) => { if (r === role && clean(tgt) === clean(tg.ref(t))) hits.push({ ref: sha(body), pos, ctx, body }); });
    }
    hits.sort((x, y) => (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1) : x.pos - y.pos || (x.ref < y.ref ? -1 : 1));
    const q = qHex("57", "01", "01", null, "incoming", RT, roleKey(role, t));
    const resp = response(RT, POINTER_T, hits.map((h) => row(roleKey(role, t), pointer(h.ctx, h.pos, h.ref, role, tg.ref(t)))));
    offerFresh(S, q, resp, [...new Set(hits.map((h) => h.body))]);
  }
  vary(S);
  return { log, S, slot: [column("W", coords("57", "01"), S, log)], built, q: (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey(role, t)) };
}

describe("discovery §§1–2 whole cases", () => {
  test("§1: whole mode returns just (a,0); two incoming requests cover Ref(f) and Ref(a)", () => {
    const bodies: Record<string, BodySpec> = { f: { pointers: [["finding", tg.text("result"), null]] } };
    const f1 = sha(unhex(bodyHex(bodies.f!)));
    bodies.a = { pointers: [["uses", tg.ref(f1), null], ["inference", tg.text("narrow"), null]] };
    const a1 = sha(unhex(bodyHex(bodies.a)));
    bodies.g = { pointers: [["uses", tg.occ(a1, 1), null]] };
    const g1 = sha(unhex(bodyHex(bodies.g)));
    bodies.h = { pointers: [["uses", tg.ref(g1), null]] };
    bodies.j = { pointers: [["uses", tg.occ(a1, 9), null]] };
    const w = oneStore(bodies, "uses", [f1, a1]);
    const run = ok(discover(seedsOf(f1), rolesOf("uses"), null, w.slot));
    assert.deepEqual(summary(run), {
      bytes: clean(pointerSet([pointer(null, 0, a1, "uses", tg.ref(f1))])), reached: bytesOf(seedsOf(f1, a1)), visits: [f1, a1],
      groups: [[[0, 0]]], misses: [1],
    });
    assert.deepEqual(calls(w.log, "answer").map((x) => x.arg), [clean(w.q(f1)), clean(w.q(a1))]);
    // Nothing asks pointers, an Occurrence or the body of f: removing f's body changes nothing here.
    // Empty roles or empty seeds give no requests and no edges.
    const z = oneStore(bodies, "uses", [f1, a1]);
    assert.equal(summary(ok(discover(seedsOf(f1), rolesOf(), null, z.slot))).bytes, published("Empty Pointer result"));
    assert.equal(summary(ok(discover(seedsOf(), rolesOf("uses"), null, z.slot))).bytes, published("Empty Pointer result"));
    assert.equal(z.log.length, 0);
  });

  test("§2: five incoming keys, five occurrences, the empty lookup at d; omitting the lookup at c refuses", () => {
    const bodies: Record<string, BodySpec> = { f: { pointers: [["finding", tg.text("two"), null]] } };
    const f2 = sha(unhex(bodyHex(bodies.f!)));
    bodies.a = { pointers: [["uses", tg.ref(f2), null]] };
    bodies.b = { pointers: [["uses", tg.ref(f2), null], ["note", tg.text("b"), null]] };
    const a2 = sha(unhex(bodyHex(bodies.a)));
    const b2 = sha(unhex(bodyHex(bodies.b)));
    bodies.c = { pointers: [["uses", tg.ref(a2), null], ["uses", tg.ref(b2), null]] };
    const c2 = sha(unhex(bodyHex(bodies.c)));
    bodies.d = { pointers: [["uses", tg.ref(c2), null]] };
    const d2 = sha(unhex(bodyHex(bodies.d)));
    const all = [f2, a2, b2, c2, d2];
    const w = oneStore(bodies, "uses", all);
    const run = ok(discover(seedsOf(f2), rolesOf("uses"), null, w.slot));
    const f = inspectDiscovery(run);
    assert.deepEqual([f.visits, f.rows, f.contributions, discoveryMisses(run)], [5, 5, 5, [4]]);
    // The visit after f takes a and b in their row order: position 0 both, so Ref order.
    const [first, second] = [a2, b2].sort();
    assert.deepEqual(summary(run).visits, [f2, first, second, c2, d2]);
    assert.equal(hex(discoveryVisit(run, 4)), d2);
    // Omitting the raw incoming lookup at c refuses incomplete.
    const cut = oneStore(bodies, "uses", all, (s) => s.answers.set(clean(w.q(c2)), () => ({ response: null, candidates: [] })));
    assert.equal(reason(discover(seedsOf(f2), rolesOf("uses"), null, cut.slot)), "incomplete");
  });

  test("§2 symbolic cycle on the same queue: f uses d too; six occurrences on five keys; it terminates", () => {
    const links: Record<string, string[]> = { f: ["a", "b"], a: ["c"], b: ["c"], c: ["d"], d: ["f"] };
    const r = walkLinks(["f"], (x) => links[x]!, 16);
    assert.deepEqual(r.visits, ["f", "a", "b", "c", "d"]);
    assert.equal(r.occurrences.length, 6);
    // The closing occurrence back to the seed is kept.
    assert.deepEqual(r.occurrences.at(-1), ["d", "f"]);
    // A self-loop and a two-cycle terminate too.
    assert.deepEqual(walkLinks(["x"], () => ["x"], 4).visits, ["x"]);
    assert.deepEqual(walkLinks(["p"], (x) => (x === "p" ? ["q"] : ["p"]), 4), { visits: ["p", "q"], occurrences: [["p", "q"], ["q", "p"]] });
  });

  test("a signed chain of 32 hops: one visit per Ref including the last miss, one implied-row check, no lookup during inspection", () => {
    const bodies: Record<string, BodySpec> = { x0: { pointers: [["finding", tg.text("chain"), null]] } };
    const refs = [sha(unhex(bodyHex(bodies.x0!)))];
    for (let i = 1; i <= 32; i += 1) {
      bodies[`x${i}`] = { pointers: [["uses", tg.ref(refs[i - 1]!), null]] };
      refs.push(sha(unhex(bodyHex(bodies[`x${i}`]!))));
    }
    const w = oneStore(bodies, "uses", refs);
    const meter = new DemandsWork();
    const run = ok(discover(seedsOf(refs[0]!), rolesOf("uses"), null, w.slot, meter));
    assert.deepEqual(summary(run).visits, refs);
    assert.deepEqual([inspectDiscovery(run).rows, discoveryMisses(run), meter.discover.rowChecks, meter.discover.rowCheckEntries], [32, [32], 1, 33]);
    assert.equal(meter.discover.implied.positions, 33);
    const before = w.log.length;
    for (let r = 0; r < 32; r += 1) {
      const [x] = discoveryContributors(run, r);
      const e = demandAt(inspectDiscovery(run).demands, x!.demand);
      assert.ok(e.mode === "strict");
      rowEvidence(e.response, x!.row);
    }
    assert.equal(w.log.length, before);
    // 33 visits, one demand each; the result ordered by Ref (all at position 0, context None).
    assert.equal(inspectDiscovery(run).visits, 33);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: checks before any call out, host shapes, ownership and errors

describe("checks before any call out, host shapes and ownership", () => {
  const boom = new Error("touched");
  const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  const isType = (f: () => unknown, label: string) => assert.throws(f, (e) => e instanceof TypeError && e !== boom, label);

  test("forged operands take precedence over a forged meter", () => {
    const meter = {} as DemandsWork;
    assert.throws(() => discover({} as Value, {} as Value, null, [], meter), /seeds must be a checked Value/);
    assert.throws(() => discover(seedsOf(), {} as Value, null, [], meter), /roles must be a checked Value/);
  });

  test("direct discovery helpers reject a different key schema even on an empty response", () => {
    const m = new ValueWork();
    const dw = new DemandsWork().discover;
    const empty = decodeValue(unhex(pointerSet([])));
    const other = decodeValue(unhex(response(INCOMING_T.t, POINTER_T, [])));
    assert.ok(empty.ok && other.ok);
    assert.throws(() => citingRefs(other.value, m), TypeError);
    assert.throws(() => buildPointerUnion(empty.value, [other.value], m, dw), TypeError);
  });

  test("reached Refs reject a false length and inherited entries", () => {
    const m = new ValueWork();
    const dw = new DemandsWork().discover;
    const seeds = seedsOf(f);
    const bad = new Proxy([], { get: () => -1 });
    assert.throws(() => reachedRefs(seeds, bad, m, dw), TypeError);
    const hole = new Array<Uint8Array>(1);
    Object.setPrototypeOf(hole, [unhex(a)]);
    assert.throws(() => reachedRefs(seeds, hole, m, dw), TypeError);
  });

  test("direct incoming key construction checks the expanded size before mapping roles", () => {
    // Four type nodes, one Set payload and three nodes for each {role, target}.
    // 5 + 3 × 21,843 = 65,534. One more role gives 65,537.
    const names = Array.from({ length: 21_844 }, (_, i) => String(i).padStart(5, "0"));
    const m = new ValueWork();
    assert.equal(setSize(incomingRefKeys(rolesOf(...names.slice(1)), unhex(f), m)), 21_843);
    assert.throws(() => incomingRefKeys(rolesOf(...names), unhex(f), m), ExecutionLimit);
  });

  test("handles, meter and exact schemas fail before the slot is touched; the clock before the slot", () => {
    const slot = untouchable() as unknown as Column[];
    isType(() => discover({} as Value, rolesOf("uses"), null, slot), "forged seeds");
    isType(() => discover(seedsOf(), {} as Value, null, slot), "forged roles");
    isType(() => discover(seedsOf(), rolesOf(), null, slot, {} as DemandsWork), "forged meter");
    isType(() => discover(rolesOf("x"), rolesOf(), null, slot), "seeds of another schema");
    isType(() => discover(seedsOf(), seedsOf(), null, slot), "roles of another schema");
    isType(() => discover(seedsOf(), rolesOf(), 1 as unknown as bigint, slot), "a Number clock");
    isType(() => discover(seedsOf(), rolesOf(), null, {} as Column[]), "a slot that is no array");
  });

  test("every column is checked even for empty operands: zero columns, a bad last column, duplicate names, no answer function", () => {
    const good = (name: string) => column(name, coords("4c", "01"), store(), []);
    for (const [s, r] of [[seedsOf(), rolesOf()], [seedsOf(f), rolesOf()], [seedsOf(), rolesOf("uses")]] as const) {
      isType(() => discover(s, r, null, []), "zero columns");
      isType(() => discover(s, r, null, [good("L"), { ...good("R"), name: 7 } as unknown as Column]), "a bad last name");
      isType(() => discover(s, r, null, [good("L"), { ...good("R"), revision: "01" } as unknown as Column]), "a bad last revision");
      isType(() => discover(s, r, null, [good("L"), good("L")]), "duplicate names");
      const { answer: _drop, ...noAnswer } = good("R");
      isType(() => discover(s, r, null, [good("L"), noAnswer as Column]), "no answer function");
      isType(() => discover(s, r, null, [good("L"), , good("R")] as Column[]), "a hole");
    }
  });

  test("hostile getters: each column field is read once, in order, and a getter's own error propagates", () => {
    const reads: string[] = [];
    const base = column("L", coords("4c", "01"), store(), []);
    const counted = new Proxy(base, { get: (t, k, r) => { reads.push(String(k)); return Reflect.get(t, k, r); } });
    assert.ok(ok(discover(seedsOf(), rolesOf("uses"), null, [counted])));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"]);
    const thrower = new Proxy(base, { get: (t, k, r) => { if (k === "answer") throw boom; return Reflect.get(t, k, r); } });
    assert.throws(() => discover(seedsOf(), rolesOf(), null, [thrower]), (e) => e === boom);
  });

  test("distinct routes at equal coordinates: each name asks its own route at the same q", () => {
    const log: Call[] = [];
    const X = store();
    const Y = store();
    // Equal coordinates share one scope: both names must hold a's two rows, or 3.21 refuses.
    offerFresh(X, qLR("L", "uses", f), resp2(TWENTY[2]!), [Aa]);
    offerFresh(Y, qLR("L", "uses", f), resp2(TWENTY[2]!), [Aa]);
    for (const s of [X, Y]) for (const t of [a]) offerFresh(s, qLR("L", "uses", t), NEG_EMPTY);
    const run = ok(discover(seedsOf(f), rolesOf("uses"), null, [column("X", coords("4c", "01"), X, log), column("Y", coords("4c", "01"), Y, log)]));
    assert.deepEqual(calls(log, "answer").map((x) => [x.route, x.arg]),
      [["X", clean(qLR("L", "uses", f))], ["Y", clean(qLR("L", "uses", f))], ["X", clean(qLR("L", "uses", a))], ["Y", clean(qLR("L", "uses", a))]]);
    // Equal q, separate positions: each row lists both routes; each miss at a is its own.
    assert.deepEqual(summary(run).groups, [[[0, 0], [1, 0]], [[0, 1], [1, 1]]]);
    assert.deepEqual(summary(run).misses, [2, 3]);
    // The same mismatch at equal coordinates is caught across the scope: X empty, Y with a's rows.
    const log2: Call[] = [];
    const X2 = store();
    const Y2 = store();
    offerFresh(X2, qLR("L", "uses", f), NEG_EMPTY);
    offerFresh(Y2, qLR("L", "uses", f), resp2(TWENTY[2]!), [Aa]);
    for (const s of [X2, Y2]) offerFresh(s, qLR("L", "uses", a), NEG_EMPTY);
    assert.equal(reason(discover(seedsOf(f), rolesOf("uses"), null, [column("X", coords("4c", "01"), X2, log2), column("Y", coords("4c", "01"), Y2, log2)])), "incomplete");
  });

  test("a changed cutoff travels in every q of its column", () => {
    const cut = [[3, 5n, true]] as const;
    const log: Call[] = [];
    const S = store();
    const q = qHex("4c", "01", "01", null, "incoming", RT, roleKey("uses", f), [[3, 5, true]]);
    offerFresh(S, q, NEG_EMPTY);
    const run = ok(discover(seedsOf(f), rolesOf("uses"), null, [column("L", coords("4c", "01", "01", cut), S, log)]));
    assert.deepEqual(questionsOf(run), [clean(q)]);
    assert.notEqual(clean(q), clean(qLR("L", "uses", f)));
  });

  test("altered earlier replies, future routes and inspection copies cannot change the run", () => {
    const w = twoPaths();
    const resp = unhex(resp2(TWENTY[0]!));
    const cands: Uint8Array[] = [Aa.slice()];
    let n = 0;
    const slot = w.slot.slice();
    const S = w.S;
    S.L.answers.set(clean(qLR("L", "quotes", f)), () => ({ response: resp, candidates: cands }));
    // The first pin call of the next visit, after every reply at f is owned.
    const original = S.L.pins.get(clean(qLR("L", "quotes", a)))!;
    S.L.pins.set(clean(qLR("L", "quotes", a)), () => {
      n += 1;
      // Later callbacks: corrupt the earlier response and candidate buffers, and the slot and its columns.
      resp.fill(0);
      cands[0]!.fill(0);
      cands.push(NOTE1);
      slot.length = 0;
      (w.slot[0] as { source: Uint8Array }).source.fill(0);
      return original();
    });
    const run = ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, slot));
    assert.equal(n, 1);
    assert.equal(summary(run).bytes, published2("Result"));
    // Inspection copies: altering them changes nothing.
    const fields = inspectDiscovery(run);
    fields.names.push("Z");
    discoveryVisit(run, 0).fill(0);
    discoveryMisses(run).push(99);
    discoveryContributors(run, 0).length = 0;
    assert.deepEqual(inspectDiscovery(run).names, ["L", "R"]);
    assert.equal(summary(run).visits[0], f);
    assert.deepEqual(summary(run).groups, GROUPS2);
  });

  test("nested and repeated calls on one meter keep their own queue and limits; thrown errors propagate unchanged", () => {
    const meter = new DemandsWork();
    let inner: DiscoveryResult | null = null;
    const w = snapshot("withdraw");
    const outer = twoPaths("LR", (s) => {
      const original = s.L.pins.get(clean(qLR("L", "quotes", f)))!;
      s.L.pins.set(clean(qLR("L", "quotes", f)), () => {
        inner = discover(seedsOf(mb), rolesOf("negates"), null, w.MA, meter);
        return original();
      });
    });
    const run = ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, outer.slot, meter));
    assert.equal(summary(run).bytes, published2("Result"));
    assert.equal(summary(ok(inner!)).bytes, published("Withdraw result"));
    assert.deepEqual([meter.discover.calls, meter.discover.visits, meter.demands], [2, 7, 24]);
    // A repeated call on the spent meter keeps its charges and makes the same answer.
    assert.equal(summary(ok(discover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths().slot, meter))).bytes, published2("Result"));
    assert.equal(meter.discover.calls, 3);
    // A thrown host error propagates unchanged.
    const failing = twoPaths("LR", (s) => s.R.answers.set(clean(qLR("R", "uses", a)), () => { throw boom; }));
    assert.throws(() => discover(seedsOf(f), rolesOf("quotes", "uses"), null, failing.slot), (e) => e === boom);
  });

  test("forged handles throw TypeError; bad inspection positions RangeError", () => {
    const run = ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").MA));
    for (const g of [inspectDiscovery, discoveryValue, discoveryMisses] as ((x: unknown) => unknown)[]) {
      assert.throws(() => g({}), TypeError);
      assert.throws(() => g(Object.create(run)), TypeError);
    }
    assert.ok(!isDiscovery({}));
    for (const bad of [-1, 2, 0.5, "0", NaN]) assert.throws(() => discoveryVisit(run, bad as number), RangeError);
    assert.throws(() => discoveryContributors(run, 1), RangeError);
    assert.throws(() => discoveryDemand(run, 0, 1, 0), RangeError);
    assert.throws(() => discoveryDemand(run, 0, 0, 2), RangeError);
    assert.throws(() => discoveryDemand(run, 2, 0, 0), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: ceilings at the limit and one step over

import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";

/** A column with plain counting functions: a missing pin for every q and a null answer. */
function blind(name: string, counts: { pins: number; answers: number; lookups: number }): Column {
  return {
    name, ...coords("4c", "01"),
    pins: () => { counts.pins += 1; return [pinOf(K, J, null)]; },
    lookup: (() => { counts.lookups += 1; return null; }) as Lookup,
    answer: () => { counts.answers += 1; return { response: null, candidates: [] }; },
  };
}
const manyRefs = (k: number) => Array.from({ length: k }, (_, i) => sha(Buffer.from(`seed ${i}`).toString("hex")));

describe("ceilings at the limit and one step over", () => {
  test("1,024 initial demands fit with missing pins and null answers; 1,025 stop before any column entry", () => {
    const counts = { pins: 0, answers: 0, lookups: 0 };
    const seeds = seedsOf(...manyRefs(512));
    const meter = new DemandsWork();
    assert.equal(reason(discover(seeds, rolesOf("uses"), null, [blind("X", counts), blind("Y", counts)], meter)), "incomplete");
    assert.deepEqual([counts.pins, counts.answers, counts.lookups, meter.demands, meter.discover.visits], [1_024, 1_024, 0, 1_024, 512]);
    const boom = new Error("a column entry was read");
    const trap = new Proxy({}, { get: () => { throw boom; } }) as Column;
    assert.throws(() => discover(seedsOf(...manyRefs(1_025)), rolesOf("uses"), null, [trap]), ExecutionLimit);
    assert.throws(() => discover(seeds, rolesOf("uses", "x"), null, [trap, trap]), ExecutionLimit);
    assert.throws(() => discover(seedsOf(f), rolesOf("uses"), null, Array(1_025).fill(trap)), ExecutionLimit);
    // Zero roles: all 1,025 seeds reached, no visits and no requests.
    const z = { pins: 0, answers: 0, lookups: 0 };
    const run = ok(discover(seedsOf(...manyRefs(1_025)), rolesOf(), null, [blind("X", z)]));
    assert.deepEqual([inspectDiscovery(run).visits, z.pins + z.answers + z.lookups], [0, 0]);
    assert.equal(bytesOf(inspectDiscovery(run).reached), bytesOf(seedsOf(...manyRefs(1_025))));
  });

  test("at Withdraw under small private bounds: four demands fit and three stop before asking at n; 4,750 octets fit, 4,749 stop", () => {
    const at = (limits: Partial<typeof LIMITS>) => {
      const w = snapshot("withdraw");
      try {
        return { r: outcome(runDiscover(seedsOf(mb), rolesOf("negates"), null, w.MA, new DemandsWork(), null, { ...LIMITS, ...limits })), log: w.log };
      } catch (e) {
        return { r: e instanceof ExecutionLimit ? "limit" : e, log: w.log };
      }
    };
    assert.equal(at({ demands: 4 }).r, "passed");
    const three = at({ demands: 3 });
    assert.equal(three.r, "limit");
    assert.deepEqual(calls(three.log, "pins").map((x) => x.arg), [clean(Q13), clean(Q16)]);
    assert.equal(at({ octets: 4_750 }).r, "passed");
    assert.equal(at({ octets: 4_749 }).r, "limit");
  });

  test("candidate limits carry between visits: 17 fit at Withdraw, 16 stop during the visit of n", () => {
    const meter = new DemandsWork();
    ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").MA, meter));
    // By hand: eight lookup replies of one body and one proof, and N at 13.
    assert.equal(meter.candidates, 8 * 2 + 1);
    const w = snapshot("withdraw");
    assert.equal(outcome(runDiscover(seedsOf(mb), rolesOf("negates"), null, w.MA, new DemandsWork(), null, { ...LIMITS, candidates: 17 })), "passed");
    const s = snapshot("withdraw");
    assert.throws(() => runDiscover(seedsOf(mb), rolesOf("negates"), null, s.MA, new DemandsWork(), null, { ...LIMITS, candidates: 16 }), ExecutionLimit);
    assert.ok(calls(s.log, "pins").some((x) => x.arg === clean(Q17)), "the excess falls in the second visit");
  });

  test("one fraction allowance across hops: a position at the seed and a wide unused candidate at the leaf spend 1,048,576; 1,024 × 1,024 stops", () => {
    // X(w) = 256^(w−1) has w magnitude octets: a reduced pair of a power of two over an odd number.
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const run = (wn: number, wd: number) => {
      const seed = sha(F);
      const citer: BodySpec = { pointers: [["uses", tg.ref(seed), null]] };
      const C0 = unhex(bodyHex(citer));
      const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] }));
      const log: Call[] = [];
      const S = store();
      const qs = (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey("uses", t));
      offerFresh(S, qs(seed), response(RT, POINTER_T, [row(roleKey("uses", seed), pointer(null, 0, sha(C0), "uses", tg.ref(seed)))]), [C0]);
      offerFresh(S, qs(sha(C0)), NEG_EMPTY, [wide]);
      const meter = new DemandsWork();
      return { go: () => discover(seedsOf(seed), rolesOf("uses"), null, [column("W", coords("57", "01"), S, log)], meter), meter };
    };
    const fits = run(1_023, 1_025);
    ok(fits.go());
    // The position 0 of the seed's row costs one unit; the wide candidate 1,023 × 1,025.
    assert.equal(1 + 1_023 * 1_025, FRACTION_BUDGET);
    assert.equal(fits.meter.work.fractions, FRACTION_BUDGET);
    const stops = run(1_024, 1_024);
    assert.throws(() => stops.go(), ExecutionLimit);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: result size at exactly 65,536 nodes, and one more

describe("result size", () => {
  const SEED = sha(F);
  /** One untimed body by K with n copies of (x, Ref(seed)); the first `withContext` positions carry Some("c"). */
  const copies = (k: number, withContext: number): BodySpec =>
    ({ pointers: Array.from({ length: k }, (_, i) => ["x", tg.ref(SEED), i < withContext ? "c" : null] as const) });
  /** The response at (x, Ref(seed)) for one body: None before Some, then position. */
  const answerFor = (spec: BodySpec, ref: string) => {
    const order = spec.pointers.map((p, i) => [p[2], i] as const)
      .sort((x, y) => ((x[0] === null) !== (y[0] === null) ? (x[0] === null ? -1 : 1) : x[1] - y[1]));
    return response(RT, POINTER_T, order.map(([ctx, i]) => row(roleKey("x", SEED), pointer(ctx, i, ref, "x", tg.ref(SEED)))));
  };
  function large(withContext: number, third: boolean) {
    const one = copies(5_460, 0);
    const two = copies(5_461, withContext);
    const U1 = unhex(bodyHex(one));
    const U2 = unhex(bodyHex(two));
    const log: Call[] = [];
    const names = third ? ["X", "Y", "Z"] : ["X", "Y"];
    const src = (name: string) => Buffer.from(name).toString("hex");
    const slot = names.map((name) => {
      const S = store();
      const q = (t: string) => qHex(src(name), "01", "01", null, "incoming", RT, roleKey("x", t));
      if (name === "Y") offerFresh(S, q(SEED), answerFor(two, sha(U2)), [U2]);
      else offerFresh(S, q(SEED), answerFor(one, sha(U1)), [U1]);
      for (const t of [sha(U1), sha(U2)]) offerFresh(S, q(t), NEG_EMPTY);
      return column(name, coords(src(name), "01"), S, log);
    });
    return { slot, log };
  }

  test("10,921 rows and exactly 65,536 nodes; a third name keeps 16,381 contributions; one more context stops at 65,537", () => {
    assert.equal(9 + 6 * 10_921 + 1, 65_536);
    const meter = new DemandsWork();
    const run = ok(discover(seedsOf(SEED), rolesOf("x"), null, large(1, false).slot, meter));
    assert.deepEqual([inspectDiscovery(run).rows, meter.discover.nodes, inspectDiscovery(run).contributions], [10_921, 65_536, 10_921]);
    assert.deepEqual([inspectDiscovery(run).visits, discoveryMisses(run)], [3, [2, 3, 4, 5]]);
    const third = new DemandsWork();
    const run3 = ok(discover(seedsOf(SEED), rolesOf("x"), null, large(1, true).slot, third));
    assert.deepEqual([inspectDiscovery(run3).rows, third.discover.nodes, inspectDiscovery(run3).contributions], [10_921, 65_536, 16_381]);
    assert.equal(bytesOf(discoveryValue(run3)), bytesOf(discoveryValue(run)));
    // Merge work stays within s log2(s + 1) whole Pointer comparisons for s received rows.
    assert.ok(third.discover.comparisons <= 16_381 * Math.log2(16_382), `${third.discover.comparisons}`);
    assert.throws(() => discover(seedsOf(SEED), rolesOf("x"), null, large(2, false).slot), (e) => e instanceof ExecutionLimit && /result set exceeds 65536/.test(e.message));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 7: named small faults. Each test is small and runs alone on unchanged source first,
// then alone on a disposable mutant.

describe("costs", () => {
  test("the counters of Withdraw and the two-role case, for the report", (t) => {
    for (const [name, go] of [
      ["Withdraw", (m: DemandsWork) => discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").MA, m)],
      ["two roles", (m: DemandsWork) => discover(seedsOf(f), rolesOf("quotes", "uses"), null, twoPaths().slot, m)],
    ] as const) {
      const m = new DemandsWork();
      ok(go(m));
      t.diagnostic(`${name}: discover ${JSON.stringify(m.discover)} joint ${JSON.stringify({ demands: m.demands, rosters: m.rosters, candidates: m.candidates, octets: m.octets, lookups: m.lookups, verifications: m.verifications, hashes: m.hashes, addresses: m.addresses, repeats: m.repeats, inventories: m.inventories, responseDecodes: m.response.responseDecodes, decodes: m.response.decodes, fractions: m.work.fractions })}`);
    }
  });
});

describe("named faults", () => {
  const roles2 = () => rolesOf("quotes", "uses");

  test("fault: skip leaf reads", () => {
    const w = snapshot("withdraw");
    const run = ok(discover(seedsOf(mb), rolesOf("negates"), null, w.MA));
    assert.deepEqual(summary(run).visits, [mb, n]);
    assert.deepEqual(discoveryMisses(run), [1, 2, 3]);
  });

  test("fault: skip the empty Text role", () => {
    const e = twoPaths("LR", (s) => { for (const comp of ["L", "R"] as const) offerFresh(s[comp], qLR(comp, "", f), NEG_EMPTY); });
    const run = ok(discover(seedsOf(f), rolesOf(""), null, e.slot));
    assert.deepEqual([discoveryMisses(run), calls(e.log, "answer").length], [[0, 1], 2]);
  });

  test("fault: constrain context to None", () => {
    const run = ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").MA));
    assert.equal(questionsOf(run).join(""), published("Withdraw questions"));
  });

  test("fault: follow other pointers in a body", () => {
    assert.deepEqual(summary(ok(discover(seedsOf(f), rolesOf("uses"), null, twoPaths().slot))).visits, [f, a, c, d]);
  });

  test("fault: skip an edge to an already reached Ref", () => {
    assert.equal(summary(ok(discover(seedsOf(f), roles2(), null, twoPaths().slot))).bytes, published2("Result"));
  });

  test("fault: visit a shared descendant twice", () => {
    assert.deepEqual(summary(ok(discover(seedsOf(f), roles2(), null, twoPaths().slot))).visits, [f, a, b, c, d]);
  });

  test("fault: lose an equal contribution", () => {
    assert.deepEqual(summary(ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("copy").MA))).groups, [[[3, 0]], [[0, 0], [1, 0]]]);
  });

  test("fault: collapse repeated positions", () => {
    // One store, one body, two occurrences differing only in their position.
    const L = store();
    offerFresh(L, qLR("L", "uses", f), resp2(TWENTY[2]!), [Aa]);
    offerFresh(L, qLR("L", "uses", a), NEG_EMPTY);
    const run = ok(discover(seedsOf(f), rolesOf("uses"), null, [column("L", coords("4c", "01"), L, [])]));
    const result = summary(run);
    assert.deepEqual(result.groups, [[[0, 0]], [[0, 1]]]);
    assert.equal(result.bytes, pointerSet([pointer(null, 0, a, "uses", tg.ref(f)), pointer(null, 1, a, "uses", tg.ref(f))]));
    assert.deepEqual(result.visits, [f, a]);
  });

  test("fault: collapse equal questions at two names", () => {
    const log: Call[] = [];
    const X = store();
    const Y = store();
    for (const s of [X, Y]) {
      offerFresh(s, qLR("L", "uses", f), resp2(TWENTY[2]!), [Aa]);
      offerFresh(s, qLR("L", "uses", a), NEG_EMPTY);
    }
    const run = ok(discover(seedsOf(f), rolesOf("uses"), null, [column("X", coords("4c", "01"), X, log), column("Y", coords("4c", "01"), Y, log)]));
    assert.deepEqual(calls(log, "answer").map((x) => x.route), ["X", "Y", "X", "Y"]);
    assert.deepEqual(summary(run).groups, [[[0, 0], [1, 0]], [[0, 1], [1, 1]]]);
  });

  test("fault: use a result position as a local row", () => {
    assert.deepEqual(summary(ok(discover(seedsOf(f), roles2(), null, twoPaths().slot))).groups, GROUPS2);
  });

  test("fault: stop on a failed component", () => {
    const sym = section7(conflictAtN7);
    assert.equal(outcome(runDiscover(seedsOf(d7), rolesOf("negates"), null, sym.AB, new DemandsWork(), notesCollide)), "identity-conflict");
  });

  test("fault: expand a failed response", () => {
    const none = section7((s) => s.A.answers.set(clean(qAB("A", d7)), () => ({ response: null, candidates: [N7] })));
    assert.equal(reason(discover(seedsOf(d7), rolesOf("negates"), null, none.AB)), "incomplete");
    assert.ok(!none.log.some((x) => x.arg === clean(qAB("A", n7))));
  });

  test("fault: forget an earlier encounter", () => {
    const split = twoPaths("LR", (s) => {
      s.L.answers.set(clean(qLR("L", "uses", a)), () => ({ response: null, candidates: [Cc, NOTE1] }));
      s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE2] }));
    });
    assert.equal(outcome(runDiscover(seedsOf(f), roles2(), null, split.slot, new DemandsWork(), notesCollide)), "identity-conflict");
  });

  test("fault: reset inventory between visits", () => {
    const w = snapshot("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02"));
    assert.equal(reason(discover(seedsOf(mb), rolesOf("negates"), null, w.MA)), "incomplete");
  });

  test("fault: skip cross-visit implied rows", () => {
    const w = twoPaths("LR", (s) => offerFresh(s.L, qLR("L", "uses", a), NEG_EMPTY));
    assert.equal(reason(discover(seedsOf(f), roles2(), null, w.slot)), "incomplete");
  });

  test("fault: check the whole graph at every visit", () => {
    const meter = new DemandsWork();
    ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("withdraw").MA, meter));
    assert.deepEqual([meter.discover.rowChecks, meter.discover.rowCheckEntries], [1, 4]);
  });

  test("fault: reset the demand allowance between visits", () => {
    const w = snapshot("withdraw");
    assert.throws(() => runDiscover(seedsOf(mb), rolesOf("negates"), null, w.MA, new DemandsWork(), null, { ...LIMITS, demands: 3 }), ExecutionLimit);
    assert.equal(calls(w.log, "pins").length, 2);
  });

  test("fault: reset the fraction allowance between visits", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const seed = sha(F);
    const C0 = unhex(bodyHex({ pointers: [["uses", tg.ref(seed), null]] }));
    const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(1_024), X(1_024) + 1n), null]] }));
    const S = store();
    const qs = (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey("uses", t));
    offerFresh(S, qs(seed), response(RT, POINTER_T, [row(roleKey("uses", seed), pointer(null, 0, sha(C0), "uses", tg.ref(seed)))]), [C0]);
    offerFresh(S, qs(sha(C0)), NEG_EMPTY, [wide]);
    assert.throws(() => discover(seedsOf(seed), rolesOf("uses"), null, [column("W", coords("57", "01"), S, [])]), ExecutionLimit);
  });

  test("fault: charge a copied row twice", () => {
    const meter = new DemandsWork();
    ok(discover(seedsOf(mb), rolesOf("negates"), null, snapshot("copy").MA, meter));
    // Two distinct Pointers, one of them copied: 9 + 6 × 2 nodes, three contributors.
    assert.deepEqual([meter.discover.nodes, meter.discover.contributors], [9 + 6 * 2, 3]);
  });
});
