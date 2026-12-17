// Slice 3.29 (docs/alg2/3-29-constant.md): which occurrences led to one correction decision? One
// authorized correct with no tests and a constant fallback (spec/alg2/08-discovery.md §§1 and 3–7,
// discovery §§7–8, 10 and 11, coverage §§6–12, handoff §§1–4).
//
// Every request, body, typed response, receipt, observation, proof and expected Set below is built
// by the hand encoder and signer of ./hand.ts, or transcribed from the withdrawal file by hand.
// Each published length and hash is checked against hand bytes before any witness call. Visit
// orders, demand numbers, links, misses, decisions rows, call counts and delivered octets are
// derived by hand from the §11 tables and chapter 08 §§3–6 in the comments beside each check. Each
// callback is keyed: it accepts exactly the listed inputs, throws on anything else, records its
// route and exact argument, and stops any faulty traversal by a finite guard.
//
// One derivation disagrees with a published table: under dispute, discovery §11 "Six links to one
// decision" gives c → a row 3 and c → b row 4. The sort rule of 08 §6 (decisions by disposition,
// effective, source, target) puts c → b first, since b (57…) precedes a (6f…), as the suppress
// column of the same table does. The published decisions digest for dispute, 7e8877…, is the hand
// encoding of b→f, d→c, a→f, c→b, c→a, and not of the table's order. The tests follow the digest.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import {
  correct, correctionDemand, correctionDemandOf, correctionMisses, correctionOccurrences, correctionRow, correctionStanding,
  correctionVisit, correctWithin, inspectCorrection, isCorrection, type Correction, type CorrectionResult, type Fallback,
} from "../src/correct.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import { runCorrect } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { inspectStanding, standingDecision, standingTarget } from "../src/standing.ts";
import { checkOperation, encodeValue, inspectValue, makeValue, runOperation, type Value, ValueWork, type ValueInput, type ValueType } from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, hex, INCOMING_T, J, K, M, m, ma, mb, N, n, OBSERVATION, observation, pointer,
  POINTER_T, qHex, rec, receipt, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

type Disp = Fallback;
const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const SURVIVORS_T = setT(rec(["ref", "06"]));
const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
/** [target, suppressors, disputes] in row order. */
const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));
/** [source, target, disposition, effective] in row order. */
const decisionsHex = (rows: [string, string, Disp, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

/** The published lengths and digests of discovery §§10 and 11 that these cases reach. */
const PUBLISHED: Record<string, [number, string]> = {
  "Empty survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "Empty causes": [73, "956fc520870549e01a4e80ee46031c5de3e45975817a03a99309147f27aca3e1"],
  "Empty decisions": [79, "656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94"],
  "Start survivors": [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
  "Start causes": [147, "cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3"],
  "Withdraw survivors": [76, "e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3"],
  "Withdraw causes": [218, "f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39"],
  "Withdraw decisions": [158, "71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4"],
  "Restore causes": [255, "61f47533a4710bcb2d8392ec545f3fd86402a5756b59567e2e55985bc11c16e0"],
  "Restore decisions": [237, "5ea7aca703737e257d43b0b3e404d1a0a7aba0406be5545c4a8a68987f0243d9"],
  "Restore dispute causes": [289, "899061864ab982cfdcf0d4f96c824bf9d773e960c4f68d85d4aebcd0d9a28e08"],
  "Restore dispute decisions": [235, "44d23ad86a1f7c8b297b1508fa2e29767818dd4c835a6659595657a244a98768"],
  "Restore ignore decisions": [156, "f0a9742937ee72803e8e695cba24a4d0c5bdbef024b5e4cd779fb16bb74f9dd1"],
  "Two roles suppress causes": [360, "b64374a947c54c5cd90eec652f2d318fe74483189ef8a06ce938679a2bcf6e81"],
  "Two roles suppress decisions": [474, "af85b8d9056396da337ad5e03b8e58181cd10eef025ababb10c2e062a46faaae"],
  "Two roles dispute survivors": [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  "Two roles dispute causes": [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
  "Two roles dispute decisions": [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  "Two roles ignore causes": [110, "49af04a1f3befeed61328e680be1946ed6f5fe2fd5c36947e9e23160bf29fdc4"],
  "Two roles ignore decisions": [233, "768360f2cf6d8df6481ef4ee7f8c83a54b7c09b700f4506e30116dbd5d023a2a"],
  "Start questions b alone": [226, "1b24f34b0d1e5fb0662266da702bf945b7e992828bb039a6d3af57db18136436"],
  "Start questions b then a": [452, "3cd5983ec1f872c8c8bb5eff07835b4ed5ddac2e8f9269d17b7fc43277c8e13f"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Pins": [640, "40d10d352b6ecf83da77b320838e411cfc2840557c88dad594a572df4c3a5f18"],
  "Responses": [3_526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
};
function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}

const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const neg = (t: string) => roleKey("negates", t);
const NEG_EMPTY = response(RT, POINTER_T, []);
const ONLY_N = response(RT, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]);
const ONLY_D = response(RT, POINTER_T, [row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)))]);

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

/** The finite callback guard: no small test here makes more than this many calls. */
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
const coords = (source: string, revision: string): Coords =>
  ({ source: unhex(source), revision: unhex(revision), boundary: unhex("01"), cutoffs: [] });

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
function column(name: string, c: Coords, s: Store, log: Call[], armed: { on: boolean } = { on: false }, guard = GUARD): Column {
  const check = () => {
    if (armed.on) throw new Error("a callback ran during inspection");
    if (log.length >= guard) throw new Error("the callback guard stopped a traversal");
  };
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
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
      check();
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
      check();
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
function dOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture D");
  return r.value;
}
function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);

function ok(r: CorrectionResult): Correction {
  assert.ok(r.ok, `expected a correction, got ${r.ok ? "" : r.reason}`);
  assert.ok(isCorrection(r.run));
  return r.run;
}
const reason = (r: CorrectionResult) => (r.ok ? "passed" : r.reason);
const outcome = (r: ReturnType<typeof runCorrect>) => r.outcome;

/**
 * Everything a reader recovers by direct access: visits, misses, the three relations and, per
 * decisions row, its pair, disposition, effect, source row and occurrences with their links.
 */
function trace(run: Correction, name: (h: string) => string) {
  const f = inspectCorrection(run);
  const st = inspectStanding(f.standing);
  return {
    visits: Array.from({ length: f.visits }, (_, i) => name(hex(correctionVisit(run, i)))),
    misses: correctionMisses(run),
    survivors: bytesOf(st.survivors),
    causes: bytesOf(st.causes),
    decisions: bytesOf(st.decisions),
    rows: Array.from({ length: f.pairs }, (_, k) => {
      const d = standingDecision(f.standing, k);
      return [`${name(hex(d.source))}>${name(hex(d.target))}`, d.disposition, d.effective, d.sourceRow,
        correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])])];
    }),
  };
}

/**
 * Both directions of every link, by direct access only. From every decisions row each occurrence
 * and link leads to a demand at its target whose row holds that source and authored position, and
 * back through correctionRow. From every local row of every demand the reverse link leads to a
 * decisions row whose occurrence lists it. Counts every link checked.
 */
function checkLinks(run: Correction): number {
  const f = inspectCorrection(run);
  let checked = 0;
  for (let k = 0; k < f.pairs; k += 1) {
    const d = standingDecision(f.standing, k);
    correctionOccurrences(run, k).forEach((o, x) => {
      let last = -1;
      for (const l of o.links) {
        assert.ok(l.demand > last, "links in demand order");
        last = l.demand;
        const e = demandAt(f.demands, l.demand);
        assert.ok(e.mode === "strict");
        const ev = rowEvidence(e.response, l.row);
        assert.deepEqual([hex(ev.ref), ev.position], [hex(d.source), o.position], "the row holds the source at the position");
        const at = correctionDemandOf(run, l.demand);
        assert.equal(hex(correctionVisit(run, at.visit)), hex(d.target), "the demand asks at the target");
        assert.equal(correctionDemand(run, at.visit, at.role, at.component).demand, l.demand);
        assert.deepEqual(correctionRow(run, l.demand, l.row), { decision: k, occurrence: x, position: o.position });
        checked += 1;
      }
    });
  }
  let rows = 0;
  const groups = new Map<number, ReturnType<typeof correctionOccurrences>>();
  const group = (k: number) => {
    if (!groups.has(k)) groups.set(k, correctionOccurrences(run, k));
    return groups.get(k)!;
  };
  for (let p = 0; p < demandCount(f.demands); p += 1) {
    const at = correctionDemandOf(run, p);
    for (let j = 0; j < at.rows; j += 1) {
      const back = correctionRow(run, p, j);
      const o = group(back.decision)[back.occurrence]!;
      assert.ok(o.links.some((l) => l.demand === p && l.row === j), "the reverse link is listed");
      rows += 1;
    }
  }
  assert.equal(rows, f.links);
  assert.equal(checked, f.links);
  return checked;
}

/** The q of every demand in demand order. */
const questionsOf = (run: Correction) => {
  const d = inspectCorrection(run).demands;
  return Array.from({ length: demandCount(d) }, (_, p) => hex(encodeRequest(demandAt(d, p).request)));
};

// ---------------------------------------------------------------------------------------------
// §11 Three ways for b to stand: the handoff snapshots, S = M,A, role negates, D = {a,b}

