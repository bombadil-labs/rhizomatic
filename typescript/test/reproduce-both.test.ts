// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 2: vectors/alg2/replay.md §18 and §§1–3, 8.
// The bodies at aa (its q, K's receipt with E's digest, J's observation under token 0a and both
// deterministic author proofs) are built by the hand signer and accepted only through the published
// digests. The expected evaluations come from the hand encoder; the Basis and the rev 02 evaluation
// from the 4.17 producer, accepted only at their published lengths and digests.
//
// When can a hit and a miss for the same key coexist? Only on different snapshots. At revision 01
// the two names are aliases for the row test of 04 §4: z's body implies the Header missing from aa,
// so the repetition refuses and the report stays unverified even though each response checks alone.
// At 02 the snapshots differ and the completed miss at aa and the hit at z coexist.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { B as B_BODY, hex, J, K, sha, unhex } from "./hand.ts";
import { E_DIGEST } from "./basis-fixture.ts";
import { C_BODY, C_REF, evaluationHex, O_BODY, O_REF, ONE, TWO, TWO_SPEC, X, Y } from "./replay-fixture.ts";
import { H, p1, rColumn, rInputs, two, X2 } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { claimOf, type Claim } from "./question-fixture.ts";
import { clean, pin, sized } from "./listed-fixture.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { REPLAY_LIMITS } from "../src/internal/replay.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { answersOf, collection, heldOf, nothing, verifyClaim, type Held } from "./reproduce-fixture.ts";


// ---------------------------------------------------------------------------------------------
// §18 by hand: ./reproduce-eighteen.ts

import {
  aaColumn, E, E_HELD, eighteen, eighteenEvaluation, eighteenRoot, H_A, heldAt, observationAa, proofsAa, qAa, receiptAa, rosters, bodiesOf,
  eighteenClaim as claimAt,
} from "./reproduce-eighteen.ts";

