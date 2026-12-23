// Whole discovery vectors for the handoff snapshots through program execution: spec/alg2/08-discovery.md §§1–2, vectors/alg2/discovery.md §8.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { StrictAnswer } from "../src/coverage.ts";
import type { Column } from "../src/internal/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { checkProgram, type ProgramRun } from "../src/program.ts";

import { encodeRequest, isRequest } from "../src/coverage.ts";
import { rowEvidence } from "../src/coverage.ts";
import { sharedEntryFields } from "../src/internal/shared-api.ts";
import { ECHOES } from "./echoes-fixture.ts";
import { ar, author, bs, clean, hex, M, m, mb, N, n, pointer, POINTER_T, qHex, rec, response, row, sha, tg, unhex } from "./hand.ts";
import { calls, coords, GUARD, offer, offerFresh, plain, stipulated, store, type Call, type Coords, type Store } from "./helpers/columns.ts";
import { dOf, HEAD, NEG_EMPTY, roleKey, rolesOf, RT } from "./helpers/standing.ts";
import { bytesOf } from "./helpers/values.ts";
import { FILE } from "./helpers/withdrawal.ts";
import { sharedDiscoveryAt, sharedDiscoveryContributors, sharedDiscoveryMisses, sharedDiscoveryVisit, sharedEntry, sharedStep } from "./helpers/shared.ts";
import { runProgram, runShared, type RunProgramResult } from "./helpers/program-run.ts";

const checked = checkProgram(unhex(ECHOES));
if (!checked.ok) throw new Error("ECHOES program must check");
const PLAN = checked.plan;

const pointerSet = (rows: readonly string[]) => HEAD + ar("0d", POINTER_T) + ar(...rows);
const refSet = (refs: readonly string[]) => HEAD + ar("0d", rec(["ref", "06"])) + ar(...refs.map((r) => ar(bs(r))));
const neg = (t: string) => roleKey("negates", t);
const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_N = response(RT, POINTER_T, [ROW_N]);
const ONLY_D = response(RT, POINTER_T, [ROW_D]);
const P_N = pointer(null, 0, n, "negates", tg.ref(mb));
const P_M = pointer(null, 0, m, "negates", tg.ref(n));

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

const runDiscover = (seeds: ReturnType<typeof dOf>, roles: ReturnType<typeof rolesOf>, columns: readonly Column[]): RunProgramResult =>
  runProgram(PLAN, [["seeds", seeds], ["roles", roles]], ["citations"], null, columns);

function ok(r: RunProgramResult): ProgramRun {
  assert.ok(r.ok, `expected discovery, got ${r.ok ? "" : r.reason}`);
  return r.run;
}
const reason = (r: RunProgramResult) => (r.ok ? "passed" : r.reason);

function summary(run: ProgramRun) {
  const s = runShared(run);
  const f = sharedStep(s, 0);
  assert.equal(f.kind, "discover");
  return {
    bytes: bytesOf(f.value),
    reached: bytesOf(f.reached),
    visits: Array.from({ length: f.visits }, (_, i) => hex(sharedDiscoveryVisit(s, 0, i))),
    groups: Array.from({ length: f.rows }, (_, r) => sharedDiscoveryContributors(s, 0, r).map((x) => [x.demand, x.row])),
    misses: sharedDiscoveryMisses(s, 0),
  };
}
const questionsOf = (run: ProgramRun) => {
  const s = runShared(run);
  const f = sharedStep(s, 0);
  assert.equal(f.kind, "discover");
  return Array.from({ length: f.demands }, (_, p) => hex(encodeRequest(sharedEntryFields(s, sharedEntry(s, 0, "discovery", p)).request)));
};

const qW = (c: "M" | "A", t: string, rev: string) => qHex(c === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t));