const HANDOFF: Record<string, string> = { a: ma, b: mb, n, m };
const handoffName = (h: string) => Object.entries(HANDOFF).find(([, v]) => v === h)?.[0] ?? h;
/** Coverage §6 questions on M (source 4d) or A (source 41) at a revision. */
const qW = (c: "M" | "A", t: string, rev: string) => qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t));
const FILE = withdrawalEvidence();
/** Question i of coverage §6 at Withdraw, with the file's bodies and proofs and stipulated pins. */
function offerFile(s: Store, q: string, resp: string | null, candidates: Uint8Array[], answer: string) {
  const st = stipulated(q, answer);
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  assert.ok(fo !== undefined && fz !== undefined, "the file holds the question's evidence");
  offer(s, q, { o: fo, z: fz, pin: st.pin }, resp, candidates, { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}
// Coverage §6 at Withdraw: 12–14 on M (revision 02), 15–17 on A (revision 01), at a, b, n.
const Q12 = qW("M", ma, "02");
const Q13 = qW("M", mb, "02");
const Q14 = qW("M", n, "02");
const Q15 = qW("A", ma, "01");
const Q16 = qW("A", mb, "01");
const Q17 = qW("A", n, "01");

type Snapshot = "start" | "withdraw" | "restore" | "copy";
/**
 * The stores of one snapshot (handoff §2, coverage §10). Start: M and A at 01, nothing cites b.
 * Withdraw: the file, M at 02 holding n. Restore: A at 02 holding m. Copy: A at 03 holding n and m.
 */
function handoff(at: Snapshot, vary: (s: { M: Store; A: Store }) => void = () => {}, armed: { on: boolean } = { on: false }) {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  const mrev = at === "start" ? "01" : "02";
  const arev = at === "restore" ? "02" : at === "copy" ? "03" : "01";
  if (at === "start") {
    for (const t of [mb, ma]) {
      offerFresh(S.M, qW("M", t, "01"), NEG_EMPTY);
      offerFresh(S.A, qW("A", t, "01"), NEG_EMPTY);
    }
  } else {
    offerFile(S.M, Q13, ONLY_N, [N], ONLY_N);
    offerFile(S.M, Q12, NEG_EMPTY, [], NEG_EMPTY);
    offerFile(S.M, Q14, NEG_EMPTY, [], NEG_EMPTY);
    if (at === "withdraw") {
      for (const q of [Q16, Q15, Q17]) offerFile(S.A, q, NEG_EMPTY, [], NEG_EMPTY);
    } else {
      offerFresh(S.M, qW("M", m, "02"), NEG_EMPTY);
      if (at === "copy") offerFresh(S.A, qW("A", mb, arev), ONLY_N, [N]);
      else offerFresh(S.A, qW("A", mb, arev), NEG_EMPTY);
      offerFresh(S.A, qW("A", ma, arev), NEG_EMPTY);
      offerFresh(S.A, qW("A", n, arev), ONLY_D, [M]);
      offerFresh(S.A, qW("A", m, arev), NEG_EMPTY);
    }
  }
  vary(S);
  const cols = { M: column("M", coords("4d", mrev), S.M, log, armed), A: column("A", coords("41", arev), S.A, log, armed) };
  return { log, S, MA: [cols.M, cols.A], AM: [cols.A, cols.M] };
}
const NEGATES = () => rolesOf("negates");
const DAB = () => dOf(ma, mb);

// The expected relations, by hand. b (b6…) precedes a (d3…); m (0d…) precedes both, n (ed…) follows.
const EXPECT = {
  start: { survivors: survivorsHex([mb, ma]), causes: causesHex([[mb, [], []], [ma, [], []]]), decisions: decisionsHex([]) },
  withdraw: {
    survivors: survivorsHex([ma]),
    causes: causesHex([[ma, [], []], [n, [], []], [mb, [n], []]]),
    decisions: decisionsHex([[n, mb, "suppress", true]]),
  },
  restore: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[m, [], []], [mb, [], []], [ma, [], []], [n, [m], []]]),
    decisions: decisionsHex([[n, mb, "suppress", false], [m, n, "suppress", true]]),
  },
  // Dispute: both act; m (0d) before n (ed) as sources. Causes: m and a empty (m before a), then n {m}, b {n}.
  restoreDispute: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[m, [], []], [ma, [], []], [n, [], [m]], [mb, [], [n]]]),
    decisions: decisionsHex([[m, n, "dispute", true], [n, mb, "dispute", true]]),
  },
  // Ignore: b and a only, one ignored pair.
  restoreIgnore: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[mb, [], []], [ma, [], []]]),
    decisions: decisionsHex([[n, mb, "ignore", false]]),
  },
};

describe("§§10–11 three ways for b to stand: lengths and hashes by hand, before any witness call", () => {
  test("the published relations, questions and file evidence", () => {
    assert.ok(m < mb && mb < ma && ma < n, "m, b, a, n in Ref order");
    published("Empty survivors", survivorsHex([]));
    published("Empty causes", causesHex([]));
    published("Empty decisions", decisionsHex([]));
    published("Start survivors", EXPECT.start.survivors);
    published("Start causes", EXPECT.start.causes);
    published("Withdraw survivors", EXPECT.withdraw.survivors);
    published("Withdraw causes", EXPECT.withdraw.causes);
    published("Withdraw decisions", EXPECT.withdraw.decisions);
    published("Start survivors", EXPECT.restore.survivors);
    published("Restore causes", EXPECT.restore.causes);
    published("Restore decisions", EXPECT.restore.decisions);
    published("Restore dispute causes", EXPECT.restoreDispute.causes);
    published("Restore dispute decisions", EXPECT.restoreDispute.decisions);
    published("Start causes", EXPECT.restoreIgnore.causes);
    published("Restore ignore decisions", EXPECT.restoreIgnore.decisions);
    // At Start M and A are both at 01. The first two questions alone are §8's Start run with b alone.
    published("Start questions b alone", qW("M", mb, "01") + qW("A", mb, "01"));
    published("Start questions b then a", [qW("M", mb, "01"), qW("A", mb, "01"), qW("M", ma, "01"), qW("A", ma, "01")].join(""));
    for (const q of [Q12, Q13, Q14, Q15, Q16, Q17]) {
      const st = stipulated(q, q === Q13 ? ONLY_N : NEG_EMPTY);
      assert.equal(hex(FILE.observations.get(clean(q))!), hex(st.o));
      assert.equal(hex(FILE.receipts.get(sha(st.z))!), hex(st.z));
    }
  });
});