describe("§18: can both answers be right?", () => {
  test("by hand: every digest of both revisions; the producer agrees at 02 and refuses at 01", () => {
    const rows: [string, string][] = [];
    for (const rev of ["01", "02"] as const) {
      rows.push([qAa(rev), "q"], [hex(receiptAa(rev)), "receipt"], [hex(observationAa(rev)), "observation"]);
      rows.push(...proofsAa(rev).map((p) => [p, "proof"] as [string, string]));
    }
    assert.deepEqual(rows.map(([h]) => sized(h)), [
      [89, "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b"],
      [239, "29dc7025fb74957fbf39f564aa37cb4e78d2c83db287900542ff1e9bb48125a4"],
      [278, "37ea8c5f4ac30f60f92c38763b75c7151d832689ff04a1b17a7729206bd232c9"],
      [167, "e9b2f5fac590d69f32330da49c8ec6b3bac4d04aec47949c049d0750c9352d8b"],
      [167, "38afb7559b8e0b09e3eb528c9433ca612e5a03e222ff3d485e9e1792ba021cbe"],
      [89, "66b630bbb9710570c34a3585b0b0159bbf3af96e9c070eb4367861e4079bac3e"],
      [239, "732f6814d937047aed809376f3006049a8190d1a7a16e7ea819aa47fa08ab026"],
      [278, "9115749d2b0dd4670d1e363b7b68c273d10ee27343792212ddc7715d56abe163"],
      [167, "be83b2396d3a62534534c21a61d7494d953bf8813b725aded316d309b831d4c5"],
      [167, "fb4ba6d38132ce91a870ac4a539419c454cab0ae49e2156e1163909284b0f986"],
    ]);
    assert.deepEqual(sized(E), [130, E_DIGEST]);
    assert.deepEqual(sized(eighteenRoot()), [160, "5028048c8f87ae23ab2258db72232d79ae4dc82a9c324307c3e83095fc710605"]);
    assert.deepEqual(sized(eighteenEvaluation("01")), [1080, "63a6683dbd0b1e12a87fb65a1fba6d9d2f8ec5669b4d22e48aed75a291230bd9"]);
    assert.deepEqual(sized(eighteenEvaluation("02")), [1080, "b05c6b885859b759b4019f00309fbf4addd7a7f107d2f5bbf6df811c2be2cee7"]);
    const p = retain(eighteen("02"));
    assert.ok(p.r.record !== null);
    assert.equal(hex(basisBytes(p.r.basis!)), claimAt("02").basis);
    assert.deepEqual(sized(claimAt("02").basis), [665, "eb0ae71fee3b14f005b4010c6f2e4d8413fef0ab098e6a09e22b7274cd5c0fdc"]);
    assert.equal(hex(replayItemBytes(replayRecordEvaluation(p.r.record!))), eighteenEvaluation("02"));
    assert.equal(hex(rootBindingBytes(replayRecordRoot(p.r.record!))), eighteenRoot());
    assert.equal(sha(hex(replayItemBytes(replayRecordReplay(p.r.record!)))), "d5a38d667972c0f7661b1a6d8988cd1bb19ec6300467309b300b1572eda10f35");
    // At 01 a fresh read with those inputs refuses incomplete at instructions[0]: the first joint contradiction.
    const fresh = retain(eighteen("01"));
    assert.equal(fresh.r.outcome.ok, false);
    assert.deepEqual(fresh.r.outcome.ok ? null : [fresh.r.outcome.reason, fresh.r.outcome.site], ["incomplete", [["instructions", 0]]]);
    // Each response checks individually: either name alone reads successfully at 01.
    for (const slot of [[0], [1]] as const) {
      const alone = retain(rInputs((log) => [...rColumn("z", { cProofs: [X] })(log), ...aaColumn("01")(log)], [["s", [...slot]]]));
      assert.equal(alone.r.outcome.ok, true, `slot ${slot}`);
    }
  });

  test("only revision 02 verifies; both claims share invocation and Basis; the answers asked in execution order", () => {
    const c1 = claimAt("01");
    const c2 = claimAt("02");
    assert.equal(c1.invocation, c2.invocation);
    assert.equal(c1.basis, c2.basis);
    assert.equal(sha(c1.replay), "4a15a0de37745d72a9f90a799dfdea5ac65bb7cd34f9f48835839652c64a8e1a");
    assert.equal(sha(c2.replay), "d5a38d667972c0f7661b1a6d8988cd1bb19ec6300467309b300b1572eda10f35");
    const v1 = verifyClaim(c1, eighteen("01"), { rosters: rosters("01"), bodies: bodiesOf("01"), held: heldAt(E_HELD, H_A) });
    assert.equal(v1.r.ok, false);
    // Both signatures check, both entries match and both are answered; the repetition refuses, so nothing is assembled.
    assert.deepEqual([v1.meter.listed.passes, v1.meter.matched, v1.meter.answers, v1.meter.assemblies], [1, 2, 2, 0]);
    assert.deepEqual(answersOf(v1.log), [1, 0]);
    const v2 = verifyClaim(c2, eighteen("02"), { rosters: rosters("02"), bodies: bodiesOf("02"), held: heldAt(E_HELD, H_A) });
    assert.equal(v2.r.ok, true);
    assert.deepEqual(answersOf(v2.log), [1, 0]);
  });

  test("vary the order; omit E, omit A or offer a wrong body: each defeats verification", () => {
    const cr = claimAt("02", "aa,z");
    const vr = verifyClaim(cr, eighteen("02", "aa,z"), { rosters: (col) => rosters("02")(col), bodies: bodiesOf("02"), held: heldAt(E_HELD, H_A) });
    assert.equal(vr.r.ok, true);
    assert.deepEqual(answersOf(vr.log), [0, 1]);
    const c2 = claimAt("02");
    const cases: [string, Held, Held][] = [
      ["omit E", nothing, H_A],
      ["omit A", E_HELD, heldOf(H)],
      ["a wrong body for z's row", E_HELD, heldOf(H, [B_BODY])],
      ["z's response at aa", H_A, H_A],
    ];
    for (const [label, aa, z] of cases) {
      const v = verifyClaim(c2, eighteen("02"), { rosters: rosters("02"), bodies: bodiesOf("02"), held: heldAt(aa, z) });
      assert.equal(v.r.ok, false, label);
      assert.deepEqual([v.meter.answers, v.meter.assemblies], [2, 0], label);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §§1–3 and 8

const BODIES2 = collection([O_BODY, C_BODY], (b) => sha(hex(b)));
const K_ROSTER = () => [pin(K, J, O_REF)];
/** The §2 report from the producer, accepted only at its published digests. */
const twoClaim = (cProofs: readonly string[] = [X]) => {
  const p = retain(rInputs(rColumn("L", { cProofs })));
  assert.ok(p.r.record !== null);
  const rec = p.r.record!;
  return {
    claim: {
      replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
      basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
    } satisfies Claim,
  };
};

describe("§§1–3 and 8 within scope", () => {
  test("§1: no sources verifies; the answer function is required yet never called", () => {
    const p = retain(p1());
    const rec = p.r.record!;
    const claim: Claim = {
      replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
      basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
    };
    assert.deepEqual([sha(claim.invocation), sha(claim.basis), sha(claim.evaluation), sha(claim.replay)],
      [ONE.invocation, ONE.basis, ONE.evaluation.digest, ONE.replay.digest]);
    const v = verifyClaim(claim, p1(), { rosters: () => assert.fail(), bodies: () => assert.fail(), held: () => assert.fail() });
    assert.equal(v.r.ok, true);
    assert.deepEqual(v.log, []);
    // §1's evaluation fits in 97 octets but its Replay takes 98. Count the third start even on this stop.
    const meter = new VerifyWork();
    assert.throws(() => verifyClaim(claim, p1(), {
      rosters: () => assert.fail(), bodies: () => assert.fail(), held: () => assert.fail(), meter,
      limits: { retained: { ...REPLAY_LIMITS, octets: 97 } },
    }), ExecutionLimit);
    assert.deepEqual([meter.retain.items, meter.assemblies, meter.comparisons], [1, 3, 0]);
  });

  test("§2 verifies; §3's losses and substitutions each leave it unverified", () => {
    const { claim } = twoClaim();
    assert.deepEqual([sha(claim.invocation), sha(claim.basis), sha(claim.evaluation), sha(claim.replay)],
      [TWO.invocation, TWO.basis, TWO.evaluation.digest, TWO.replay.digest]);
    const ok = verifyClaim(claim, two(), { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A });
    assert.equal(ok.r.ok, true);
    // d = 1 and k = 1 for O and C: one delivery each; the one answer.
    assert.deepEqual([ok.meter.bodyDeliveries, ok.meter.proofDeliveries, ok.meter.answers], [2, 2, 1]);
    const unverified: [string, Parameters<typeof verifyClaim>[2], Claim?][] = [
      ["A is lost", { rosters: K_ROSTER, bodies: BODIES2, held: () => heldOf(H) }],
      ["H removed everywhere", { rosters: K_ROSTER, bodies: BODIES2, held: () => nothing }],
      ["O lost", { rosters: K_ROSTER, bodies: collection([C_BODY], (b) => sha(hex(b))), held: () => H_A }],
      ["no established trust meaning", { rosters: () => null, bodies: BODIES2, held: () => H_A }],
      ["an alternative consistent Replay", { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A },
        { ...twoClaim([X2]).claim, expected: TWO.replay.digest }],
    ];
    for (const [label, x, c] of unverified) assert.equal(verifyClaim(c ?? claim, two(), x).r.ok, false, label);
    // No permission to run R: the execution decision is denied, so binding refuses.
    const denied = verifyClaim(claim, { ...two(), decide: (d) => d.kind !== "execution" }, { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A });
    assert.equal(denied.r.ok, false);
    assert.deepEqual([denied.meter.question.refusals, denied.meter.listings], [1, 0]);
    // A later receipt or a co-signature alongside the package never reaches the check: only listed bodies resolve.
    const extra = verifyClaim(claim, two(), {
      rosters: K_ROSTER, bodies: (ref) => (ref === C_REF ? [C_BODY, B_BODY] : BODIES2(ref)), held: () => H_A,
    });
    assert.equal(extra.r.ok, true);
  });

  test("§8: both valid receipt proofs; one omitted without a new address; an invalid one inside; a fresh read differs", () => {
    const both = twoClaim([X2, X]).claim;
    assert.deepEqual(sized(both.evaluation), [746, "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c"]);
    assert.equal(sha(both.replay), "f4d5477111dfd67858458429bde4f70cb58510b8f27f8cf3b95077d4d4d16564");
    const v = verifyClaim(both, two(), { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A });
    assert.equal(v.r.ok, true);
    // C has d = 1 and k = 2: both proofs on its sole lookup.
    assert.deepEqual([v.meter.bodyDeliveries, v.meter.proofDeliveries], [2, 3]);
    // Omit X from the evaluation, keep the expected digest of the two-proof report.
    const omitted = { ...claimOf(evaluationHex({ ...TWO_SPEC, authentications: [Y, X2].map(clean).sort() }), both.basis, both.invocation), expected: sha(both.replay) };
    assert.equal(verifyClaim(omitted, two(), { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A }).r.ok, false);
    // X with its last bit flipped inside the report.
    const xb = unhex(X);
    xb[xb.length - 1] = xb[xb.length - 1]! ^ 1;
    const bad = hex(xb);
    const invalid = claimOf(evaluationHex({ ...TWO_SPEC, authentications: [Y, X2, bad].map(clean).sort() }), both.basis, both.invocation);
    const vi = verifyClaim(invalid, two(), { rosters: K_ROSTER, bodies: BODIES2, held: () => H_A });
    assert.equal(vi.r.ok, false);
    assert.deepEqual([vi.meter.listed.negatives, vi.meter.executions], [1, 0]);
    // A fresh read with only X′ succeeds with a different evaluation: it cannot reproduce the two-proof Replay.
    const fresh = twoClaim([X2]).claim;
    assert.deepEqual(sized(fresh.evaluation), [577, "6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268"]);
    assert.notEqual(fresh.evaluation, both.evaluation);
    assert.equal(fresh.basis, both.basis);
  });
});
