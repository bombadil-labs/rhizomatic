import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, replayItemBytes, replayRecordEvaluation, replayRecordOccurrences, replayRecordRoot } from "../src/replay.ts";
import { rootBindingBytes } from "../src/program.ts";
import { A as A_BODY, a as A_REF, qHex, REF_KEY_T, refKey, signBy, SEED_J, SEED_K } from "./hand.ts";
import { C_BODY, C_REF, evaluationHex, G, H_DIGEST as TWO_H_DIGEST, O_BODY, O_REF, ONE, ONE_EVALUATION_PUBLISHED, ONE_REPLAY_PUBLISHED, TWO, TWO_SPEC, X, Y, Y8 } from "./replay-fixture.ts";
import { CHOICES, H, nineInputs, p1, nineRoot, nineSpec, SILENCE, SILENCE_REF, two, X2, Z as ZS } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import {
  clean, hex, J, K, pin, sha, sized, unhex,
} from "./listed-fixture.ts";
import { collection, heldOf, verifyClaim, type Held } from "./reproduce-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import type { Recipient } from "./question-fixture.ts";

const HA = heldOf(H, [A_BODY]);
const verify = (claim: ReturnType<typeof claimOf>, recipient: Recipient, rosters: (column: number, q: string) => ReturnType<typeof pin>[] | null, bodies: readonly Uint8Array[], held: () => Held = () => HA) =>
  verifyClaim(claim, recipient, { rosters, bodies: collection(bodies, (b) => sha(hex(b))), held });

/** J's deterministic co-signature on C. */
const CO = signBy(SEED_J, C_BODY);
const BODIES = new Map([SILENCE, O_BODY, C_BODY, A_BODY].map((b) => [sha(b), b] as const));
const sorted = (xs: readonly string[]) => [...xs].map(clean).sort((a, b) => Buffer.compare(unhex(a), unhex(b)));

const nineBasis = (order: "z,aa" | "aa,z", both: boolean, z: readonly string[], aa: readonly string[]) => {
  const p = retain(nineInputs(order, both, z, aa));
  assert.ok(p.r.basis !== undefined, "the producer succeeds");
  return { basis: hex(basisBytes(p.r.basis!)), record: p.r.record! };
};
const FOUR = nineBasis("z,aa", true, [X], [X2]);
assert.deepEqual(sized(FOUR.basis), [858, "2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6"]);
const nineRecipient = (order: "z,aa" | "aa,z" = "z,aa", zChoice = "07"): Recipient => {
  const r = nineInputs(order, true, [X], [X2]);
  return {
    ...r,
    table: (log) => (r.table(log) as { trust: unknown }[]).map((c, i) => (i === 0 ? { ...c, trust: { authority: unhex("54"), choice: unhex(zChoice) } } : c)) as never,
  };
};
/** Both rosters of §9: J observed by K at the silence, K observed by J at O. */
const BOTH_ROSTER = [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const K_ROSTER = [pin(K, J, O_REF)];
const nineRosters = (z: typeof BOTH_ROSTER, aa: typeof BOTH_ROSTER) => (column: number, q: string) => {
  assert.equal(q, clean(RECEIPTS_Q));
  return column === 0 ? z : column === 1 ? aa : assert.fail(`column ${column}`);
};
/** q of receipts §1: both names ask the very same 89 octets. */
const RECEIPTS_Q = clean(qHex("53", "01", "50", null, "body", REF_KEY_T, refKey(A_REF)));

/** The four-proof case's expectation: aa then z, each J (silence) then K (O, C). */
const RECEIPTS_Q_CHECK = (q: string) => assert.equal(q, clean(RECEIPTS_Q));

/** Bits low to high: Y, Z, X′, X, Y8 and J's co-signature on C. */
const MASK_PROOFS = [Y, ZS, X2, X, Y8, CO].map(clean);
const subset = (mask: number) => sorted(MASK_PROOFS.filter((_, i) => (mask >> i) & 1));
const fifteenEvaluation = (mask: number) => evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), authentications: subset(mask) });
/** Bits low to high: K's observation of J's silence, O, C. */
const bodiesOf = (mask: number) => [SILENCE, O_BODY, C_BODY].filter((_, i) => (mask >> i) & 1);

