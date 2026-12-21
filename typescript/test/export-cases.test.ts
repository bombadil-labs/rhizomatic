// Slice 4.24 (docs/alg2/4-24-export-replay.md), evidence 3: which members each retained success
// selects. For every case the walk is written by hand from the fixture's own bodies and programs in
// the order of the brief's step 2 (the four items, the closure's programs in first-visit order, the
// selected publications in link order, then each table entry's observations, receipts and row
// bodies), and the expected file and positions are computed from that walk by the hand encoder of
// ./export-fixture.ts. The four items themselves come from the record's public accessors, already
// checked against the vectors by the 4.17 tests; they are compared with published digests where a
// vector prints one.
//
// Derivations recorded for the later Rust export:
// - Relay at 1200 (replay §10, invocations §14): programs Relay then Filter (first visit), the one
//   selected publication K_FILTER at [0]; no entry. Root 184 at 60ea568c…, Basis 194 at 9968e5dd….
//   7 appearances, 7 members.
// - Branches (invocations §12): Branches imports H at [0] and [1]; H imports P. Programs Branches,
//   H, P; publications KB [], JH [0], KP [0,0], DP [1,0]. With KP at both leaves, KP twice, one
//   member. With [1,0] omitted, DP is absent. An unused program in the lookup table never enters.
// - §9 with both issuers, slot (z, aa), X at z and X′ at aa (replay §9): entries aa then z, each with
//   J's silence (K's observation, no receipt) then K's observation O and receipt C, then row A.
//   13 appearances, 9 members: Replay 3731fefb…, evaluation 290b6f14…, Basis 2863f28a…, invocation
//   3ac7e05a…, R, the silence observation b2210216…, O, C and A.
// - Ready (replay §52, docs/alg2/3-64-ready.md): table L·a (strict, two rows of a), L·f (probe-only
//   commitment), R·a (strict complete miss), R·f (probe-only, unavailable). a's first pointer names
//   f; f's body never enters. Each entry has K's receipt and J's observation.
// - A proof read alone (RP, program R with index proof): K's proof of A is a Proof row; A enters only
//   as that row's supporting body.
// - Probe only (replay §3): U is R with operation probe. The entry keeps its coverage: O and C enter,
//   and neither the response H nor its supporting body A.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordBasis, replayRecordEvaluation, replayRecordReplay, replayRecordRoot, type ReplayRecord } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { exportAll, fileOf, positionsOf, succeed, withdrawLab, oneInputs } from "./export-fixture.ts";
import { batchesOf } from "./handoff-fixture.ts";
import { A as A_BODY, author, clean, hex, J, K, REF_KEY_T, refKey, sha, unhex, lab as labQ } from "./hand.ts";
import { BODY, BR, H, P, PIN, Q as Q_PROGRAM } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, selectionOf } from "./root-fixture.ts";
import { C_BODY, O_BODY, X } from "./replay-fixture.ts";
import { valueOf, type RetainInputs } from "./retain-fixture.ts";
import { nineInputs, rColumn, rInputs, SILENCE, SILENCE_REF, X2 } from "./retain-cases.ts";
import { R_PROGRAM, U_PROGRAM } from "./produce-fixture.ts";
import { column, pinOf, pr, proofResp, store, stipulated, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { evidenceOf as readyEvidence, READY, readyInputs, readyModel } from "./ready-fixture.ts";
import { W } from "./inside-fixture.ts";

const items = (rec: ReplayRecord) => [
  replayItemBytes(replayRecordReplay(rec)), replayItemBytes(replayRecordEvaluation(rec)), basisBytes(replayRecordBasis(rec)), rootBindingBytes(replayRecordRoot(rec)),
];
/** Export with every member granted, and compare with the hand walk. */
function expectWalk(rec: ReplayRecord, walk: readonly Uint8Array[]) {
  const x = exportAll(rec);
  assert.ok(x.r.ok);
  assert.equal(hex(x.r.bytes), hex(fileOf(walk)));
  assert.deepEqual(x.r.positions, positionsOf(walk));
  assert.equal(x.meter.selections, walk.length);
  assert.equal(x.meter.members, new Set(walk.map(hex)).size);
  return x;
}

// ---------------------------------------------------------------------------------------------
// Relay: an idle call and a selected publication (replay §10)

const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const relay = (items: readonly string[] = [FILTER]): RetainInputs => ({
  selection: () => selectionOf(RELAY, items, [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]),
  args: () => [["z", pairValue("8200f4")], ["r", pairValue(R_ARG)]],
  answers: [RELAY_LABELS[0]!], candidates: [RELAY_LABELS[1]!], clock: 0n,
  table: () => [
    quiet({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
    quiet({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
    quiet({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
  ],
  assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[0, 2]]]],
  context: () => valueOf(EMPTY_RECORD),
});

describe("evidence 3: programs and publications", () => {
  test("Relay at 1200: the idle Filter and K's publication of it travel; no entry, no evidence", () => {
    const { record } = succeed(relay());
    const it = items(record);
    assert.deepEqual([it[3]!.length, sha(it[3]!)], [184, "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7"]);
    assert.deepEqual([it[2]!.length, sha(it[2]!)], [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"]);
    assert.equal(sha(it[1]!), "51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb");
    const x = expectWalk(record, [...it, unhex(RELAY), unhex(FILTER), K_FILTER]);
    assert.deepEqual([x.meter.entries, x.meter.issuers, x.meter.rows], [0, 0, 0]);
  });

  test("an unused program in the sender's lookup table never enters", () => {
    const { record } = succeed(relay([FILTER, hex(Q_PROGRAM)]));
    expectWalk(record, [...items(record), unhex(RELAY), unhex(FILTER), K_FILTER]);
  });

  const branches = (pubs: readonly (readonly [readonly bigint[], Uint8Array, string])[]): RetainInputs => ({
    selection: () => selectionOf(hex(BR), [hex(H), hex(P), hex(Q_PROGRAM)], pubs.map(([path, body, pin]) => choiceOf(path, body, pin))),
    args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], table: () => [],
  });
  const FOUR = [[[], BODY.KB, PIN.BR], [[0n], BODY.JH, PIN.H], [[0n, 0n], BODY.KP, PIN.P], [[1n, 0n], BODY.DP, PIN.P]] as const;

  test("Branches: two paths to H and to P, each program once in first-visit order, each selected link's body", () => {
    const { record } = succeed(branches(FOUR));
    expectWalk(record, [...items(record), BR, H, P, BODY.KB, BODY.JH, BODY.KP, BODY.DP]);
  });

  test("KP at both leaves: one body, two links, one member at two positions; equal bytes in separate storage merge", () => {
    const { record } = succeed(branches([FOUR[0], FOUR[1], FOUR[2], [[1n, 0n], BODY.KP, PIN.P]]));
    const x = expectWalk(record, [...items(record), BR, H, P, BODY.KB, BODY.JH, BODY.KP, BODY.KP]);
    assert.ok(x.r.ok);
    assert.equal(x.r.positions[9], x.r.positions[10]);
    // Two admissions keep two snapshots of KP: two stored items, one member.
    assert.deepEqual([x.meter.selections, x.meter.stored, x.meter.members], [11, 11, 10]);
  });

  test("an unselected publication candidate: [1,0] omitted, DP absent", () => {
    const { record } = succeed(branches(FOUR.slice(0, 3)));
    expectWalk(record, [...items(record), BR, H, P, BODY.KB, BODY.JH, BODY.KP]);
  });
});

describe("evidence 3: evidence of table entries", () => {
  test("§9, both issuers, slot (z, aa): both observations of each name kept, silence included; one receipt and one A after merging", () => {
    const { record } = succeed(nineInputs("z,aa", true, [X], [X2]));
    const it = items(record);
    const published = [
      [98, "3731fefb00d353360354475fa11e17fdc731ace8a3e4d01fe93d76a2623a64ae"], [1_286, "290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9"],
      [858, "2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6"], [160, "3ac7e05adf2742c14eb77df823d380e8c672ef797bb734a05be00d9fc3120c1f"],
    ];
    assert.deepEqual(it.map((b) => [b.length, sha(b)]), published);
    assert.equal(SILENCE_REF, "b22102166a522289cb8668e960293fc9b0c1fe971dcb1a85ff0d4a7d52c02eb4");
    // Entries aa then z; issuers J (silent: K's observation of J's silence, no receipt) then K (O, then C); the row body A.
    const entry = [SILENCE, O_BODY, C_BODY, A_BODY];
    const x = expectWalk(record, [...it, unhex(R_PROGRAM), ...entry, ...entry]);
    assert.deepEqual([x.meter.selections, x.meter.entries, x.meter.issuers, x.meter.rows, x.meter.members], [13, 2, 4, 2, 9]);
    // Each name's own copies: the routes delivered separate storage, merged by their bytes.
    assert.equal(x.meter.stored > x.meter.members, true);
  });

  test("Ready: probe-only entries give coverage alone, a strict miss gives none, a's two rows one body, f never", () => {
    const p = succeed(readyInputs());
    const m = readyModel();
    const walk: Uint8Array[] = [...items(p.record), unhex(READY)];
    for (const e of m.table) {
      const ev = readyEvidence(e);
      walk.push(ev.o, ev.z);
      if (e.strict) {
        const rows = m.stricts.find((s) => s.comp === e.comp && s.key === e.key)!.rows;
        for (const h of rows) walk.push(W.body[h.ref]!);
      }
    }
    assert.deepEqual(m.table.map((e) => [e.comp, e.key, e.strict]), [["L", "a", true], ["L", "f", false], ["R", "a", true], ["R", "f", false]]);
    // L·a and R·a are probed first, then read: a later strict use of the same entry supplies its rows once.
    assert.deepEqual(m.uses, [0, 2, 1, 3, 0, 2]);
    const x = expectWalk(p.record, walk);
    assert.deepEqual([x.meter.entries, x.meter.issuers, x.meter.rows], [4, 4, 2]);
    // a's "uses" pointer names f, whose body is in no member.
    assert.ok(!walk.some((b) => hex(b) === hex(W.body.f!)));
    // The two rows of a share one kept body: one stored item for both.
    assert.equal(x.meter.stored, x.meter.selections - 1);
  });

  test("a proof read alone: A enters only as the supporting body of K's Proof row", () => {
    const RP = R_PROGRAM.replace("64626f6479", "6570726f6f66");
    assert.notEqual(RP, R_PROGRAM);
    const aRef = sha(A_BODY);
    const q = clean(labQ("proof", REF_KEY_T, refKey(aRef)));
    const resp = clean(proofResp([pr(aRef, hex(author(A_BODY)), K)]));
    const ev = stipulated(q, resp);
    const inputs: RetainInputs = {
      ...rInputs((log) => {
        const s = store();
        s.pins.set(q, () => [pinOf(K, J, ev.pin)]);
        s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
        s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
        s.answers.set(q, () => ({ response: unhex(resp), candidates: [A_BODY] }));
        return [declared(column("L", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
      }),
      selection: () => selectionOf(RP, []),
    };
    const p = succeed(inputs);
    expectWalk(p.record, [...items(p.record), unhex(RP), ev.o, ev.z, A_BODY]);
  });

  test("Withdraw's repeated uses: 22 uses of 21 entries, each entry visited once", () => {
    const uses = batchesOf("withdraw").flatMap((b) => b.qs);
    assert.deepEqual([uses.length, new Set(uses).size], [22, 21]);
    const x = exportAll(succeed(oneInputs(withdrawLab())).record);
    assert.deepEqual([x.meter.entries, x.meter.selections], [21, 65]);
  });

  test("a probe-only success (replay §3, U in place of R): O and C travel, neither H nor A", () => {
    const p = succeed({ ...rInputs(rColumn("L")), selection: () => selectionOf(U_PROGRAM, []) });
    const x = expectWalk(p.record, [...items(p.record), unhex(U_PROGRAM), O_BODY, C_BODY]);
    assert.deepEqual([x.meter.entries, x.meter.issuers, x.meter.rows], [1, 1, 0]);
  });

  test("§2's read and its rows: R, O, C and A once each", () => {
    const p = succeed(rInputs(rColumn("L")));
    expectWalk(p.record, [...items(p.record), unhex(R_PROGRAM), O_BODY, C_BODY, A_BODY]);
  });
});