function offerFile(s: Store, q: string, resp: string | null, candidates: Uint8Array[], answer: string) {
  const st = stipulated(q, answer);
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  offer(s, q, { o: fo, z: fz, pin: st.pin }, resp, candidates, { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}
const Q13 = qW("M", mb, "02");
const Q16 = qW("A", mb, "01");
const Q14 = qW("M", n, "02");
const Q17 = qW("A", n, "01");

type Snapshot = "start" | "withdraw" | "restore" | "copy";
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
  ["Restore and Copy result", pointerSet([P_M, P_N]), 246, "fb6e757b141d0cfcb0feaabb4d559ac459ca312a407df9970f0ac8b08e11f98c"],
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
    assert.ok(m < n && m < mb && mb < n);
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

describe("discovery §8 from one withdrawal to the next (through program execution)", () => {
  test("Withdraw: visits b,n; n at 0 from (0,0); misses 1,2,3; questions, pins and evidence match", () => {
    const w = snapshot("withdraw");
    const run = ok(runDiscover(dOf(mb), rolesOf("negates"), w.MA));
    assert.deepEqual(summary(run), {
      bytes: published("Withdraw result"), reached: published("Reached at Withdraw"), visits: [mb, n], groups: [[[0, 0]]], misses: [1, 2, 3],
    });
    assert.equal(questionsOf(run).join(""), published("Withdraw questions"));
    assert.equal(calls(w.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published("Withdraw pins"));
    const s = runShared(run);
    const e = sharedEntryFields(s, sharedEntry(s, 0, "discovery", 0)).demand;
    assert.ok(e.mode === "strict");
    assert.equal(hex(encodeRequest(e.request)), clean(Q13));
    const ev = rowEvidence(e.response, 0);
    assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [n, hex(N), 0]);
    assert.equal(sharedDiscoveryAt(s, 0, 1, 0, 1).rows, 0);
  });

  test("Start, Withdraw reversed, Restore and Copy in both slot orders", () => {
    const startRun = ok(runDiscover(dOf(mb), rolesOf("negates"), snapshot("start").MA));
    assert.deepEqual(summary(startRun), {
      bytes: published("Empty Pointer result"), reached: bytesOf(dOf(mb)), visits: [mb], groups: [], misses: [0, 1],
    });
    const startQuestions = [qW("M", mb, "01"), qW("A", mb, "01")].map(clean);
    assert.deepEqual(questionsOf(startRun), startQuestions);
    assert.deepEqual([startQuestions.join("").length / 2, sha(startQuestions.join(""))],
      [226, "1b24f34b0d1e5fb0662266da702bf945b7e992828bb039a6d3af57db18136436"]);

    assert.deepEqual(summary(ok(runDiscover(dOf(mb), rolesOf("negates"), snapshot("withdraw").AM))), {
      bytes: published("Withdraw result"), reached: published("Reached at Withdraw"), visits: [mb, n], groups: [[[1, 0]]], misses: [0, 2, 3],
    });

    const r = snapshot("restore");
    const restore = ok(runDiscover(dOf(mb), rolesOf("negates"), r.MA));
    assert.deepEqual(summary(restore), {
      bytes: published("Restore and Copy result"), reached: published("Reached at Restore and Copy"), visits: [mb, n, m],
      groups: [[[3, 0]], [[0, 0]]], misses: [1, 2, 4, 5],
    });
    assert.equal(questionsOf(restore).join(""), published("Restore questions"));
    assert.equal(calls(r.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published("Restore pins"));

    const c = snapshot("copy");
    assert.deepEqual(summary(ok(runDiscover(dOf(mb), rolesOf("negates"), c.MA))), {
      bytes: published("Restore and Copy result"), reached: published("Reached at Restore and Copy"), visits: [mb, n, m],
      groups: [[[3, 0]], [[0, 0], [1, 0]]], misses: [2, 4, 5],
    });
    assert.deepEqual(summary(ok(runDiscover(dOf(mb), rolesOf("negates"), snapshot("copy").AM))).groups, [[[2, 0]], [[0, 0], [1, 0]]]);
  });

  test("losses and qualification 2 disagreement refuse incomplete", () => {
    const seeds = () => dOf(mb);
    const roles = () => rolesOf("negates");
    for (const at of ["M", "A"] as const) {
      const r = snapshot("restore", (s) => { s[at].answers.set(clean(qW(at, m, "02")), () => ({ response: null, candidates: [] })); });
      assert.equal(reason(runDiscover(seeds(), roles(), r.MA)), "incomplete");
    }
    const w = snapshot("withdraw", (s) => { s.A.answers.set(clean(Q17), () => ({ response: null, candidates: [] })); });
    assert.equal(reason(runDiscover(seeds(), roles(), w.MA)), "incomplete");
    const c = snapshot("copy", (s) => { s.A.answers.set(clean(qW("A", mb, "03")), () => ({ response: unhex(ONLY_N), candidates: [] })); });
    assert.equal(reason(runDiscover(seeds(), roles(), c.MA)), "incomplete");
    const q2 = snapshot("withdraw", (s) => offerFresh(s.A, Q17, NEG_EMPTY, [], "02", "02"));
    assert.equal(reason(runDiscover(seeds(), roles(), q2.MA)), "incomplete");
  });
});