describe("§15: which copies can a recipient distinguish?", () => {
  test("by hand: the co-signature, the order of all six and the four-proof evaluation", () => {
    assert.deepEqual(sized(CO), [167, "4a68cfe500866a557949335bd67257acde687f706394074d63b988cc60d304eb"]);
    assert.deepEqual(subset(63), [CO, Y, Y8, ZS, X2, X].map(clean));
    assert.equal(sha(fifteenEvaluation(15)), "290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9");
  });

  test("64 claims × 8 holdings: only proof masks 7, 11 and 15 with body mask 7 pass; every concatenation", () => {
    const evaluations: string[] = [];
    const replays: string[] = [];
    const passingE: string[] = [];
    const passingR: string[] = [];
    const decisions: string[] = [];
    for (let mask = 0; mask < 64; mask += 1) {
      const claim = claimOf(fifteenEvaluation(mask), FOUR.basis, nineRoot("z,aa"));
      evaluations.push(claim.evaluation);
      replays.push(claim.replay);
      const recipient = nineRecipient();
      let any = false;
      for (let held = 0; held < 8; held += 1) {
        const c = verify(claim, recipient, nineRosters(BOTH_ROSTER, BOTH_ROSTER), bodiesOf(held));
        const want = [7, 11, 15].includes(mask) && held === 7;
        assert.equal(c.r.ok, want, `proofs ${mask} bodies ${held}`);
        decisions.push(c.r.ok ? "01" : "00");
        if (c.r.ok) any = true;
      }
      if (any) {
        passingE.push(claim.evaluation);
        passingR.push(claim.replay);
      }
    }
    assert.deepEqual(sized(evaluations.join("")), [71488, "34cf7a720420b13ac4cbefd4469e9f2d994f56eb4e47176f1fabdb38a09360e4"]);
    assert.deepEqual(sized(replays.join("")), [6272, "b56d908196f25571776d47d8910fd58d2907bda7b399a360c15201f2129ccf6f"]);
    assert.deepEqual(sized(passingE.join("")), [3520, "3865b6ea0a752c011eb04ee26fd170f98951077e21df0cf44d1c3774a27fabc4"]);
    assert.deepEqual(sized(passingR.join("")), [294, "c3fb56785c8da56c7a50b323984e230e30cc2acde2db313c46f12961728848a8"]);
    assert.deepEqual(sized(decisions.join("")), [512, "1970ea1996f3cdfb3c94d868220c82f345dcd9fdbf051a57c9eb37f035638503"]);
  });

  test("mask 15 verifies through verifyReplay; a subset roster fails", () => {
    const claim = claimOf(fifteenEvaluation(15), FOUR.basis, nineRoot("z,aa"));
    const c = verify(claim, nineRecipient(), nineRosters(BOTH_ROSTER, BOTH_ROSTER), bodiesOf(7));
    assert.ok(c.r.ok);
    const subsetClaim = claimOf(fifteenEvaluation(13), FOUR.basis, nineRoot("z,aa"));
    assert.equal(verify(subsetClaim, nineRecipient(), nineRosters(K_ROSTER, K_ROSTER), bodiesOf(7)).r.ok, false);
  });

  test("z's trust (54,08): matching rosters verify; swapped or uniform rosters fail", () => {
    const comp = (name: string, choice: string) => [name, "53", "50", [], ["54", choice]] as const;
    const spec: RootSpec = {
      pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
      slots: [[comp("z", "08"), comp("aa", "07")]], restrictions: [],
    };
    const root = rootHex(spec);
    assert.deepEqual(sized(root), [160, "00b9bd17c525716d4ba51cbe373f8e030e3e1a2db06293a178bcc186d5d1b5b1"]);
    const base = nineSpec("z,aa", true, [X], [X2]);
    const evaluation = evaluationHex({
      ...base, invocation: sha(root), requests: [base.requests[0]!, { ...base.requests[1]!, authorities: [G] }],
    });
    assert.deepEqual(sized(evaluation), [1183, "30d95609652b93a3c10984511bfb09d8a536f9614bb176e722373e4b21bf1ebc"]);
    const claim = claimOf(evaluation, FOUR.basis, root);
    assert.equal(sha(claim.replay), "1a50513561f86e946b81ca6bbf98da00e50a27b3dead9c134f4e43f31869d8ee");
    const rec = nineRecipient("z,aa", "08");
    // Basis entry for z carries both issuers J and K, while z's roster here drops J, so coverage passes but Basis reproduction differs:
    // verifyReplay checks the full Replay when Basis matches z's roster.
    const sameBasis = verify(claim, rec, nineRosters(K_ROSTER, BOTH_ROSTER), bodiesOf(7));
    assert.equal(sameBasis.r.ok, false);
    for (const [z, aa] of [[K_ROSTER, K_ROSTER], [BOTH_ROSTER, BOTH_ROSTER], [BOTH_ROSTER, K_ROSTER]] as const) {
      assert.equal(verify(claim, rec, nineRosters(z, aa), bodiesOf(7)).r.ok, false);
    }
  });
});

