// Slice 4.17 (docs/alg2/4-17-retain-replay.md), evidence 1: vectors/alg2/replay.md §§1–2, the
// two-proof changes of §8 and every run of §9. Each expected item is the published one or the hand
// encoder's, written before the producer runs; every store is signed by the hand signer of
// ./hand.ts and the published proof digests are checked first.
//
// The opening questions of the brief.
// Two stores report the same absence at n. Which receipt proof does the archive need?
//   ./retain-handoff.test.ts: request 4 (A's incoming negates at n) names the archive observation,
//   whose proof is authentication 14; its receipt's proof is authentication 40. M's request 12 has
//   its own observation (13) and receipt (22). The two empty responses are equal; the pins are not.
// If two names ask exactly the same q, how can six accepted proof appearances give four
//   authentications? Below (§9): each route supplies Y for O, Z for J's silence and one proof of C,
//   X at z and X′ at aa. Y and Z each occur twice and are kept once; X′ and X are distinct.
// Why keep C's revision when Relay never calls Filter? ./retain-relay.test.ts (§10): every bound
//   name gets its revision, derived and idle ones included. C is bound by the root's changed list
//   whether or not the call runs, and the evaluation commits to every input of the binding.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { rootBindingBytes } from "../src/root.ts";
import { decodeReplayItem, replayItemBytes } from "../src/replay.ts";
import { replayRecordOccurrences, replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { P as P_BYTES } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { A as A_BODY, hex, SEED_J, sha, signBy, unhex } from "./hand.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import {
  C_BODY, evaluationHex, replayHex, O_BODY, ONE, ONE_EVALUATION_PUBLISHED, ONE_REPLAY_PUBLISHED, ONE_SPEC, TWO,
  TWO_EVALUATION_PUBLISHED, TWO_REPLAY_PUBLISHED, TWO_SPEC, X, Y, type EvaluationSpec,
} from "./replay-fixture.ts";
import { checkRecord, followLinks, retain } from "./retain-fixture.ts";
import { CHOICES, nineInputs, nineRoot, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, TWO_INVOCATION, X2, Z } from "./retain-cases.ts";

const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

// ---------------------------------------------------------------------------------------------
// §1 and §2, derived before any run