describe("§11 three ways for b to stand", () => {
  test("Start under suppress: visits b,a; four completed misses; 4,504 octets; both question hashes", () => {
    const w = handoff("start");
    const meter = new DemandsWork();
    const run = ok(correct(DAB(), NEGATES(), "suppress", null, w.MA, meter));
    assert.deepEqual(trace(run, handoffName), { visits: ["b", "a"], misses: [0, 1, 2, 3], ...EXPECT.start, rows: [] });
    assert.equal(questionsOf(run).join(""), published("Start questions b then a", questionsOf(run).join("")));
    assert.equal(questionsOf(run).slice(0, 2).join(""), published("Start questions b alone", questionsOf(run).slice(0, 2).join("")));
    // Four q of 113, four evidence sets of 899 and four empty responses of 114.
    const octets = [mb, ma].reduce((x, t) => x + delivered(qW("M", t, "01"), NEG_EMPTY) + delivered(qW("A", t, "01"), NEG_EMPTY), 0);
    assert.deepEqual([octets, 4 * (113 + 899 + 114), meter.octets], [4_504, 4_504, 4_504]);
    // H and P get no request: every call is an incoming question on S.
    assert.deepEqual(calls(w.log, "answer").map((c) => c.arg), [qW("M", mb, "01"), qW("A", mb, "01"), qW("M", ma, "01"), qW("A", ma, "01")].map(clean));
  });

  test("Withdraw under suppress: questions 13,16,12,15,14,17; n → b from (0,0); six pins and answers; twelve lookups; 25 candidates; 7,002 octets", () => {
    const w = handoff("withdraw");
    const meter = new DemandsWork();
    const run = ok(correct(DAB(), NEGATES(), "suppress", null, w.MA, meter));
    assert.deepEqual(trace(run, handoffName), {
      visits: ["b", "a", "n"], misses: [1, 2, 3, 4, 5], ...EXPECT.withdraw,
      rows: [["n>b", "suppress", true, 1, [[0, [[0, 0]]]]]],
    });
    assert.deepEqual(questionsOf(run), [Q13, Q16, Q12, Q15, Q14, Q17].map(clean));
    const answers = [[Q13, ONLY_N], [Q16, NEG_EMPTY], [Q12, NEG_EMPTY], [Q15, NEG_EMPTY], [Q14, NEG_EMPTY], [Q17, NEG_EMPTY]] as const;
    assert.deepEqual(calls(w.log, "lookup").map((c) => c.arg), answers.flatMap(([q, r]) => { const st = stipulated(q, r); return [st.pin, sha(st.z)]; }));
    // Six q of 113, six evidence sets of 899, five empty responses of 114, one of 243 and N (117).
    const octets = answers.reduce((x, [q, r]) => x + delivered(q, r, q === Q13 ? [N] : []), 0);
    assert.deepEqual([octets, 6 * (113 + 899) + 5 * 114 + 243 + 117], [7_002, 7_002]);
    assert.deepEqual([meter.correct.traversal.pins, meter.correct.traversal.answers, meter.lookups, meter.verifications, meter.response.responseDecodes],
      [6, 6, 12, 12, 6]);
    // Twelve lookup replies of one body and one proof, and N.
    assert.deepEqual([meter.candidates, meter.octets, meter.demands], [25, 7_002, 6]);
    // Discover's own meter is untouched.
    assert.deepEqual([meter.discover.calls, meter.discover.visits], [0, 0]);
    assert.equal(checkLinks(run), 1);
    // The link leads to q 13, its evidence and n's pointer 0.
    const e = demandAt(inspectCorrection(run).demands, 0);
    assert.ok(e.mode === "strict");
    assert.equal(hex(encodeRequest(e.request)), clean(Q13));
    assert.deepEqual([hex(rowEvidence(e.response, 0).body), rowEvidence(e.response, 0).position], [hex(N), 0]);
    assert.deepEqual(correctionDemandOf(run, 5), { visit: 2, role: 0, component: 1, rows: 0 });
  });

  test("Restore under suppress: b to the ineffective decision 0 in M, its source n fell by decision 1 in A; 9,500 octets", () => {
    const w = handoff("restore");
    const meter = new DemandsWork();
    const run = ok(correct(DAB(), NEGATES(), "suppress", null, w.MA, meter));
    assert.deepEqual(trace(run, handoffName), {
      visits: ["b", "a", "n", "m"], misses: [1, 2, 3, 4, 6, 7], ...EXPECT.restore,
      rows: [["n>b", "suppress", false, 3, [[0, [[0, 0]]]]], ["m>n", "suppress", true, 0, [[0, [[5, 0]]]]]],
    });
    // Octets: eight q and evidence sets, six empty responses, two of 243, N and M.
    assert.deepEqual([meter.octets, 8 * (113 + 899) + 6 * 114 + 2 * 243 + 117 + 117], [9_500, 9_500]);
    checkLinks(run);
    // Follow b: causes row 1 → decision 0 → its occurrence in M → n's causes row 3 → decision 1 → its occurrence in A.
    const st = correctionStanding(run);
    const b = standingTarget(st, 1);
    assert.deepEqual([hex(b.target), b.standing, b.decisions], [mb, true, [0]]);
    const [o0] = correctionOccurrences(run, 0);
    assert.equal(inspectCorrection(run).names[correctionDemandOf(run, o0!.links[0]!.demand).component], "M");
    const nRow = standingTarget(st, standingDecision(st, 0).sourceRow!);
    assert.deepEqual([hex(nRow.target), nRow.standing, nRow.suppressors], [n, false, [1]]);
    const [o1] = correctionOccurrences(run, 1);
    assert.equal(inspectCorrection(run).names[correctionDemandOf(run, o1!.links[0]!.demand).component], "A");
    // a leads to no decision.
    assert.deepEqual(standingTarget(st, 2).decisions, []);
  });

  test("Restore under dispute and ignore: the same survivors, different requests and decisions", () => {
    const d = handoff("restore");
    const disputed = ok(correct(DAB(), NEGATES(), "dispute", null, d.MA));
    assert.deepEqual(trace(disputed, handoffName), {
      visits: ["b", "a", "n", "m"], misses: [1, 2, 3, 4, 6, 7], ...EXPECT.restoreDispute,
      rows: [["m>n", "dispute", true, 0, [[0, [[5, 0]]]]], ["n>b", "dispute", true, 2, [[0, [[0, 0]]]]]],
    });
    checkLinks(disputed);
    const i = handoff("restore");
    const meter = new DemandsWork();
    const ignored = ok(correct(DAB(), NEGATES(), "ignore", null, i.MA, meter));
    assert.deepEqual(trace(ignored, handoffName), {
      visits: ["b", "a"], misses: [1, 2, 3], ...EXPECT.restoreIgnore, rows: [["n>b", "ignore", false, null, [[0, [[0, 0]]]]]],
    });
    // Four demands: 243 + three empties, N, four q and evidence sets.
    assert.deepEqual([meter.octets, 4 * (113 + 899) + 243 + 3 * 114 + 117], [4_750, 4_750]);
    assert.ok(!i.log.some((c) => c.arg === clean(Q14) || c.arg === clean(qW("A", n, "02"))), "nothing asked at n");
    // Add n to D: visits b,a,n; m → n and n → b ignored; source rows null and 2; survivors b,a,n.
    const s = handoff("restore");
    const seeded = ok(correct(dOf(ma, mb, n), NEGATES(), "ignore", null, s.MA));
    assert.deepEqual(trace(seeded, handoffName), {
      visits: ["b", "a", "n"], misses: [1, 2, 3, 4],
      survivors: survivorsHex([mb, ma, n]), causes: causesHex([[mb, [], []], [ma, [], []], [n, [], []]]),
      decisions: decisionsHex([[m, n, "ignore", false], [n, mb, "ignore", false]]),
      rows: [["m>n", "ignore", false, null, [[0, [[5, 0]]]]], ["n>b", "ignore", false, 2, [[0, [[0, 0]]]]]],
    });
    checkLinks(seeded);
  });

  test("Copy: n → b twice, m → n once, 9,746 octets; reversed slot exchanges the components; losing A's witness refuses", () => {
    const c = handoff("copy");
    const meter = new DemandsWork();
    const run = ok(correct(DAB(), NEGATES(), "suppress", null, c.MA, meter));
    assert.deepEqual(trace(run, handoffName), {
      visits: ["b", "a", "n", "m"], misses: [2, 3, 4, 6, 7], ...EXPECT.restore,
      rows: [["n>b", "suppress", false, 3, [[0, [[0, 0], [1, 0]]]]], ["m>n", "suppress", true, 0, [[0, [[5, 0]]]]]],
    });
    // One more 243-octet response in place of 114 and one more N.
    assert.deepEqual([meter.octets, 9_500 - 114 + 243 + 117], [9_746, 9_746]);
    checkLinks(run);
    // A,M: the two links for n exchange components; m's link becomes (4,0); misses 2,3,5,6,7.
    const r = handoff("copy");
    const rev = ok(correct(DAB(), NEGATES(), "suppress", null, r.AM));
    assert.deepEqual(trace(rev, handoffName), {
      visits: ["b", "a", "n", "m"], misses: [2, 3, 5, 6, 7], ...EXPECT.restore,
      rows: [["n>b", "suppress", false, 3, [[0, [[0, 0], [1, 0]]]]], ["m>n", "suppress", true, 0, [[0, [[4, 0]]]]]],
    });
    assert.deepEqual([0, 1].map((p) => inspectCorrection(rev).names[correctionDemandOf(rev, p).component]), ["A", "M"]);
    assert.deepEqual([0, 1].map((p) => inspectCorrection(run).names[correctionDemandOf(run, p).component]), ["M", "A"]);
    checkLinks(rev);
    // Remove just A's witness for its returned n: incomplete even though M supplies n.
    const lost = handoff("copy", (s) => s.A.answers.set(clean(qW("A", mb, "03")), () => ({ response: unhex(ONLY_N), candidates: [] })));
    assert.equal(reason(correct(DAB(), NEGATES(), "suppress", null, lost.MA)), "incomplete");
  });

  test("Withdraw losses: question 17's response, question 16's response, the unused m and the added seed", () => {
    const drop17 = (s: { M: Store; A: Store }) => s.A.answers.set(clean(Q17), () => ({ response: null, candidates: [] }));
    for (const rule of ["suppress", "dispute"] as const) {
      assert.equal(reason(correct(DAB(), NEGATES(), rule, null, handoff("withdraw", drop17).MA)), "incomplete", rule);
    }
    // Ignore never asks at n: it passes with the original seeds and refuses once n is in D.
    const ig = handoff("withdraw", drop17);
    const passed = ok(correct(DAB(), NEGATES(), "ignore", null, ig.MA));
    assert.deepEqual(trace(passed, handoffName).visits, ["b", "a"]);
    assert.ok(!ig.log.some((c) => c.arg === clean(Q17)));
    assert.equal(reason(correct(dOf(ma, mb, n), NEGATES(), "ignore", null, handoff("withdraw", drop17).MA)), "incomplete");
    // m beside the original empty response at 17 changes no decision.
    const unused = handoff("withdraw", (s) => offerFile(s.A, Q17, NEG_EMPTY, [M], NEG_EMPTY));
    assert.deepEqual(trace(ok(correct(DAB(), NEGATES(), "suppress", null, unused.MA)), handoffName),
      trace(ok(correct(DAB(), NEGATES(), "suppress", null, handoff("withdraw").MA)), handoffName));
    // Without 16's response even ignore refuses.
    const drop16 = (s: { M: Store; A: Store }) => s.A.answers.set(clean(Q16), () => ({ response: null, candidates: [] }));
    for (const rule of ["suppress", "dispute", "ignore"] as const) {
      assert.equal(reason(correct(DAB(), NEGATES(), rule, null, handoff("withdraw", drop16).MA)), "incomplete", rule);
    }
  });

  test("A's qualification 2 at n alone: suppress and dispute refuse across visits; ignore passes with the original seeds", () => {
    const q2 = (s: { M: Store; A: Store }) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02");
    for (const rule of ["suppress", "dispute"] as const) {
      const w = handoff("withdraw", q2);
      assert.equal(reason(correct(DAB(), NEGATES(), rule, null, w.MA)), "incomplete", rule);
      // Each answer was asked and passes individually.
      assert.equal(calls(w.log, "answer").length, 6);
      const meter = new DemandsWork();
      correct(DAB(), NEGATES(), rule, null, handoff("withdraw", q2).MA, meter);
      assert.equal(meter.correct.standing.calls, 0, "standing never runs after a failed check");
    }
    assert.equal(reason(correct(DAB(), NEGATES(), "ignore", null, handoff("withdraw", q2).MA)), "passed");
    // Restoring qualification 1 restores success.
    assert.equal(reason(correct(DAB(), NEGATES(), "suppress", null, handoff("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "01")).MA)), "passed");
  });
});

// ---------------------------------------------------------------------------------------------
// §11 Six links to one decision: §8's two roles and two paths, D = {f}

/** One body spec per letter; a's position 0 optionally carries context Some("c"). */
function twoBodies(contextAt0: boolean) {
  const S: Record<string, BodySpec> = {};
  S.f = { pointers: [["finding", tg.text("result"), null]] };
  const f = sha(unhex(bodyHex(S.f)));
  S.a = { pointers: [["uses", tg.ref(f), contextAt0 ? "c" : null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
  const a = sha(unhex(bodyHex(S.a)));
  S.b = { pointers: [["quotes", tg.ref(f), null]] };
  const b = sha(unhex(bodyHex(S.b)));
  S.c = { pointers: [["uses", tg.ref(a), null], ["uses", tg.ref(b), null]] };
  const c = sha(unhex(bodyHex(S.c)));
  S.d = { pointers: [["uses", tg.ref(c), null]] };
  const d = sha(unhex(bodyHex(S.d)));
  const refs: Record<string, string> = { f, a, b, c, d };
  const bytes = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, unhex(bodyHex(v))])) as Record<string, Uint8Array>;
  return { specs: S, refs, bytes };
}
const ORIGINAL = twoBodies(false);
const VARIANT = twoBodies(true);
const { f, a, b, c, d } = ORIGINAL.refs as { f: string; a: string; b: string; c: string; d: string };
const twoName = (G: ReturnType<typeof twoBodies>) => (h: string) => Object.entries(G.refs).find(([, v]) => v === h)?.[0] ?? h;
const HOLDS: Record<"L" | "R", string[]> = { L: ["a", "c"], R: ["a", "b", "d"] };
const qLR = (comp: "L" | "R", role: string, t: string) => qHex(comp === "L" ? "4c" : "52", "01", "01", null, "incoming", RT, roleKey(role, t));

/**
 * The response of one component at (role, Ref(t)), by 04 §2: every pointer of a held body with that
 * role and that tagged target, in Pointer order (context None first, then context Text, then
 * position, then Ref), with each supporting body once in order of first use.
 */
function answerAt(G: ReturnType<typeof twoBodies>, comp: "L" | "R", role: string, t: string) {
  const hits: { ref: string; pos: number; ctx: string | null; body: Uint8Array }[] = [];
  for (const k of HOLDS[comp]) {
    G.specs[k]!.pointers.forEach(([r, tgt, ctx], pos) => {
      if (r === role && clean(tgt) === clean(tg.ref(t))) hits.push({ ref: G.refs[k]!, pos, ctx, body: G.bytes[k]! });
    });
  }
  hits.sort((x, y) => (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1)
    : (x.ctx ?? "") !== (y.ctx ?? "") ? ((x.ctx ?? "") < (y.ctx ?? "") ? -1 : 1) : x.pos - y.pos || (x.ref < y.ref ? -1 : 1));
  const bodies: Uint8Array[] = [];
  for (const h of hits) if (!bodies.includes(h.body)) bodies.push(h.body);
  return { resp: response(RT, POINTER_T, hits.map((h) => row(roleKey(role, t), pointer(h.ctx, h.pos, h.ref, role, tg.ref(t))))), bodies };
}
/** The twenty demands of §8 in its numbering: visit f,a,b,c,d; quotes then uses; L then R. */
const twenty = (G: ReturnType<typeof twoBodies>) => ["f", "a", "b", "c", "d"].flatMap((v) => ["quotes", "uses"].flatMap((role) =>
  (["L", "R"] as const).map((comp) => ({ comp, role, t: G.refs[v]!, ...answerAt(G, comp, role, G.refs[v]!) }))));

function twoPaths(G = ORIGINAL, order: "LR" | "RL" = "LR", vary: (s: { L: Store; R: Store }) => void = () => {}, armed = { on: false }) {
  const log: Call[] = [];
  const S = { L: store(), R: store() };
  for (const x of twenty(G)) offerFresh(S[x.comp], qLR(x.comp, x.role, x.t), x.resp, x.bodies);
  vary(S);
  const L = column("L", coords("4c", "01"), S.L, log, armed);
  const R = column("R", coords("52", "01"), S.R, log, armed);
  return { log, S, slot: order === "LR" ? [L, R] : [R, L] };
}
const ROLES2 = () => rolesOf("quotes", "uses");

// The occurrences of the §11 table in its demand numbering.
const OCC = {
  af: [[0, [[2, 0], [3, 0]]], [1, [[2, 1], [3, 1]]], [2, [[0, 0], [1, 1]]]],
  bf: [[0, [[1, 0]]]],
  ca: [[0, [[6, 0]]]],
  cb: [[1, [[10, 0]]]],
  dc: [[0, [[15, 0]]]],
};
// Suppress: ineffective c → b, c → a (b before a as targets), then effective b → f, d → c, a → f by source.
const SUPPRESS2 = {
  survivors: survivorsHex([]),
  // Causes: b, d, a empty by target; then f {b,a} before c {d} since b (57…) precedes d (66…).
  causes: causesHex([[b, [], []], [d, [], []], [a, [], []], [f, [b, a], []], [c, [d], []]]),
  decisions: decisionsHex([[c, b, "suppress", false], [c, a, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true], [a, f, "suppress", true]]),
};
// Dispute: all five act; by source b, d, a, c and for c by target b before a (see the file comment).
const DISPUTE2 = {
  survivors: survivorsHex([f]),
  // Causes: d empty; then f {b,a}, c {d}, then b {c} before a {c} by target.
  causes: causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true]]),
};
const IGNORE2 = {
  survivors: survivorsHex([f]),
  causes: causesHex([[f, [], []]]),
  decisions: decisionsHex([[b, f, "ignore", false], [a, f, "ignore", false]]),
};

describe("§11 six links to one decision", () => {
  test("the bodies, questions, pins, responses and three fallbacks' relations, by hand", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    const t = twenty(ORIGINAL);
    published("Questions", t.map((x) => qLR(x.comp, x.role, x.t)).join(""));
    published("Pins", t.map((x) => stipulated(qLR(x.comp, x.role, x.t), x.resp).pin).join(""));
    published("Responses", t.map((x) => x.resp).join(""));
    assert.deepEqual(t.map((x, p) => (x.resp === NEG_EMPTY ? -1 : p)).filter((p) => p >= 0), [0, 1, 2, 3, 6, 10, 15]);
    published("Empty survivors", SUPPRESS2.survivors);
    published("Two roles suppress causes", SUPPRESS2.causes);
    published("Two roles suppress decisions", SUPPRESS2.decisions);
    published("Two roles dispute survivors", DISPUTE2.survivors);
    published("Two roles dispute causes", DISPUTE2.causes);
    published("Two roles dispute decisions", DISPUTE2.decisions);
    published("Two roles dispute survivors", IGNORE2.survivors);
    published("Two roles ignore causes", IGNORE2.causes);
    published("Two roles ignore decisions", IGNORE2.decisions);
    // The table's own dispute column (c → a row 3, c → b row 4) encodes to another digest.
    const tableOrder = decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, a, "dispute", true], [c, b, "dispute", true]]);
    assert.notEqual(sha(tableOrder), PUBLISHED["Two roles dispute decisions"]![1]);
  });

  for (const rule of ["suppress", "dispute"] as const) {
    test(`${rule}: twenty questions, ten rows, seven occurrences, five decisions, thirteen misses, 25,178 octets`, () => {
      const w = twoPaths();
      const meter = new DemandsWork();
      const run = ok(correct(dOf(f), ROLES2(), rule, null, w.slot, meter));
      const want = rule === "suppress" ? SUPPRESS2 : DISPUTE2;
      const misses = twenty(ORIGINAL).map((x, p) => (x.resp === NEG_EMPTY ? p : -1)).filter((p) => p >= 0);
      // Suppress rows: c>b 0, c>a 1, b>f 2, d>c 3, a>f 4. Dispute rows: b>f 0, d>c 1, a>f 2, c>b 3, c>a 4.
      // Source causes rows: suppress causes b,d,a,f,c; dispute causes d,f,c,b,a.
      const rows = rule === "suppress"
        ? [["c>b", rule, false, 4, OCC.cb], ["c>a", rule, false, 4, OCC.ca], ["b>f", rule, true, 0, OCC.bf], ["d>c", rule, true, 1, OCC.dc], ["a>f", rule, true, 2, OCC.af]]
        : [["b>f", rule, true, 3, OCC.bf], ["d>c", rule, true, 0, OCC.dc], ["a>f", rule, true, 4, OCC.af], ["c>b", rule, true, 2, OCC.cb], ["c>a", rule, true, 2, OCC.ca]];
      assert.deepEqual(trace(run, twoName(ORIGINAL)), { visits: ["f", "a", "b", "c", "d"], misses, ...want, rows });
      assert.equal(misses.length, 13);
      assert.equal(questionsOf(run).join(""), published("Questions", questionsOf(run).join("")));
      const octets = twenty(ORIGINAL).reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), y.resp, y.bodies), 0);
      assert.deepEqual([octets, meter.octets, meter.demands], [25_178, 25_178, 20]);
      const cw = meter.correct;
      assert.deepEqual([cw.traversal.visits, cw.traversal.received, cw.pairs, cw.followed, cw.occurrences, cw.links, cw.joined],
        [5, 10, 5, 5, 7, 10, 5]);
      // Standing looks up each reached target once; one group per reached target.
      assert.deepEqual([cw.standing.lookups, cw.groups, cw.standing.calls, cw.traversal.rowChecks], [5, 5, 1, 1]);
      assert.equal(checkLinks(run), 10);
      // Each component gets just two questions at c.
      assert.deepEqual(calls(w.log, "pins").slice(12, 16).map((x) => [x.route, x.arg]),
        [["L", clean(qLR("L", "quotes", c))], ["R", clean(qLR("R", "quotes", c))], ["L", clean(qLR("L", "uses", c))], ["R", clean(qLR("R", "uses", c))]]);
      // The role and context of an occurrence are recoverable through its actual row: a at 2 via quotes with Some("c").
      const k = rule === "suppress" ? 4 : 2;
      const [, , o2] = correctionOccurrences(run, k);
      const l = o2!.links[1]!;
      assert.deepEqual(correctionDemandOf(run, l.demand), { visit: 0, role: 0, component: 1, rows: 2 });
      const actual = pointerAt(demandAt(inspectCorrection(run).demands, l.demand), l.row);
      assert.deepEqual([actual.role, actual.context, actual.position], ["quotes", "c", 2]);
    });
  }

  test("ignore: visit f alone; four demands with hits; all seven links; two decisions, no source rows; 6,461 octets", () => {
    const w = twoPaths();
    const meter = new DemandsWork();
    const run = ok(correct(dOf(f), ROLES2(), "ignore", null, w.slot, meter));
    assert.deepEqual(trace(run, twoName(ORIGINAL)), {
      visits: ["f"], misses: [], ...IGNORE2, rows: [["b>f", "ignore", false, null, OCC.bf], ["a>f", "ignore", false, null, OCC.af]],
    });
    const octets = twenty(ORIGINAL).slice(0, 4).reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), y.resp, y.bodies), 0);
    assert.deepEqual([octets, meter.octets, meter.demands], [6_461, 6_461, 4]);
    assert.deepEqual([meter.correct.pairs, meter.correct.followed, meter.correct.occurrences, meter.correct.links], [2, 0, 4, 7]);
    assert.equal(checkLinks(run), 7);
  });

  test("the reversed slot: suppress and dispute visit f,b,a,c,d with each link at the same component and occurrence; ignore visits f", () => {
    const routes = (run: Correction) => {
      const fld = inspectCorrection(run);
      return Array.from({ length: fld.pairs }, (_, k) => correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => {
        const at = correctionDemandOf(run, l.demand);
        const e = demandAt(fld.demands, l.demand);
        assert.ok(e.mode === "strict");
        return `${fld.names[at.component]}/${hex(encodeRequest(e.request))}/${l.row}`;
      }).sort()]));
    };
    for (const rule of ["suppress", "dispute", "ignore"] as const) {
      const one = ok(correct(dOf(f), ROLES2(), rule, null, twoPaths(ORIGINAL, "LR").slot));
      const rl = twoPaths(ORIGINAL, "RL");
      const two = ok(correct(dOf(f), ROLES2(), rule, null, rl.slot));
      const [x, y] = [trace(one, twoName(ORIGINAL)), trace(two, twoName(ORIGINAL))];
      assert.deepEqual(y.visits, rule === "ignore" ? ["f"] : ["f", "b", "a", "c", "d"], rule);
      assert.deepEqual([y.survivors, y.causes, y.decisions], [x.survivors, x.causes, x.decisions], rule);
      assert.deepEqual(routes(two), routes(one), rule);
      checkLinks(two);
      if (rule !== "ignore") {
        // c is asked once per role and store.
        for (const comp of ["L", "R"] as const) for (const role of ["quotes", "uses"]) {
          assert.equal(calls(rl.log, "answer").filter((z) => z.arg === clean(qLR(comp, role, c))).length, 1);
        }
        // Under R,L: visit f 0–3, b 4–7, a 8–11, c 12–15, d 16–19; R before L. c → a at L's uses at a: (8 + 2 + 1, 0).
        const ca = y.rows.find((r) => r[0] === "c>a")!;
        assert.deepEqual(ca[4], [[0, [[11, 0]]]]);
      }
    }
  });

  test("uses alone, the empty Text, zero roles, empty D and c also seeded", () => {
    // Uses alone, suppress: visits f,a,c,d; demands f 0–1, a 2–3, c 4–5, d 6–7. Rows: c>a ineffective, then d>c, a>f.
    const u = ok(correct(dOf(f), rolesOf("uses"), "suppress", null, twoPaths().slot));
    assert.deepEqual(trace(u, twoName(ORIGINAL)), {
      visits: ["f", "a", "c", "d"], misses: [3, 4, 6, 7], survivors: survivorsHex([]),
      // Causes: d, a empty by target; then c {d} before f {a} since d (66…) precedes a (6f…).
      causes: causesHex([[d, [], []], [a, [], []], [c, [d], []], [f, [a], []]]),
      decisions: decisionsHex([[c, a, "suppress", false], [d, c, "suppress", true], [a, f, "suppress", true]]),
      rows: [["c>a", "suppress", false, 2, [[0, [[2, 0]]]]], ["d>c", "suppress", true, 0, [[0, [[5, 0]]]]],
        ["a>f", "suppress", true, 1, [[0, [[0, 0], [1, 0]]], [1, [[0, 1], [1, 1]]]]]],
    });
    // The empty Text: both components asked at f, both miss; f stands with an empty causes row.
    const e = twoPaths(ORIGINAL, "LR", (s) => { for (const comp of ["L", "R"] as const) offerFresh(s[comp], qLR(comp, "", f), NEG_EMPTY); });
    assert.deepEqual(trace(ok(correct(dOf(f), rolesOf(""), "suppress", null, e.slot)), twoName(ORIGINAL)), {
      visits: ["f"], misses: [0, 1], survivors: survivorsHex([f]), causes: causesHex([[f, [], []]]), decisions: decisionsHex([]), rows: [],
    });
    assert.deepEqual(calls(e.log, "pins").map((x) => x.arg), [clean(qLR("L", "", f)), clean(qLR("R", "", f))]);
    // Zero roles: no visits, no requests; D is reached and judged.
    const z = twoPaths();
    const zm = new DemandsWork();
    assert.deepEqual(trace(ok(correct(dOf(f), rolesOf(), "suppress", null, z.slot, zm)), twoName(ORIGINAL)), {
      visits: [], misses: [], survivors: survivorsHex([f]), causes: causesHex([[f, [], []]]), decisions: decisionsHex([]), rows: [],
    });
    // Empty D: no requests and three empty relations.
    assert.deepEqual(trace(ok(correct(dOf(), ROLES2(), "suppress", null, z.slot, zm)), twoName(ORIGINAL)), {
      visits: [], misses: [], survivors: survivorsHex([]), causes: causesHex([]), decisions: decisionsHex([]), rows: [],
    });
    assert.deepEqual([z.log.length, zm.demands, zm.correct.traversal.rowChecks, zm.correct.traversal.columns, zm.correct.standing.calls, zm.correct.groups],
      [0, 0, 0, 4, 2, 1]);
    // c seeded too: visits f,c,a,b,d; the same relations but no survivor; c's pairs at a (10,0) and b (14,0), d at c (7,0).
    const both = ok(correct(dOf(f, c), ROLES2(), "suppress", null, twoPaths().slot));
    const tb = trace(both, twoName(ORIGINAL));
    assert.deepEqual([tb.visits, tb.survivors, tb.causes, tb.decisions], [["f", "c", "a", "b", "d"], survivorsHex([]), SUPPRESS2.causes, SUPPRESS2.decisions]);
    assert.deepEqual(tb.rows.map((r) => [r[0], r[4]]), [["c>b", [[1, [[14, 0]]]]], ["c>a", [[0, [[10, 0]]]]], ["b>f", OCC.bf], ["d>c", [[0, [[7, 0]]]]], ["a>f", OCC.af]]);
    checkLinks(both);
  });

  test("a's position 0 with context Some(\"c\"): rebuilt bodies and evidence, a new decision order, 25,186 octets", () => {
    const V = VARIANT.refs as typeof ORIGINAL.refs & { f: string; a: string; b: string; c: string; d: string };
    assert.equal(V.f, f);
    assert.equal(V.b, b);
    assert.notEqual(V.a, a);
    // The uses answer at f now has a at 1 (None) before a at 0 (Some "c").
    const uses = answerAt(VARIANT, "L", "uses", V.f);
    assert.equal(uses.resp, response(RT, POINTER_T, [row(roleKey("uses", V.f), pointer(null, 1, V.a, "uses", tg.ref(V.f))),
      row(roleKey("uses", V.f), pointer("c", 0, V.a, "uses", tg.ref(V.f)))]));
    const octets = twenty(VARIANT).reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), y.resp, y.bodies), 0);
    assert.equal(octets, 25_186);
    // The decision order under dispute by 08 §6: all dispute and effective, so by source then target.
    const pairs: [string, string][] = [[V.a, V.f], [V.b, V.f], [V.c, V.a], [V.c, V.b], [V.d, V.c]];
    const ordered = pairs.slice().sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : 1));
    const name = twoName(VARIANT);
    assert.equal(ordered.findIndex(([s, t]) => s === V.a && t === V.f), 4, "a → f moves from row 2 to row 4");
    const w = twoPaths(VARIANT);
    const meter = new DemandsWork();
    const run = ok(correct(dOf(V.f), ROLES2(), "dispute", null, w.slot, meter));
    const tr = trace(run, name);
    assert.equal(tr.decisions, decisionsHex(ordered.map(([s, t]) => [s, t, "dispute", true])));
    assert.deepEqual(tr.rows.map((r) => r[0]), ordered.map(([s, t]) => `${name(s)}>${name(t)}`));
    assert.equal(meter.octets, 25_186);
    // a → f: positions 0,1,2; position 0 is now local row 1 of demands 2 and 3, position 1 local row 0.
    assert.deepEqual(tr.rows[4]![4], [[0, [[2, 1], [3, 1]]], [1, [[2, 0], [3, 0]]], [2, [[0, 0], [1, 1]]]]);
    assert.deepEqual(correctionRow(run, 2, 0), { decision: 4, occurrence: 1, position: 1 });
    assert.deepEqual(correctionRow(run, 2, 1), { decision: 4, occurrence: 0, position: 0 });
    checkLinks(run);
  });

  test("equal coordinates under two names and repeated deliveries; a landed projection of decisions", () => {
    // X and Y share L's coordinates, each its own route: a → f lists both names at f.
    const log: Call[] = [];
    const X = store();
    const Y = store();
    const uf = answerAt(ORIGINAL, "L", "uses", f);
    for (const s of [X, Y]) {
      offerFresh(s, qLR("L", "uses", f), uf.resp, uf.bodies);
      offerFresh(s, qLR("L", "uses", a), NEG_EMPTY);
    }
    const run = ok(correct(dOf(f), rolesOf("uses"), "suppress", null, [column("X", coords("4c", "01"), X, log), column("Y", coords("4c", "01"), Y, log)]));
    assert.deepEqual(calls(log, "answer").map((x) => x.route), ["X", "Y", "X", "Y"]);
    assert.deepEqual(trace(run, twoName(ORIGINAL)).rows, [["a>f", "suppress", true, 0, [[0, [[0, 0], [1, 0]]], [1, [[0, 1], [1, 1]]]]]]);
    checkLinks(run);
    // Repeated and permuted candidates and repeated seeds and roles give the same run.
    const base = trace(ok(correct(dOf(f), ROLES2(), "suppress", null, twoPaths().slot)), twoName(ORIGINAL));
    const t = twenty(ORIGINAL);
    const again = twoPaths(ORIGINAL, "LR", (s) => {
      s.R.answers.set(clean(qLR("R", "quotes", f)), () => ({ response: unhex(t[1]!.resp), candidates: [ORIGINAL.bytes.a!, ORIGINAL.bytes.b!, ORIGINAL.bytes.a!] }));
      s.L.answers.set(clean(qLR("L", "uses", f)), () => ({ response: unhex(t[2]!.resp), candidates: [ORIGINAL.bytes.a!, ORIGINAL.bytes.a!] }));
    });
    assert.deepEqual(trace(ok(correct(dOf(f, f), rolesOf("uses", "quotes", "uses"), "suppress", null, again.slot)), twoName(ORIGINAL)), base);
    // A landed projection reads the decisions relation as it is: the distinct sources.
    const decisions = inspectStanding(correctionStanding(ok(correct(dOf(f), ROLES2(), "suppress", null, twoPaths().slot)))).decisions;
    const op = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["row"], "source"]]]]], [["R", "relation", inspectValue(decisions).type]]);
    assert.ok(op.ok);
    const projected = runOperation(op.operation, [["R", decisions]]);
    assert.ok(projected.ok);
    assert.equal(bytesOf(projected.run.result), survivorsHex([b, d, a, c]));
  });
});