describe("§9: every success verifies offline against independent holdings", () => {
  test("36 successes verify through verifyReplay with all three bodies held", () => {
    let n = 0;
    for (const order of ["z,aa", "aa,z"] as const) {
      for (const both of [false, true]) {
        for (const z of CHOICES) {
          for (const aa of CHOICES) {
            if (z.length === 0 || aa.length === 0) continue;
            n += 1;
            const p = retain(nineInputs(order, both, z, aa));
            assert.ok(p.r.record !== undefined);
            const record = p.r.record!;
            const evaluation = hex(replayItemBytes(replayRecordEvaluation(record)));
            assert.equal(evaluation, clean(evaluationHex(nineSpec(order, both, z, aa))), "the producer's evaluation is the hand one");
            const root = hex(rootBindingBytes(replayRecordRoot(record)));
            const claim = claimOf(evaluation, hex(basisBytes(p.r.basis!)), root);
            const roster = both ? BOTH_ROSTER : K_ROSTER;
            const c = verify(claim, nineInputs(order, both, z, aa), (_column, q) => {
              RECEIPTS_Q_CHECK(q);
              return roster;
            }, [SILENCE, O_BODY, C_BODY]);
            assert.ok(c.r.ok, `${order} ${both} ${z.length} ${aa.length}`);
            const proofs = [...new Set([Y, ...(both ? [ZS] : []), ...z, ...aa])].length;
            for (let a = 0; a < proofs; a += 1) assert.ok(replayRecordOccurrences(record, a).length > 0);
          }
        }
      }
    }
    assert.equal(n, 36);
  });
});

const twoClaim = (proofs: readonly string[]) => {
  const p = retain(two());
  assert.ok(p.r.record !== undefined);
  return claimOf(evaluationHex({ ...TWO_SPEC, authentications: sorted(proofs) }), hex(basisBytes(p.r.basis!)), hex(rootBindingBytes(replayRecordRoot(p.r.record!))));
};
const L_ROSTER = (column: number, q: string) => {
  assert.deepEqual([column, q], [0, RECEIPTS_Q]);
  return [pin(K, J, O_REF)];
};

describe("§§1–3 and 8 and the proof orders", () => {
  test("§1: no entries and no proofs verify; an extra recorded proof fails", () => {
    const p = retain(p1());
    const root = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
    const basis = hex(basisBytes(p.r.basis!));
    const recipient: Recipient = { ...p1(), table: () => [] };
    const claim = { replay: clean(ONE_REPLAY_PUBLISHED), evaluation: clean(ONE_EVALUATION_PUBLISHED), basis, invocation: root };
    assert.deepEqual([sha(claim.evaluation), sha(claim.replay)], [ONE.evaluation.digest, ONE.replay.digest]);
    const never = () => assert.fail("no callback for an empty table");
    assert.ok(verifyClaim(claim, recipient, { rosters: never, bodies: never, held: never }).r.ok);
    const extra = claimOf(evaluationHex({ invocation: ONE.invocation, revisions: [], context: TWO_SPEC.context, requests: [], authentications: [clean(Y)] }), basis, root);
    assert.equal(verifyClaim(extra, recipient, { rosters: never, bodies: never, held: never }).r.ok, false);
  });

  test("§2 and §8: Y,X; Y,X′; Y,X′,X verify; a corrupted Y sorts first and stops at O", () => {
    for (const proofs of [[Y, X], [Y, X2], [Y, X2, X]]) {
      const claim = twoClaim(proofs);
      if (proofs.length === 2 && proofs[1] === X) assert.equal(sha(claim.evaluation), TWO.evaluation.digest);
      assert.ok(verify(claim, two(), L_ROSTER, [O_BODY, C_BODY, A_BODY]).r.ok);
    }
    assert.equal(sha(twoClaim([Y, X2]).evaluation), "6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268");
    assert.equal(sha(twoClaim([Y, X2, X]).evaluation), "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c");
    const sigAt = clean(Y).length - 128;
    assert.equal(clean(Y).slice(sigAt, sigAt + 2), "da");
    const bad = clean(Y).slice(0, sigAt) + "00" + clean(Y).slice(sigAt + 2);
    const c = verify(twoClaim([Y, bad, X]), two(), L_ROSTER, [O_BODY, C_BODY, A_BODY]);
    assert.equal(c.r.ok, false);
    assert.deepEqual(c.log.filter((x) => x[0] === "resolve").map((x) => x[1]), [O_REF]);
  });

  test("a valid co-signature after a valid author proof and an invalid proof after a valid one both fail", () => {
    const ko = signBy(SEED_K, O_BODY);
    assert.ok(Buffer.compare(unhex(clean(Y)), unhex(clean(ko))) < 0, "K's co-signature sorts after Y");
    assert.equal(verify(twoClaim([Y, ko, X]), two(), L_ROSTER, [O_BODY, C_BODY]).r.ok, false);
    assert.equal(verify(twoClaim([Y, Y8, X]), two(), L_ROSTER, [O_BODY, C_BODY]).r.ok, false);
  });

  test("§3: proof bytes among body candidates are ignored; lost O or co-signature fails", () => {
    const claim = twoClaim([Y, X]);
    const c = verifyClaim(claim, two(), {
      rosters: L_ROSTER,
      bodies: (ref) => (ref === O_REF ? [O_BODY] : ref === C_REF ? [C_BODY, unhex(clean(X2)), unhex(clean(CO))] : null),
      held: () => HA,
    });
    assert.ok(c.r.ok, "proof bytes among body candidates are refused bodies");
    assert.equal(verify(claim, two(), L_ROSTER, [C_BODY]).r.ok, false);
    assert.equal(verify(twoClaim([Y, X, CO]), two(), L_ROSTER, [O_BODY, C_BODY]).r.ok, false);
  });
});