describe("§1 and §2: the published items", () => {
  test("§1 P with no sources: 76 and 98 octets, the published blocks; revisions, requests and authentications empty", () => {
    assert.equal(evaluationHex(ONE_SPEC), ONE_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
    const p = retain({ selection: () => selectionOf(hex(P_BYTES), []), args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], table: () => [] });
    const rec = checkRecord(p, { evaluation: ONE_EVALUATION_PUBLISHED, basis: [116, ONE.basis] });
    assert.equal(hex(replayItemBytes(replayRecordReplay(rec))), ONE_REPLAY_PUBLISHED.replace(/\s+/g, ""));
    assert.equal(sha(hex(rootBindingBytes(replayRecordRoot(rec)))), ONE.invocation);
    assert.equal(rootBindingBytes(replayRecordRoot(rec)).length, 100);
    // The five objects total 500 octets: P, the invocation, the evaluation, the Basis and Replay.
    assert.equal(P_BYTES.length + 100 + 76 + basisBytes(p.r.basis!).length + 98, 500);
    assert.deepEqual([p.meter.names, p.meter.entries, p.meter.appearances, p.meter.proofs, p.meter.records], [0, 0, 0, 0, 1]);
  });

  test("§2 one covered read: the published invocation, evaluation, Basis and Replay; Y sorts before X", () => {
    assert.deepEqual([sha(Y), sha(X)], [TWO.proofs.Y, TWO.proofs.X]);
    assert.equal(evaluationHex(TWO_SPEC), TWO_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
    const p = retain(rInputs(rColumn("L")));
    const rec = checkRecord(p, { evaluation: TWO_EVALUATION_PUBLISHED, basis: [462, TWO.basis], invocation: TWO_INVOCATION });
    assert.equal(hex(replayItemBytes(replayRecordReplay(rec))), TWO_REPLAY_PUBLISHED.replace(/\s+/g, ""));
    // Eight objects, 2,012 octets: R, invocation, evaluation, Basis, Replay, C, O and A.
    assert.equal(unhex(R_PROGRAM).length + 146 + 577 + 462 + 98 + C_BODY.length + O_BODY.length + A_BODY.length, 2012);
    // One name, one entry, one authority, two appearances kept as two proofs; each proof one occurrence.
    assert.deepEqual([p.meter.names, p.meter.entries, p.meter.authorities, p.meter.appearances, p.meter.proofs], [1, 1, 1, 2, 2]);
    assert.deepEqual(followLinks(rec), [
      [{ request: 0, issuer: 0, role: "observation", proof: 0 }],
      [{ request: 0, issuer: 0, role: "receipt", proof: 0 }],
    ]);
  });

  test("repeated, reversed and co-signed deliveries of C leave §2 unchanged; a broken copy alone refuses", () => {
    const co = signBy(SEED_J, C_BODY);
    const flip = X.slice(0, -2) + (parseInt(X.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    for (const cProofs of [[X, X], [co, X], [X, co], [flip, X], [X, flip, co, X]]) {
      checkRecord(retain(rInputs(rColumn("L", { cProofs }))), { evaluation: TWO_EVALUATION_PUBLISHED, basis: [462, TWO.basis] });
    }
    // Only the broken copy, or only the co-signature: no accepted proof of C.
    for (const cProofs of [[flip], [co], [co, flip]]) {
      const p = retain(rInputs(rColumn("L", { cProofs })));
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",0]]`);
      assert.deepEqual([p.r.basis, p.r.links, p.r.record, p.meter.assemblies, p.meter.produce.bases], [null, null, null, 0, 0]);
    }
    // The broken copy passes the 4.16 shape check: only its signature fails.
    const shaped = evaluationHex({ ...TWO_SPEC, authentications: [Y, flip].sort() });
    assert.ok(decodeReplayItem("evaluation", unhex(shaped)).ok);
  });
});

// ---------------------------------------------------------------------------------------------
// §8: a second valid proof of C

const EIGHT = {
  one: [577, "6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268", "9accc06d7aa1725dcfc41aceead59b7affb62262d23d99732f4da29f76b3ac0f"],
  both: [746, "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c", "f4d5477111dfd67858458429bde4f70cb58510b8f27f8cf3b95077d4d4d16564"],
} as const;

describe("§8: which proof can the sender leave out?", () => {
  test("X′ by hand: the published digest; it sorts before X", () => {
    assert.equal(sha(X2), "1ce100ecc22f6eee9896c07ec5df4957d13f08184790bbc13f529a2f25dd916c");
    assert.ok(Buffer.compare(Buffer.from(X2, "hex"), Buffer.from(X, "hex")) < 0);
  });
  test("Y, X′ and Y, X′, X: the published evaluations and Replays; the Basis stays at 462 octets", () => {
    const one: EvaluationSpec = { ...TWO_SPEC, authentications: [Y, X2] };
    const both: EvaluationSpec = { ...TWO_SPEC, authentications: [Y, X2, X] };
    for (const [spec, [octets, ev, rp]] of [[one, EIGHT.one], [both, EIGHT.both]] as const) {
      const h = evaluationHex(spec);
      assert.deepEqual([unhex(h).length, sha(h), sha(replayHex(ev, TWO.basis))], [octets, ev, rp]);
    }
    const check = (cProofs: readonly string[], spec: EvaluationSpec, rp: string) => {
      const rec = checkRecord(retain(rInputs(rColumn("L", { cProofs }))), { evaluation: evaluationHex(spec), basis: [462, TWO.basis] });
      assert.equal(sha(hex(replayItemBytes(replayRecordReplay(rec)))), rp);
      return rec;
    };
    check([X2], one, EIGHT.one[2]);
    const co = signBy(SEED_J, C_BODY);
    const flip = X.slice(0, -2) + (parseInt(X.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    for (const cProofs of [[X2, X], [X, X2], [X2, X, X2], [X, X, X2], [co, X2, flip, X]]) {
      const rec = check(cProofs, both, EIGHT.both[2]);
      // Both proofs of C occur once each, at positions 1 and 2.
      const links = followLinks(rec);
      assert.deepEqual(links.map((l) => l.map((o) => `${o.role} ${o.proof}`)), [["observation 0"], ["receipt 0"], ["receipt 1"]]);
    }
    for (const cProofs of [[co, flip], [flip]]) {
      const p = retain(rInputs(rColumn("L", { cProofs })));
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",0]]`);
      assert.equal(p.r.record, null);
    }
  });
  test("a copy of X′ next to an already issued §2 report cannot change that report", () => {
    const first = retain(rInputs(rColumn("L")));
    const bytes = hex(replayItemBytes(replayRecordEvaluation(first.r.record!)));
    const later = retain(rInputs(rColumn("L", { cProofs: [X, X2] })));
    assert.notEqual(hex(replayItemBytes(replayRecordEvaluation(later.r.record!))), bytes);
    assert.equal(hex(replayItemBytes(replayRecordEvaluation(first.r.record!))), bytes);
    assert.equal(bytes, TWO_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
  });
});

// ---------------------------------------------------------------------------------------------
// §9: two names for one question

const NINE = {
  invocation: [160, "3ac7e05adf2742c14eb77df823d380e8c672ef797bb734a05be00d9fc3120c1f"],
  basis: [858, "2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6"],
  evaluation: [1286, "290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9"],
  replay: [98, "3731fefb00d353360354475fa11e17fdc731ace8a3e4d01fe93d76a2623a64ae"],
  concat: {
    invocation: [2, 5760, "cee9531dbd58dbb382f828d583b7183654c69ee7b94cef8356089afeabe55e32"],
    basis: [4, 29592, "c17e3b2ad6998083e70c97d6e78419b8885017a262d13b2225608d398794785d"],
    evaluation: [12, 38194, "76393ef37ebe0188585754b06e57dd56f8ab084b9d9ba0f195c595f826ec7cc8"],
    replay: [12, 3528, "51b76277561765194727c5e84b1a1436a16aa08848c3d2df5568f374fdad83cd"],
  },
} as const;

describe("§9: two names for one question", () => {
  test("by hand: the silence Ref and Z; the four-proof case's invocation and evaluation", () => {
    assert.equal(SILENCE_REF, "b22102166a522289cb8668e960293fc9b0c1fe971dcb1a85ff0d4a7d52c02eb4");
    assert.equal(SILENCE.length, 244);
    assert.equal(sha(Z), "1e984f4aad2dc0fd70c6ce3e47bf4c3405c1af643fccc2deda5852d132d1e0d7");
    const root = nineRoot("z,aa");
    assert.deepEqual([unhex(root).length, sha(root)], NINE.invocation);
    const ev = evaluationHex(nineSpec("z,aa", true, [X], [X2]));
    assert.deepEqual([unhex(ev).length, sha(ev)], NINE.evaluation);
    // Y, Z, X′, X in that order.
    assert.deepEqual(nineSpec("z,aa", true, [X], [X2]).authentications, [Y, Z, X2, X]);
  });

  test("the four-proof case: published items; each route contributes to Y and Z; six appearances, four proofs", () => {
    const p = retain(nineInputs("z,aa", true, [X], [X2]));
    const rec = checkRecord(p, { evaluation: evaluationHex(nineSpec("z,aa", true, [X], [X2])), basis: NINE.basis, invocation: nineRoot("z,aa") });
    assert.equal(sha(hex(replayItemBytes(replayRecordReplay(rec)))), NINE.replay[1]);
    assert.deepEqual([p.meter.appearances, p.meter.proofs, p.meter.entries, p.meter.authorities], [6, 4, 2, 4]);
    // Each route's original contributions: aa (request 0) gave Y, Z and X′; z (request 1) gave Y, Z and X.
    const occurrences = followLinks(rec).map((l) => l.map((o) => `${o.request} ${o.issuer} ${o.role} ${o.proof}`));
    assert.deepEqual(occurrences, [
      ["0 1 observation 0", "1 1 observation 0"], // Y: K's authority (issuer 1) in both requests
      ["0 0 observation 0", "1 0 observation 0"], // Z: J's silence (issuer 0) in both requests
      ["0 1 receipt 0"], // X′ at aa
      ["1 1 receipt 0"], // X at z
    ]);
    // Exchanging the two receipt deliveries, or giving both proofs to both routes, preserves every item.
    for (const [z, aa] of [[[X2], [X]], [[X2, X], [X2, X]]] as const) {
      const q = retain(nineInputs("z,aa", true, z, aa));
      assert.equal(hex(replayItemBytes(replayRecordEvaluation(q.r.record!))), hex(replayItemBytes(replayRecordEvaluation(rec))));
      assert.equal(hex(basisBytes(q.r.basis!)), hex(basisBytes(p.r.basis!)));
    }
  });

  test("one receipt proof has different issuer and proof positions at the two names", () => {
    // aa accepts only K with both proofs of C. At z, J is silent and K supplies X alone.
    const both = nineSpec("z,aa", true, [X], [X2, X]);
    const alone = nineSpec("z,aa", false, [X], [X2, X]);
    const evaluation = evaluationHex({ ...both, requests: [alone.requests[0]!, both.requests[1]!] });
    const p = retain(rInputs((log) => [
      ...rColumn("aa", { cProofs: [X, X2] })(log),
      ...rColumn("z", { j: true })(log),
    ], [["s", [1, 0]]]));
    const rec = checkRecord(p, { evaluation });
    assert.deepEqual(replayRecordOccurrences(rec, 3), [
      { request: 0, issuer: 0, role: "receipt", proof: 1 },
      { request: 1, issuer: 1, role: "receipt", proof: 0 },
    ]);
  });

  test("all 64 runs: 28 refuse incomplete at instructions[0]; the 36 successes and the four concatenations", () => {
    const hashes = { invocation: createHash("sha256"), basis: createHash("sha256"), evaluation: createHash("sha256"), replay: createHash("sha256") };
    const octets = { invocation: 0, basis: 0, evaluation: 0, replay: 0 };
    const distinct = { invocation: new Set<string>(), basis: new Set<string>(), evaluation: new Set<string>(), replay: new Set<string>() };
    let refusals = 0;
    let successes = 0;
    for (const order of ["z,aa", "aa,z"] as const) for (const both of [false, true]) for (const z of CHOICES) for (const aa of CHOICES) {
      const p = retain(nineInputs(order, both, z, aa));
      if (z.length === 0 || aa.length === 0) {
        assert.equal(site(p.r.outcome as never), `incomplete [["instructions",0]]`);
        assert.deepEqual([p.r.basis, p.r.record, p.meter.assemblies], [null, null, 0]);
        refusals += 1;
        continue;
      }
      successes += 1;
      const rec = checkRecord(p, { evaluation: evaluationHex(nineSpec(order, both, z, aa)), invocation: nineRoot(order) });
      const items = {
        invocation: hex(rootBindingBytes(replayRecordRoot(rec))), basis: hex(basisBytes(p.r.basis!)),
        evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))), replay: hex(replayItemBytes(replayRecordReplay(rec))),
      };
      for (const k of ["invocation", "basis", "evaluation", "replay"] as const) {
        hashes[k].update(unhex(items[k]));
        octets[k] += items[k].length / 2;
        distinct[k].add(items[k]);
      }
    }
    assert.deepEqual([refusals, successes], [28, 36]);
    for (const k of ["invocation", "basis", "evaluation", "replay"] as const) {
      assert.deepEqual([distinct[k].size, octets[k], hashes[k].digest("hex")], NINE.concat[k], k);
    }
  });

  test("issuers supplied in reverse order (K before J) at both names give every item of the four-proof case", () => {
    const reversed = rInputs((log) => [
      ...rColumn("z", { cProofs: [X], j: true, kFirst: true })(log),
      ...rColumn("aa", { cProofs: [X2], j: true, kFirst: true })(log),
    ], [["s", [0, 1]]]);
    checkRecord(retain(reversed), { evaluation: evaluationHex(nineSpec("z,aa", true, [X], [X2])), basis: NINE.basis, invocation: nineRoot("z,aa") });
  });

  test("from the four-proof case: withhold the silence at z alone, or A at aa alone: incomplete at instructions[0]", () => {
    for (const o of [{ zSilence: false }, { aaA: false }]) {
      const p = retain(nineInputs("z,aa", true, [X], [X2], o));
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",0]]`);
      assert.deepEqual([p.r.basis, p.r.links, p.r.record, p.meter.assemblies, p.meter.produce.bases], [null, null, null, 0, 0]);
    }
  });
});