/** The role, context and position of the actual Pointer at a local row of a strict demand's own response. */
function pointerAt(e: ReturnType<typeof demandAt>, j: number) {
  assert.ok(e.mode === "strict");
  const rows = inspectValue(inspectResponse(e.response).value).value as readonly (readonly (readonly [string, ValueInput])[])[];
  const value = new Map(rows[j]!.find(([k]) => k === "value")![1] as readonly (readonly [string, ValueInput])[]);
  const ctx = value.get("context") as { kind: "none" } | { kind: "some"; value: { kind: "text"; value: string } };
  return {
    role: (value.get("role") as { value: string }).value,
    context: ctx.kind === "none" ? null : ctx.value.value,
    position: Number((value.get("position") as { numerator: bigint }).numerator),
  };
}

// ---------------------------------------------------------------------------------------------
// Evidence 3: §7 constant cases, every §11 conflict and loss, in both slot orders

// Two unequal bodies by K without times, one note pointer each with no context.
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
/** File both notes at one symbolic address in the identity comparison only. */
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
const ALL_RULES = ["suppress", "dispute", "ignore"] as const;

// §7: S = A union B, D = {d7}; A returns n7 negating d7, B lacks a response for the same key.
const D7 = unhex(bodyHex({ pointers: [["finding", tg.text("d"), null]] }));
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
  const A = column("A", coords("41", "01"), S.A, log);
  const B = column("B", coords("42", "01"), S.B, log);
  return { log, AB: [A, B], BA: [B, A] };
}
const conflictAtN7 = (s: { A: Store; B: Store }) =>
  s.A.answers.set(clean(qAB("A", n7)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
const restoreB = (s: { A: Store; B: Store }) => offerFresh(s.B, qAB("B", d7), NEG_EMPTY);
const askedAt = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));

describe("§7 where exploration stops under a constant rule", () => {
  for (const order of ["AB", "BA"] as const) {
    test(`${order}: B's missing response; the pair witnessed in A is still followed to a conflict at n`, () => {
      for (const rule of ["suppress", "dispute"] as const) {
        const plain = section7();
        assert.equal(reason(correct(dOf(d7), NEGATES(), rule, null, plain[order])), "incomplete", rule);
        assert.ok(askedAt(plain.log, qAB("A", n7), qAB("B", n7)), "n is reached through A");
        const sym = section7(conflictAtN7);
        assert.equal(outcome(runCorrect(dOf(d7), NEGATES(), rule, null, sym[order], new DemandsWork(), notesCollide)), "identity-conflict", rule);
        assert.equal(reason(correct(dOf(d7), NEGATES(), rule, null, section7(conflictAtN7)[order])), "incomplete", rule);
      }
      // Ignore cannot reach n: still incomplete for B's missing response, never identity-conflict.
      const ig = section7(conflictAtN7);
      assert.equal(outcome(runCorrect(dOf(d7), NEGATES(), "ignore", null, ig[order], new DemandsWork(), notesCollide)), "incomplete");
      assert.ok(!askedAt(ig.log, qAB("A", n7), qAB("B", n7)));
    });

    test(`${order}: with B's complete response a constant ignore leaves the conflict behind n unreachable; seeding n reaches it`, () => {
      const ig = section7((s) => { restoreB(s); conflictAtN7(s); });
      const symbolic = runCorrect(dOf(d7), NEGATES(), "ignore", null, ig[order], new DemandsWork(), notesCollide);
      assert.deepEqual(Object.keys(symbolic), ["outcome"], "a symbolic run returns only its outcome, even when it passes");
      assert.equal(outcome(symbolic), "passed");
      assert.ok(!askedAt(ig.log, qAB("A", n7), qAB("B", n7)));
      const run = ok(correct(dOf(d7), NEGATES(), "ignore", null, section7((s) => { restoreB(s); conflictAtN7(s); })[order]));
      const name = (h: string) => (h === d7 ? "d" : h === n7 ? "n" : h);
      const t = trace(run, name);
      assert.deepEqual([t.visits, t.survivors, t.rows.map((r) => [r[0], r[1], r[3]])], [["d"], survivorsHex([d7]), [["n>d", "ignore", null]]]);
      const seeded = section7((s) => { restoreB(s); conflictAtN7(s); });
      assert.equal(outcome(runCorrect(dOf(d7, n7), NEGATES(), "ignore", null, seeded[order], new DemandsWork(), notesCollide)), "identity-conflict");
      // Under suppress the same complete bindings reach the conflict through the pair.
      const sup = section7((s) => { restoreB(s); conflictAtN7(s); });
      assert.equal(outcome(runCorrect(dOf(d7), NEGATES(), "suppress", null, sup[order], new DemandsWork(), notesCollide)), "identity-conflict");
    });

    test(`${order}: losing the only valid route by a wrong digest or a missing proof; the kept candidate n never rescues it`, () => {
      const wrong = (s: { A: Store; B: Store }) => { conflictAtN7(s); offer(s.A, qAB("A", d7), stipulated(qAB("A", d7), NEG_EMPTY), AT_D7, [N7]); };
      const unproved = (s: { A: Store; B: Store }) => { conflictAtN7(s); offer(s.A, qAB("A", d7), stipulated(qAB("A", d7), AT_D7), AT_D7, [N7], { o: [] }); };
      for (const vary of [wrong, unproved]) for (const rule of ALL_RULES) {
        const x = section7(vary);
        assert.equal(outcome(runCorrect(dOf(d7), NEGATES(), rule, null, x[order], new DemandsWork(), notesCollide)), "incomplete", rule);
        assert.ok(!askedAt(x.log, qAB("A", n7), qAB("B", n7)), "the deeper lookup disappears");
      }
    });
  }
});

describe("§11 conflicts and losses at Withdraw and in the two-role graph", () => {
  // The notes as unused candidates beside M's committed empty answer at n (question 14).
  const conflictAtN = (s: { M: Store; A: Store }) => s.M.answers.set(clean(Q14), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
  const drop16 = (s: { M: Store; A: Store }) => s.A.answers.set(clean(Q16), () => ({ response: null, candidates: [] }));
  for (const order of ["MA", "AM"] as const) {
    test(`${order}: without 16's response M's row at b still reaches the conflict at n under suppress and dispute, not under ignore`, () => {
      for (const rule of ["suppress", "dispute"] as const) {
        const w = handoff("withdraw", (s) => { drop16(s); conflictAtN(s); });
        assert.equal(outcome(runCorrect(DAB(), NEGATES(), rule, null, w[order], new DemandsWork(), notesCollide)), "identity-conflict", rule);
        assert.equal(reason(correct(DAB(), NEGATES(), rule, null, handoff("withdraw", (s) => { drop16(s); conflictAtN(s); })[order])), "incomplete", rule);
      }
      const ig = handoff("withdraw", (s) => { drop16(s); conflictAtN(s); });
      assert.equal(outcome(runCorrect(DAB(), NEGATES(), "ignore", null, ig[order], new DemandsWork(), notesCollide)), "incomplete");
      assert.ok(!askedAt(ig.log, Q14, Q17));
      const seeded = handoff("withdraw", (s) => { drop16(s); conflictAtN(s); });
      assert.equal(outcome(runCorrect(dOf(ma, mb, n), NEGATES(), "ignore", null, seeded[order], new DemandsWork(), notesCollide)), "identity-conflict");
    });
  }

  /** R's quotes request at d supplies both notes as unused candidates beside its committed empty answer. */
  const notesAtD = (s: { L: Store; R: Store }) => s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
  /** L's uses request about a: commit to and supply an empty response. c's body at b proves the omission. */
  const omitAtA = (s: { L: Store; R: Store }) => offerFresh(s.L, qLR("L", "uses", a), NEG_EMPTY);
  const withheldA = (s: { L: Store; R: Store }, cands: Uint8Array[] = [ORIGINAL.bytes.c!]) =>
    s.L.answers.set(clean(qLR("L", "uses", a)), () => ({ response: null, candidates: cands }));
  const withheldB = (s: { L: Store; R: Store }) => s.L.answers.set(clean(qLR("L", "uses", b)), () => ({ response: null, candidates: [ORIGINAL.bytes.c!] }));
  const atD = [qLR("L", "quotes", d), qLR("R", "quotes", d), qLR("L", "uses", d), qLR("R", "uses", d)];
  const atC = [qLR("L", "quotes", c), qLR("R", "quotes", c), qLR("L", "uses", c), qLR("R", "uses", c)];
  const sym = (rule: Fallback, seeds: Value, slot: Column[]) => outcome(runCorrect(seeds, ROLES2(), rule, null, slot, new DemandsWork(), notesCollide));

  for (const order of ["LR", "RL"] as const) {
    test(`${order}: the conflict behind an omission, under suppress and dispute; exact reach with and without symbolic notes`, () => {
      for (const rule of ["suppress", "dispute"] as const) {
        const real = twoPaths(ORIGINAL, order, omitAtA);
        const meter = new DemandsWork();
        assert.equal(reason(correct(dOf(f), ROLES2(), rule, null, real.slot, meter)), "incomplete", rule);
        assert.equal(calls(real.log, "answer").length, 20, "exploration finished, both questions at d included");
        assert.ok(askedAt(real.log, ...atD));
        assert.equal(meter.correct.standing.calls, 0, "standing never runs after a failed check");
        assert.equal(sym(rule, dOf(f), twoPaths(ORIGINAL, order, (s) => { omitAtA(s); notesAtD(s); }).slot), "identity-conflict", rule);
        assert.equal(reason(correct(dOf(f), ROLES2(), rule, null, twoPaths(ORIGINAL, order, (s) => { omitAtA(s); notesAtD(s); }).slot)), "incomplete", rule);
        // The response at a withheld: the conflict is reached by way of b, also with one note at the failed request about a.
        assert.equal(sym(rule, dOf(f), twoPaths(ORIGINAL, order, (s) => { withheldA(s); notesAtD(s); }).slot), "identity-conflict", rule);
        const split = twoPaths(ORIGINAL, order, (s) => {
          withheldA(s, [ORIGINAL.bytes.c!, NOTE1]);
          s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE2] }));
        });
        assert.equal(sym(rule, dOf(f), split.slot), "identity-conflict", rule);
        // Withhold both: no valid row reaches c or d; neither is asked. Seeding c reaches the conflict again.
        const cut = twoPaths(ORIGINAL, order, (s) => { withheldA(s); withheldB(s); notesAtD(s); });
        assert.equal(sym(rule, dOf(f), cut.slot), "incomplete", rule);
        assert.ok(!askedAt(cut.log, ...atC, ...atD));
        assert.equal(sym(rule, dOf(f, c), twoPaths(ORIGINAL, order, (s) => { withheldA(s); withheldB(s); notesAtD(s); }).slot), "identity-conflict", rule);
        // An inventory disagreement at one early question still lets the conflict at d win.
        const changed = (s: { L: Store; R: Store }) => offerFresh(s.R, qLR("R", "quotes", f), twenty(ORIGINAL)[1]!.resp, [ORIGINAL.bytes.b!, ORIGINAL.bytes.a!], "02", "02");
        assert.equal(reason(correct(dOf(f), ROLES2(), rule, null, twoPaths(ORIGINAL, order, changed).slot)), "incomplete", rule);
        assert.equal(sym(rule, dOf(f), twoPaths(ORIGINAL, order, (s) => { changed(s); notesAtD(s); }).slot), "identity-conflict", rule);
      }
    });

    test(`${order}: under ignore with f alone none of those changes is visible; seeding c cannot reach d`, () => {
      for (const vary of [omitAtA, (s: { L: Store; R: Store }) => withheldA(s), (s: { L: Store; R: Store }) => { withheldA(s); withheldB(s); }]) {
        const x = twoPaths(ORIGINAL, order, (s) => { vary(s); notesAtD(s); });
        assert.equal(sym("ignore", dOf(f), x.slot), "passed");
        assert.ok(!askedAt(x.log, ...atD));
        assert.equal(reason(correct(dOf(f), ROLES2(), "ignore", null, twoPaths(ORIGINAL, order, (s) => { vary(s); notesAtD(s); }).slot)), "passed");
        const y = twoPaths(ORIGINAL, order, (s) => { vary(s); notesAtD(s); });
        assert.equal(sym("ignore", dOf(f, c), y.slot), "passed");
        assert.ok(askedAt(y.log, ...atC) && !askedAt(y.log, ...atD), "c is asked, d never");
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: checks before any call out, host shapes, ownership, inspection and a long chain

describe("checks, host shapes and ownership", () => {
  const boom = new Error("touched");
  const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  const isType = (fn: () => unknown, label: string) => assert.throws(fn, (e) => e instanceof TypeError && e !== boom, label);
  const good = (name: string) => column(name, coords("4c", "01"), store(), []);

  test("an invalid fallback throws TypeError before the slot is read, even on empty operands", () => {
    const bad: unknown[] = ["allow", "Ignore", " ignore", "suppress\u0000", "", undefined, null, 1, true, {}, new String("ignore"), ["dispute"], Symbol("ignore")];
    for (const x of bad) {
      for (const [s, r] of [[dOf(), rolesOf()], [dOf(f), rolesOf("uses")]] as const) {
        isType(() => correct(s, r, x as Fallback, null, untouchable() as unknown as Column[]), String(typeof x === "symbol" ? "symbol" : x));
      }
    }
    const reads: string[] = [];
    const counted = new Proxy(good("L"), { get: (t, k, rr) => { reads.push(String(k)); return Reflect.get(t, k, rr); } });
    isType(() => correct(dOf(), rolesOf(), "allow" as Fallback, null, [counted]), "allow");
    assert.deepEqual(reads, []);
  });

  test("handles, meter, schemas and clock fail before the slot; every column is checked even for empty operands", () => {
    const slot = untouchable() as unknown as Column[];
    isType(() => correct({} as Value, rolesOf("uses"), "suppress", null, slot), "forged D");
    isType(() => correct(dOf(), {} as Value, "suppress", null, slot), "forged roles");
    isType(() => correct(dOf(), rolesOf(), "suppress", null, slot, {} as DemandsWork), "forged meter");
    isType(() => correct(rolesOf("x"), rolesOf(), "suppress", null, slot), "D of another schema");
    isType(() => correct(dOf(), dOf(), "suppress", null, slot), "roles of another schema");
    isType(() => correct(dOf(), rolesOf(), "suppress", 1 as unknown as bigint, slot), "a Number clock");
    for (const [s, r] of [[dOf(), rolesOf()], [dOf(f), rolesOf()], [dOf(), rolesOf("uses")]] as const) {
      isType(() => correct(s, r, "ignore", null, []), "zero columns");
      isType(() => correct(s, r, "ignore", null, [good("L"), { ...good("R"), name: 7 } as unknown as Column]), "a bad last name");
      isType(() => correct(s, r, "ignore", null, [good("L"), { ...good("R"), revision: "01" } as unknown as Column]), "a bad last revision");
      isType(() => correct(s, r, "ignore", null, [good("L"), good("L")]), "duplicate names");
      const { answer: _drop, ...noAnswer } = good("R");
      isType(() => correct(s, r, "ignore", null, [good("L"), noAnswer as Column]), "no answer function");
    }
    // Hostile getters: each column field once, in order; a getter's own error propagates.
    const reads: string[] = [];
    const base = good("L");
    const counted = new Proxy(base, { get: (t, k, rr) => { reads.push(String(k)); return Reflect.get(t, k, rr); } });
    assert.ok(ok(correct(dOf(), rolesOf("uses"), "dispute", null, [counted])));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"]);
    const thrower = new Proxy(base, { get: (t, k, rr) => { if (k === "answer") throw boom; return Reflect.get(t, k, rr); } });
    assert.throws(() => correct(dOf(), rolesOf(), "ignore", null, [thrower]), (e) => e === boom);
  });

  test("forged runs throw TypeError; bad inspection positions RangeError", () => {
    const run = ok(correct(DAB(), NEGATES(), "suppress", null, handoff("withdraw").MA));
    for (const g of [inspectCorrection, correctionMisses, correctionStanding] as ((x: unknown) => unknown)[]) {
      assert.throws(() => g({}), TypeError);
      assert.throws(() => g(Object.create(run)), TypeError);
    }
    assert.ok(!isCorrection({}));
    for (const bad of [-1, 3, 0.5, "0", NaN]) assert.throws(() => correctionVisit(run, bad as number), RangeError);
    assert.throws(() => correctionDemand(run, 0, 1, 0), RangeError);
    assert.throws(() => correctionDemand(run, 0, 0, 2), RangeError);
    assert.throws(() => correctionDemandOf(run, 6), RangeError);
    assert.throws(() => correctionOccurrences(run, 1), RangeError);
    // A completed miss has no row.
    assert.throws(() => correctionRow(run, 1, 0), RangeError);
    assert.throws(() => correctionRow(run, 0, 1), RangeError);
  });

  test("altered earlier replies, future routes and inspection copies cannot change the run; armed callbacks stay silent during inspection", () => {
    const armed = { on: false };
    const w = twoPaths(ORIGINAL, "LR", () => {}, armed);
    const resp = unhex(twenty(ORIGINAL)[0]!.resp);
    const cands: Uint8Array[] = [ORIGINAL.bytes.a!.slice()];
    let hits = 0;
    const slot = w.slot.slice();
    w.S.L.answers.set(clean(qLR("L", "quotes", f)), () => ({ response: resp, candidates: cands }));
    const original = w.S.L.pins.get(clean(qLR("L", "quotes", a)))!;
    w.S.L.pins.set(clean(qLR("L", "quotes", a)), () => {
      hits += 1;
      resp.fill(0);
      cands[0]!.fill(0);
      cands.push(NOTE1);
      slot.length = 0;
      (w.slot[0] as { source: Uint8Array }).source.fill(0);
      return original();
    });
    const run = ok(correct(dOf(f), ROLES2(), "suppress", null, slot));
    assert.equal(hits, 1);
    armed.on = true;
    const before = trace(run, twoName(ORIGINAL));
    assert.equal(before.decisions, SUPPRESS2.decisions);
    checkLinks(run);
    inspectCorrection(run).names.push("Z");
    correctionVisit(run, 0).fill(0);
    correctionMisses(run).push(99);
    correctionOccurrences(run, 4)[0]!.links.length = 0;
    assert.deepEqual(trace(run, twoName(ORIGINAL)), before);
    assert.deepEqual(inspectCorrection(run).names, ["L", "R"]);
  });

  test("nested and repeated calls on one meter keep their own state and limits; thrown errors propagate unchanged", () => {
    const meter = new DemandsWork();
    let inner: CorrectionResult | null = null;
    const w = handoff("withdraw");
    const outer = twoPaths(ORIGINAL, "LR", (s) => {
      const original = s.L.pins.get(clean(qLR("L", "quotes", f)))!;
      s.L.pins.set(clean(qLR("L", "quotes", f)), () => {
        inner = correct(DAB(), NEGATES(), "suppress", null, w.MA, meter);
        return original();
      });
    });
    const run = ok(correct(dOf(f), ROLES2(), "suppress", null, outer.slot, meter));
    assert.equal(trace(run, twoName(ORIGINAL)).decisions, SUPPRESS2.decisions);
    assert.equal(trace(ok(inner!), handoffName).decisions, EXPECT.withdraw.decisions);
    assert.deepEqual([meter.correct.calls, meter.correct.traversal.visits, meter.demands, meter.correct.standing.calls, meter.correct.pairs], [2, 8, 26, 2, 6]);
    assert.equal(trace(ok(correct(dOf(f), ROLES2(), "suppress", null, twoPaths().slot, meter)), twoName(ORIGINAL)).decisions, SUPPRESS2.decisions);
    assert.equal(meter.correct.calls, 3);
    const failing = twoPaths(ORIGINAL, "LR", (s) => s.R.answers.set(clean(qLR("R", "uses", a)), () => { throw boom; }));
    assert.throws(() => correct(dOf(f), ROLES2(), "suppress", null, failing.slot), (e) => e === boom);
  });

  test("a signed chain of 32 suppressions with a final miss: one visit per Ref, one implied-row check, no lookup during inspection", () => {
    const specs: BodySpec[] = [{ pointers: [["finding", tg.text("chain"), null]] }];
    const refs = [sha(unhex(bodyHex(specs[0]!)))];
    for (let i = 1; i <= 32; i += 1) {
      specs.push({ pointers: [["uses", tg.ref(refs[i - 1]!), null]] });
      refs.push(sha(unhex(bodyHex(specs[i]!))));
    }
    const log: Call[] = [];
    const S = store();
    const armed = { on: false };
    const q = (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey("uses", t));
    refs.forEach((t, i) => {
      if (i === 32) offerFresh(S, q(t), NEG_EMPTY);
      else offerFresh(S, q(t), response(RT, POINTER_T, [row(roleKey("uses", t), pointer(null, 0, refs[i + 1]!, "uses", tg.ref(t)))]), [unhex(bodyHex(specs[i + 1]!))]);
    });
    const meter = new DemandsWork();
    const run = ok(correct(dOf(refs[0]!), rolesOf("uses"), "suppress", null, [column("W", coords("57", "01"), S, log, armed)], meter));
    armed.on = true;
    const name = (h: string) => `x${refs.indexOf(h)}`;
    const t = trace(run, name);
    assert.deepEqual(t.visits, refs.map((_, i) => `x${i}`));
    assert.deepEqual(t.misses, [32]);
    // x32 stands; standing alternates down the chain, so x0 (32 hops) stands.
    assert.equal(t.survivors, survivorsHex([refs[0]!]));
    assert.deepEqual([meter.correct.traversal.rowChecks, meter.correct.traversal.rowCheckEntries, meter.correct.traversal.visits, meter.correct.pairs], [1, 33, 33, 32]);
    assert.equal(checkLinks(run), 32);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: ceilings at the limit and one step over

const limited = (rule: Fallback, limits: Partial<typeof LIMITS>, seeds = DAB) => {
  const w = handoff("withdraw");
  try {
    return { r: reason(correctWithin(seeds(), NEGATES(), rule, null, w.MA, new DemandsWork(), { ...LIMITS, ...limits })), log: w.log };
  } catch (e) {
    if (!(e instanceof ExecutionLimit)) throw e;
    return { r: "limit", log: w.log };
  }
};

describe("ceilings at the limit and one step over", () => {
  test("Withdraw: six demands fit under suppress; at five reserving n stops after the two pin calls at b; four fit under ignore", () => {
    assert.equal(limited("suppress", { demands: 6 }).r, "passed");
    const five = limited("suppress", { demands: 5 });
    assert.equal(five.r, "limit");
    assert.deepEqual(calls(five.log, "pins").map((x) => x.arg), [clean(Q13), clean(Q16)]);
    assert.ok(!askedAt(five.log, Q12, Q15, Q14, Q17), "nothing asked at a or n");
    assert.equal(limited("ignore", { demands: 4 }).r, "passed");
    assert.equal(limited("ignore", { demands: 3 }).r, "limit");
  });

  test("Withdraw: 7,002 octets and 25 candidates fit independently; one short of each stops", () => {
    assert.equal(limited("suppress", { octets: 7_002 }).r, "passed");
    assert.equal(limited("suppress", { octets: 7_001 }).r, "limit");
    assert.equal(limited("suppress", { candidates: 25 }).r, "passed");
    assert.equal(limited("suppress", { candidates: 24 }).r, "limit");
  });

  test("one fraction allowance across visits: a position at the seed and a wide candidate at the next visit fit exactly; one more stops", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const run = (wn: number, wd: number) => {
      const seed = sha(unhex(bodyHex({ pointers: [["finding", tg.text("result"), null]] })));
      const C0 = unhex(bodyHex({ pointers: [["uses", tg.ref(seed), null]] }));
      const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] }));
      const S = store();
      const qs = (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey("uses", t));
      offerFresh(S, qs(seed), response(RT, POINTER_T, [row(roleKey("uses", seed), pointer(null, 0, sha(C0), "uses", tg.ref(seed)))]), [C0]);
      offerFresh(S, qs(sha(C0)), NEG_EMPTY, [wide]);
      const meter = new DemandsWork();
      return { go: () => correct(dOf(seed), rolesOf("uses"), "suppress", null, [column("W", coords("57", "01"), S, [])], meter), meter };
    };
    const fits = run(1_023, 1_025);
    ok(fits.go());
    assert.equal(1 + 1_023 * 1_025, FRACTION_BUDGET);
    assert.equal(fits.meter.work.fractions, FRACTION_BUDGET);
    assert.throws(() => run(1_024, 1_024).go(), ExecutionLimit);
  });

  test("zero roles: 16,382 isolated seeds fit on causes; 16,383 stop there", () => {
    const refs = (k: number) => Array.from({ length: k }, (_, i) => sha(Buffer.from(`seed ${i}`).toString("hex")));
    const meter = new DemandsWork();
    const run = ok(correct(dOf(...refs(16_382)), rolesOf(), "suppress", null, [column("W", coords("57", "01"), store(), [])], meter));
    assert.deepEqual([inspectCorrection(run).visits, meter.demands, meter.correct.standing.causeNodes], [0, 0, 8 + 4 * 16_382]);
    assert.equal(8 + 4 * 16_382, 65_536);
    assert.throws(() => correct(dOf(...refs(16_383)), rolesOf(), "suppress", null, [column("W", coords("57", "01"), store(), [])]),
      (e) => e instanceof ExecutionLimit && /standing output exceeds/.test(e.message));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: a Pointer union above 65,536 nodes is never built

describe("result size", () => {
  const SEED = sha(unhex(bodyHex({ pointers: [["finding", tg.text("result"), null]] })));
  const copies = (k: number, withContext: number): BodySpec =>
    ({ pointers: Array.from({ length: k }, (_, i) => ["x", tg.ref(SEED), i < withContext ? "c" : null] as const) });
  const answerFor = (spec: BodySpec, ref: string) => {
    const order = spec.pointers.map((p, i) => [p[2], i] as const)
      .sort((x, y) => ((x[0] === null) !== (y[0] === null) ? (x[0] === null ? -1 : 1) : x[1] - y[1]));
    return response(RT, POINTER_T, order.map(([ctx, i]) => row(roleKey("x", SEED), pointer(ctx, i, ref, "x", tg.ref(SEED)))));
  };
  function large(third: boolean) {
    const U1 = unhex(bodyHex(copies(5_460, 0)));
    const U2 = unhex(bodyHex(copies(5_461, 2)));
    const names = third ? ["X", "Y", "Z"] : ["X", "Y"];
    const src = (name: string) => Buffer.from(name).toString("hex");
    const slot = names.map((name) => {
      const S = store();
      const q = (t: string) => qHex(src(name), "01", "01", null, "incoming", RT, roleKey("x", t));
      if (name === "Y") offerFresh(S, q(SEED), answerFor(copies(5_461, 2), sha(U2)), [U2]);
      else offerFresh(S, q(SEED), answerFor(copies(5_460, 0), sha(U1)), [U1]);
      for (const t of [sha(U1), sha(U2)]) offerFresh(S, q(t), NEG_EMPTY);
      return column(name, coords(src(name), "01"), S, [], { on: false }, 100);
    });
    return { slot, u1: sha(U1), u2: sha(U2) };
  }

  test("two contexts in the second body: a union of 65,537 nodes is not needed; two decisions and 10,921 occurrences; a third name keeps 16,381 links", () => {
    assert.equal(9 + 6 * 10_921 + 2, 65_537);
    const two = large(false);
    const meter = new DemandsWork();
    const run = ok(correct(dOf(SEED), rolesOf("x"), "suppress", null, two.slot, meter));
    const fld = inspectCorrection(run);
    assert.deepEqual([fld.visits, demandCount(fld.demands), fld.pairs, fld.occurrences, fld.links], [3, 6, 2, 10_921, 10_921]);
    // Both suppressions act; their order is by source Ref.
    const rowOf = (u: string) => (u === [two.u1, two.u2].sort()[0] ? 0 : 1);
    const y = rowOf(two.u2);
    const occ = correctionOccurrences(run, y);
    assert.equal(occ.length, 5_461);
    // Y is demand 1. Its None rows are positions 2..5460 at local rows 0..5458; then Some at 0 and 1.
    assert.deepEqual(occ.slice(0, 3).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]), [[0, [[1, 5_459]]], [1, [[1, 5_460]]], [2, [[1, 0]]]]);
    assert.deepEqual(correctionRow(run, 1, 5_459), { decision: y, occurrence: 0, position: 0 });
    assert.deepEqual(correctionRow(run, 1, 5_460), { decision: y, occurrence: 1, position: 1 });
    assert.deepEqual(correctionRow(run, 1, 0), { decision: y, occurrence: 2, position: 2 });
    assert.deepEqual(correctionRow(run, 0, 5_459), { decision: 1 - y, occurrence: 5_459, position: 5_459 });
    assert.deepEqual(correctionMisses(run), [2, 3, 4, 5]);
    // Both context-bearing rows lead to their actual Pointer with Some("c").
    for (const j of [5_459, 5_460]) assert.deepEqual(pointerAt(demandAt(fld.demands, 1), j).context, "c");
    const three = large(true);
    const run3 = ok(correct(dOf(SEED), rolesOf("x"), "suppress", null, three.slot));
    const f3 = inspectCorrection(run3);
    assert.deepEqual([f3.visits, demandCount(f3.demands), f3.pairs, f3.occurrences, f3.links], [3, 9, 2, 10_921, 16_381]);
    const x = correctionOccurrences(run3, rowOf(three.u1));
    assert.deepEqual(x[7]!.links.map((l) => [l.demand, l.row]), [[0, 7], [2, 7]]);
    assert.equal(bytesOf(inspectStanding(f3.standing).decisions), bytesOf(inspectStanding(fld.standing).decisions));
  });
});

// ---------------------------------------------------------------------------------------------
// Costs, for the report

describe("costs", () => {
  test("the counters of Withdraw, Restore and the two-role case under each rule", (t) => {
    for (const rule of ALL_RULES) {
      for (const [label, go] of [
        ["Withdraw", (mm: DemandsWork) => correct(DAB(), NEGATES(), rule, null, handoff("withdraw").MA, mm)],
        ["Restore", (mm: DemandsWork) => correct(DAB(), NEGATES(), rule, null, handoff("restore").MA, mm)],
        ["two roles", (mm: DemandsWork) => correct(dOf(f), ROLES2(), rule, null, twoPaths().slot, mm)],
      ] as const) {
        const mm = new DemandsWork();
        ok(go(mm));
        t.diagnostic(`${label} ${rule}: correct ${JSON.stringify(mm.correct)} joint ${JSON.stringify({ demands: mm.demands, candidates: mm.candidates, octets: mm.octets, lookups: mm.lookups, verifications: mm.verifications, hashes: mm.hashes, fractions: mm.work.fractions })}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 7: named small faults. Each test is small and runs alone on unchanged source first,
// then alone on a disposable mutant. The keyed callbacks bound every faulty traversal.

describe("named faults", () => {
  const restore = (rule: Fallback, seeds = DAB) => {
    const w = handoff("restore");
    return { run: ok(correct(seeds(), NEGATES(), rule, null, w.MA)), log: w.log };
  };
  const ignored2 = () => ok(correct(dOf(f), ROLES2(), "ignore", null, twoPaths().slot));

  test("fault: follow an ignore", () => {
    const { run, log } = restore("ignore");
    assert.deepEqual(trace(run, handoffName).visits, ["b", "a"]);
    assert.ok(!askedAt(log, Q14, qW("A", n, "02")));
  });

  test("fault: drop an ignored pair", () => {
    const t = trace(restore("ignore").run, handoffName);
    assert.equal(t.decisions, EXPECT.restoreIgnore.decisions);
    assert.deepEqual(t.rows, [["n>b", "ignore", false, null, [[0, [[0, 0]]]]]]);
  });

  test("fault: skip a dispute", () => {
    assert.deepEqual(trace(restore("dispute").run, handoffName).visits, ["b", "a", "n", "m"]);
  });

  test("fault: treat dispute as suppress", () => {
    const t = trace(restore("dispute").run, handoffName);
    assert.deepEqual([t.decisions, t.causes], [EXPECT.restoreDispute.decisions, EXPECT.restoreDispute.causes]);
  });

  test("fault: decide separately by role", () => {
    // a cites f under quotes (position 2) and uses (0 and 1): one pair.
    assert.deepEqual(trace(ignored2(), twoName(ORIGINAL)).rows.map((r) => r[0]), ["b>f", "a>f"]);
  });

  test("fault: decide separately by component", () => {
    // L and R both return a's uses: one pair with links in both components.
    assert.deepEqual(trace(ignored2(), twoName(ORIGINAL)).rows[1]![4], OCC.af);
  });

  test("fault: merge pairs by source alone", () => {
    // c cites a and b: two pairs from one source.
    const t = trace(ok(correct(dOf(f), ROLES2(), "suppress", null, twoPaths().slot)), twoName(ORIGINAL));
    assert.deepEqual(t.rows.map((r) => r[0]), ["c>b", "c>a", "b>f", "d>c", "a>f"]);
  });

  test("fault: collapse repeated positions", () => {
    assert.deepEqual(correctionOccurrences(ignored2(), 1).map((o) => o.position), [0, 1, 2]);
  });

  test("fault: lose an equal contribution", () => {
    assert.deepEqual(correctionOccurrences(ignored2(), 1)[0]!.links.map((l) => [l.demand, l.row]), [[2, 0], [3, 0]]);
  });

  test("fault: use local row as authored position", () => {
    // R's quotes answer at f holds b at 0 then a at 2: local row 1 is position 2.
    assert.deepEqual(correctionRow(ignored2(), 1, 1), { decision: 1, occurrence: 2, position: 2 });
  });

  test("fault: use encounter order as decision order", () => {
    // a is encountered first, but b → f is decisions row 0.
    const run = ignored2();
    assert.deepEqual(correctionOccurrences(run, 0).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]), OCC.bf);
    assert.equal(hex(standingDecision(correctionStanding(run), 0).source), b);
  });

  test("fault: lose a reverse link", () => {
    assert.equal(checkLinks(ignored2()), 7);
  });

  test("fault: skip a pair to a seed", () => {
    // n is a seed and the source of n → b.
    const t = trace(restore("ignore", () => dOf(ma, mb, n)).run, handoffName);
    assert.deepEqual(t.rows.map((r) => [r[0], r[3]]), [["m>n", null], ["n>b", 2]]);
  });

  test("fault: stop on a failed sibling", () => {
    const sym = section7(conflictAtN7);
    assert.equal(outcome(runCorrect(dOf(d7), NEGATES(), "suppress", null, sym.AB, new DemandsWork(), notesCollide)), "identity-conflict");
  });

  test("fault: expand a failed answer", () => {
    const none = section7((s) => s.A.answers.set(clean(qAB("A", d7)), () => ({ response: null, candidates: [N7] })));
    assert.equal(reason(correct(dOf(d7), NEGATES(), "suppress", null, none.AB)), "incomplete");
    assert.ok(!askedAt(none.log, qAB("A", n7), qAB("B", n7)));
  });

  test("fault: forget a failed encounter", () => {
    const split = twoPaths(ORIGINAL, "LR", (s) => {
      s.L.answers.set(clean(qLR("L", "uses", a)), () => ({ response: null, candidates: [ORIGINAL.bytes.c!, NOTE1] }));
      s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE2] }));
    });
    assert.equal(outcome(runCorrect(dOf(f), ROLES2(), "suppress", null, split.slot, new DemandsWork(), notesCollide)), "identity-conflict");
  });

  test("fault: reset inventory between visits", () => {
    const w = handoff("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02"));
    assert.equal(reason(correct(DAB(), NEGATES(), "suppress", null, w.MA)), "incomplete");
  });

  test("fault: skip implied rows", () => {
    const w = twoPaths(ORIGINAL, "LR", (s) => offerFresh(s.L, qLR("L", "uses", a), NEG_EMPTY));
    assert.equal(reason(correct(dOf(f), ROLES2(), "suppress", null, w.slot)), "incomplete");
  });

  test("fault: check all rows at every visit", () => {
    const meter = new DemandsWork();
    ok(correct(DAB(), NEGATES(), "suppress", null, handoff("withdraw").MA, meter));
    assert.deepEqual([meter.correct.traversal.rowChecks, meter.correct.traversal.rowCheckEntries], [1, 6]);
  });

  test("fault: reset the demand allowance between visits", () => {
    // Restore: D reserves 4, n 2 during the visit of b, m 2 during the visit of n. Eight fit; seven
    // stop on reserving m after the pins and answers at n, before any question at m. No single
    // visit reserves more than six, so only an allowance carried across visits stops here.
    const at = (demands: number) => {
      const w = handoff("restore");
      try {
        return { r: reason(correctWithin(DAB(), NEGATES(), "suppress", null, w.MA, new DemandsWork(), { ...LIMITS, demands })), log: w.log };
      } catch (e) {
        if (!(e instanceof ExecutionLimit)) throw e;
        return { r: "limit", log: w.log };
      }
    };
    assert.equal(at(8).r, "passed");
    const seven = at(7);
    assert.equal(seven.r, "limit");
    assert.equal(calls(seven.log, "pins").length, 6);
    assert.ok(!askedAt(seven.log, qW("M", m, "02"), qW("A", m, "02")));
  });

  test("fault: reset the fraction allowance between visits", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const seed = sha(unhex(bodyHex({ pointers: [["finding", tg.text("result"), null]] })));
    const C0 = unhex(bodyHex({ pointers: [["uses", tg.ref(seed), null]] }));
    const wide = unhex(bodyHex({ pointers: [["x", tg.num(X(1_024), X(1_024) + 1n), null]] }));
    const S = store();
    const qs = (t: string) => qHex("57", "01", "01", null, "incoming", RT, roleKey("uses", t));
    offerFresh(S, qs(seed), response(RT, POINTER_T, [row(roleKey("uses", seed), pointer(null, 0, sha(C0), "uses", tg.ref(seed)))]), [C0]);
    offerFresh(S, qs(sha(C0)), NEG_EMPTY, [wide]);
    assert.throws(() => correct(dOf(seed), rolesOf("uses"), "suppress", null, [column("W", coords("57", "01"), S, [])]), ExecutionLimit);
  });
});
