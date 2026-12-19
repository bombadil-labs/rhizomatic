// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 1: vectors/alg2/replay.md §17, the 36
// original successes of §9, the changed Ref of §17 and the two-trust case of §15 with the stale and
// the corrected Basis. Every report is built by the hand encoders from §9's coordinates; each
// actual Basis is checked against the producer and the published concatenations and
// transcription rows. The expected decision of every case is derived below
// from §17's rules, before the witness runs. Every original route is armed to throw.
//
// Why can a report list two fully authenticated answers and still fail without the recipient asking
// for either response? With no key R never reads, so the listed entries are extras: the run uses
// none of them and the check fails before assembly, with no pin or answer call. When can a hit and a
// miss for the same key coexist? See ./reproduce-both.test.ts (§18).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay } from "../src/retain.ts";
import { A as A_BODY } from "./hand.ts";
import { C_BODY, evaluationHex, G, O_BODY, O_REF, TWO_SPEC, X, Y } from "./replay-fixture.ts";
import { HA_SILENCE, H, nineInputs, nineSpec, CHOICES, SILENCE, SILENCE_REF, X2, Z } from "./retain-cases.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { ar, clean, hex, J, K, pin, sha, sized } from "./listed-fixture.ts";
import { pairValue } from "./root-fixture.ts";
import { answersOf, collection, heldOf, nothing, verifyClaim, type Held } from "./reproduce-fixture.ts";
import { A_REF_KEY_FLIP, EMPTY_ARG, nineRootWith, readBasis, twoTrustInputs } from "./reproduce-cases.ts";
import { Q_ARG } from "./basis-fixture.ts";

type Order = "z,aa" | "aa,z";
const ORDERS: readonly Order[] = ["z,aa", "aa,z"];
const BOTH = [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const K_ONLY = [pin(K, J, O_REF)];
const BODIES = collection([SILENCE, O_BODY, C_BODY], (b) => sha(hex(b)));
const ALL_PROOFS = [Y, Z, X2, X].map(clean).sort();

/** The recipient of §17: the four-proof routes (armed by the check), the slot order and r chosen. */
const recipient = (order: Order, key: boolean) => {
  const r = nineInputs(order, true, [X], [X2]);
  return { ...r, args: () => [["r", pairValue(key ? Q_ARG : EMPTY_ARG)]] as const };
};
/** Require the producer to agree with the hand encoding. */
const actualBasis = (order: Order, key: boolean): string => {
  const p = retain({ ...recipient(order, key), args: () => [["r", pairValue(key ? Q_ARG : EMPTY_ARG)]] });
  assert.ok(p.r.basis !== null, "the producer succeeds");
  const expected = readBasis(order, key);
  assert.equal(hex(basisBytes(p.r.basis!)), expected);
  return expected;
};
/** o's other value: the empty Set and the singleton of the empty record exchange their payloads 80 and 81 80. */
const otherO = (basis: string): string => {
  const items = arrayItems(basis);
  const [type, payload] = arrayItems(items[10]!);
  const o = arrayItems(payload!);
  assert.equal(o.length, 1);
  const flipped = o[0] === "80" ? "8180" : o[0] === "8180" ? "80" : assert.fail("o is {} or {()}");
  items[10] = ar(type!, ar(flipped));
  return ar(...items);
};
/** The Basis slot reversed; the table stays in name order. */
const reversedSlot = (basis: string): string => {
  const items = arrayItems(basis);
  const slots = arrayItems(items[7]!);
  assert.equal(slots.length, 1);
  items[7] = ar(ar(...arrayItems(slots[0]!).reverse()));
  return ar(...items);
};
/** One listed entry by §17's digit: 0 omits it, 1 strict false, 2 strict true; authorities as in §9. */
const entry = (name: string, digit: number) =>
  ({ name, index: "body", key: TWO_SPEC.requests[0]!.key, strict: digit === 1 ? "f4" : "f5", authorities: [HA_SILENCE, G] });
const evaluationOf = (order: Order, key: boolean, aa: number, z: number) => {
  const requests = [...(aa === 0 ? [] : [entry("aa", aa)]), ...(z === 0 ? [] : [entry("z", z)])];
  return evaluationHex({
    invocation: sha(nineRootWith(order, key ? Q_ARG : EMPTY_ARG)), revisions: [["aa", "01"], ["z", "01"]], context: TWO_SPEC.context,
    requests, authentications: requests.length === 0 ? [] : ALL_PROOFS,
  });
};
const DELIVERIES = ["none", "H", "HA"] as const;
type Delivery = (typeof DELIVERIES)[number];
const heldBy = (d: Delivery): Held => (d === "none" ? nothing : d === "H" ? heldOf(H) : heldOf(H, [A_BODY]));

describe("§17: which answers did the program need?", () => {
  test("108 reports × 9 deliveries: 972 decisions, the classification, every concatenation and the answer log", () => {
    const actual = new Map<string, string>();
    for (const order of ORDERS) for (const key of [false, true]) actual.set(`${order}${key}`, actualBasis(order, key));
    // The published transcription rows: (z, aa) with no key, and §9's four-proof Basis.
    assert.deepEqual(sized(actual.get("z,aafalse")!), [121, "f81692f32c92b495f1d6306a3e32617825001d20044715199b07e43d9e415845"]);
    assert.deepEqual(sized(actual.get("z,aatrue")!), [858, "2863f28a6f791962ea45eff23ecbbc0b31776b83e2ec5fbe553122169b6df0b6"]);
    // Reversing the slot of one order's actual Basis gives the other order's: only the slot differs.
    assert.equal(reversedSlot(actual.get("z,aatrue")!), actual.get("aa,ztrue"));
    const invocations: string[] = [];
    const evaluations: string[] = [];
    const bases: string[] = [];
    const replays: string[] = [];
    const passing = { invocations: [] as string[], evaluations: [] as string[], bases: [] as string[], replays: [] as string[] };
    const decisions: string[] = [];
    const classes = { extraNoKey: 0, missingOrFalse: 0, missingHA: 0, wrongO: 0, wrongSlot: 0, pass: 0 };
    for (const order of ORDERS) {
      for (const key of [false, true]) {
        const own = actual.get(`${order}${key}`)!;
        const root = nineRootWith(order, key ? Q_ARG : EMPTY_ARG);
        for (let aa = 0; aa < 3; aa += 1) {
          for (let z = 0; z < 3; z += 1) {
            const ev = evaluationOf(order, key, aa, z);
            for (const variant of ["actual", "o", "slot"] as const) {
              const basis = variant === "actual" ? own : variant === "o" ? otherO(own) : reversedSlot(own);
              const claim = claimOf(ev, basis, root);
              invocations.push(claim.invocation);
              evaluations.push(claim.evaluation);
              bases.push(claim.basis);
              replays.push(claim.replay);
              // Positions in name order among the listed entries.
              const names = [...(aa === 0 ? [] : ["aa"]), ...(z === 0 ? [] : ["z"])];
              for (const da of DELIVERIES) {
                for (const dz of DELIVERIES) {
                  // The first applicable difference of §17, independent of the witness's order of work.
                  const listedEmpty = aa === 0 && z === 0;
                  let want: keyof typeof classes;
                  if (!key && !listedEmpty) want = "extraNoKey";
                  else if (key && (aa !== 2 || z !== 2)) want = "missingOrFalse";
                  else if (key && (da !== "HA" || dz !== "HA")) want = "missingHA";
                  else if (variant === "o") want = "wrongO";
                  else if (variant === "slot") want = "wrongSlot";
                  else want = "pass";
                  classes[want]++;
                  const v = verifyClaim(claim, { ...recipient(order, key) }, {
                    rosters: () => BOTH, bodies: BODIES, held: (p) => heldBy(names[p] === "aa" ? da : dz),
                  });
                  assert.deepEqual([v.meter.question.matches, v.meter.listed.passes], [1, 1]);
                  assert.equal(v.r.ok, want === "pass", `${order} ${key} ${aa}${z} ${variant} ${da}/${dz}`);
                  decisions.push(v.r.ok ? "01" : "00");
                  if (v.r.ok) {
                    passing.invocations.push(claim.invocation);
                    passing.evaluations.push(claim.evaluation);
                    passing.bases.push(claim.basis);
                    passing.replays.push(claim.replay);
                  }
                  // The answer log: with one key and 22, (z, aa) asks 1 then 0 and (aa, z) 0 then 1.
                  // Otherwise no answer: a missing entry or a false flag stops at the pins.
                  const asked = answersOf(v.log);
                  if (key && aa === 2 && z === 2) assert.deepEqual(asked, order === "z,aa" ? [1, 0] : [0, 1]);
                  else assert.deepEqual(asked, []);
                  // The roster and resolver are asked only by the 4.19 check, before any answer.
                  const firstAnswer = v.log.findIndex((x) => x[0] === "answer");
                  if (firstAnswer >= 0) assert.ok(v.log.slice(firstAnswer).every((x) => x[0] === "answer"));
                  // With no key, no pin at all even with two fully signed extras.
                  if (!key) assert.equal(v.meter.pins, 0);
                }
              }
            }
          }
        }
      }
    }
    assert.deepEqual(classes, { extraNoKey: 432, missingOrFalse: 432, missingHA: 48, wrongO: 20, wrongSlot: 20, pass: 20 });
    assert.deepEqual(sized(invocations.join("")), [15390, "b20127b858094f7690529ad07f3a420c14df559cf64fe617b565467e6bb04e70"]);
    assert.deepEqual(sized(evaluations.join("")), [111948, "f674c0eee1277587e2a76e11c43ce600218fc6d749fc8fae207e107bc369ee09"]);
    assert.deepEqual(sized(bases.join("")), [52866, "81ae1a092881ea6d31544e311c9c6f9560720154b6e140bd856a1a3792322cf9"]);
    assert.deepEqual(sized(replays.join("")), [10584, "bc2c3074dd2be752a65a6e6fc29362e11ff6ee0f4a664265ffa250f0514229d1"]);
    assert.deepEqual(sized(passing.invocations.join("")), [2570, "59ec20b099d409b8e32832dd70e76436a6067142fe3a45d42f92e63a47b78992"]);
    assert.deepEqual(sized(passing.evaluations.join("")), [4138, "7adbce8e39aa083f60d755d7614f03953a35e82bef02b21ed6d96c8ec39e16e6"]);
    assert.deepEqual(sized(passing.bases.join("")), [3894, "90eb0d98d719ce064fb768608a263e72682da0aced3837e96a598ec5d063dbe0"]);
    assert.deepEqual(sized(passing.replays.join("")), [1960, "803add6b63fceee1976f83b04c7e342cac6b5bc00a6aa8bf981d859e5d165e4a"]);
    assert.deepEqual(sized(decisions.join("")), [972, "4248068ccca615ec598214af84c3e6da94d18275f16d1cca451aeb59ab5dbcdf"]);
  });

  test("the transcription rows: (z, aa) with no key verifies at 00 and fails at 22 with the same Basis", () => {
    const root = nineRootWith("z,aa", EMPTY_ARG);
    assert.deepEqual(sized(root), [125, "057969695a3b102618620ecdf6cedb611ae5ce2cbb0f88f7b90ca7051e2f3c89"]);
    const basis = actualBasis("z,aa", false);
    const e00 = evaluationOf("z,aa", false, 0, 0);
    const e22 = evaluationOf("z,aa", false, 2, 2);
    assert.deepEqual(sized(e00), [87, "c1fd97a110c03182e161edc84ce0ab5aca2d5886efe5937eb54ce7686497ef99"]);
    assert.deepEqual(sized(e22), [1286, "85d1c9d8156b9f88485a21052c04a29f907eeee416621a0b02b314705e229cca"]);
    const c00 = claimOf(e00, basis, root);
    const c22 = claimOf(e22, basis, root);
    assert.equal(sha(c00.replay), "dfc4bbea38c1819b9cd22300f1f35ce4af3ba728e2a0c5270f102e202d0cbfc2");
    assert.equal(sha(c22.replay), "f8bd37c751e6b013b3315a2690edaa1f69c45066e8fb0ed121f5d4508d9b4c5c");
    const never = () => assert.fail("no answer is asked without a key");
    const v00 = verifyClaim(c00, recipient("z,aa", false), { rosters: () => BOTH, bodies: BODIES, held: never });
    assert.equal(v00.r.ok, true);
    assert.deepEqual(v00.log, []);
    // 22: both entries authenticate (4.19 asks two rosters and resolves), but the run uses neither.
    const v22 = verifyClaim(c22, recipient("z,aa", false), { rosters: () => BOTH, bodies: BODIES, held: never });
    assert.equal(v22.r.ok, false);
    assert.deepEqual(v22.log.filter((x) => x[0] === "roster").length, 2);
    assert.deepEqual([v22.meter.listed.passes, v22.meter.executions, v22.meter.pins, v22.meter.answers, v22.meter.matched], [1, 1, 0, 0, 0]);
    // Extras fail before assembly: no item is built and nothing is compared.
    assert.deepEqual([v22.meter.assemblies, v22.meter.comparisons, v22.meter.retain.items], [0, 0, 0]);
  });

  test("the changed Ref: both answers authenticate, neither question matches, the throwing answer function is never called", () => {
    const flipped = A_REF_KEY_FLIP;
    const root = nineRootWith("z,aa", flipped);
    assert.deepEqual(sized(root), [160, "84a4ad04e0871a05a69caf87b7458cb64a17e1c181d6c3b9bf8a74ab3d6079c0"]);
    const original = evaluationHex(nineSpec("z,aa", true, [X], [X2]));
    const ev = evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), invocation: sha(root) });
    assert.deepEqual(sized(ev), [1286, "526754ba1477b86041fa267f8b415f8015f1494e657fb3647abbfe149189c5ea"]);
    assert.notEqual(ev, original);
    const claim = claimOf(ev, actualBasis("z,aa", true), root);
    assert.equal(sha(claim.replay), "08525e40ab5c82918eaff958fc9426bfb1c44b0af4939a0d879da36588d6eae6");
    const v = verifyClaim(claim, { ...recipient("z,aa", true), args: () => [["r", pairValue(flipped)]] }, {
      rosters: () => BOTH, bodies: BODIES, held: () => assert.fail("no response can serve the new demand"),
    });
    assert.equal(v.r.ok, false);
    // The coverage check passed; the first pin of the run (z's new q) found no listed entry.
    assert.deepEqual([v.meter.listed.passes, v.meter.pins, v.meter.misses, v.meter.matched, v.meter.answers], [1, 1, 1, 0, 0]);
  });

  test("§15's two trust choices: all four proofs resolve; the stale Basis fails, the corrected one verifies", () => {
    const t = twoTrustInputs();
    const p = retain(t.inputs);
    assert.ok(p.r.record !== null);
    const corrected = readBasis("z,aa", true, "two-trust");
    assert.equal(hex(basisBytes(p.r.basis!)), corrected);
    assert.deepEqual(sized(corrected), [822, "676450e33097925378eb07bc765067d6a36c3992b7b941794f8960b180511d05"]);
    const ev = evaluationHex({
      ...nineSpec("z,aa", true, [X], [X2]), invocation: sha(t.root),
      requests: [entry("aa", 2), { ...entry("z", 2), authorities: [G] }],
    });
    assert.deepEqual(sized(ev), [1183, "30d95609652b93a3c10984511bfb09d8a536f9614bb176e722373e4b21bf1ebc"]);
    assert.equal(hex(replayItemBytes(replayRecordEvaluation(p.r.record!))), ev, "the producer agrees with the hand evaluation");
    const rosters = (column: number) => (column === 0 ? K_ONLY : BOTH);
    const held = () => heldOf(H, [A_BODY]);
    const stale = claimOf(ev, actualBasis("z,aa", true), t.root);
    assert.equal(sha(stale.replay), "1a50513561f86e946b81ca6bbf98da00e50a27b3dead9c134f4e43f31869d8ee");
    const vs = verifyClaim(stale, t.recipient, { rosters, bodies: BODIES, held });
    assert.equal(vs.r.ok, false);
    // The evaluation agreed; the Basis comparison failed (it still lists J as silent at z).
    assert.deepEqual([vs.meter.comparisons, vs.meter.matched, vs.meter.answers], [2, 2, 2]);
    const good = claimOf(ev, corrected, t.root);
    assert.equal(sha(good.replay), "f741a066f97b07b8f1d055965f7f53514cef37c02790f6b53e91e17cdc680334");
    assert.equal(hex(replayItemBytes(replayRecordReplay(p.r.record!))), good.replay);
    const vg = verifyClaim(good, t.recipient, { rosters, bodies: BODIES, held });
    assert.equal(vg.r.ok, true);
    // Five body deliveries: the silence only at aa (d 1, k 1), O twice (d 2, k 1), C twice (d 2, k 2).
    // All four proofs reach the run: max(d, k) proofs per body, 1 + 2 + 2.
    assert.deepEqual([vg.meter.lookups, vg.meter.bodyDeliveries, vg.meter.proofDeliveries, vg.meter.comparisons], [5, 5, 5, 3]);
  });

  test("the 36 original successes of §9 verify on their own inputs; the 28 refusals produce nothing to verify", () => {
    const bases: string[] = [];
    const evaluations: string[] = [];
    let successes = 0;
    let refusals = 0;
    for (const order of ORDERS) {
      for (const both of [false, true]) {
        for (const z of CHOICES) {
          for (const aa of CHOICES) {
            const inputs = nineInputs(order, both, z, aa);
            const p = retain(inputs);
            if (z.length === 0 || aa.length === 0) {
              // A missing proof of C refuses incomplete at instructions[0]: no record to verify.
              assert.deepEqual(p.r.outcome.ok ? null : [p.r.outcome.reason, p.r.outcome.site], ["incomplete", [["instructions", 0]]]);
              assert.equal(p.r.record, null);
              refusals += 1;
              continue;
            }
            assert.ok(p.r.basis !== null);
            const basis = hex(basisBytes(p.r.basis!));
            const ev = evaluationHex(nineSpec(order, both, z, aa));
            bases.push(basis);
            evaluations.push(ev);
            const v = verifyClaim(claimOf(ev, basis, nineRootWith(order, Q_ARG)), inputs, {
              rosters: () => (both ? BOTH : K_ONLY), bodies: BODIES, held: () => heldOf(H, [A_BODY]),
            });
            assert.equal(v.r.ok, true, `${order} ${both} ${z.length} ${aa.length}`);
            // The proofs of C: one per lookup after the first; max(d, k) in all.
            const k = new Set([...z, ...aa]).size;
            assert.equal(v.meter.proofDeliveries, 2 + (both ? 2 : 0) + Math.max(2, k));
            successes += 1;
          }
        }
      }
    }
    assert.deepEqual([successes, refusals], [36, 28]);
    assert.deepEqual(sized(bases.join("")), [29592, "c17e3b2ad6998083e70c97d6e78419b8885017a262d13b2225608d398794785d"]);
    assert.deepEqual(sized(evaluations.join("")), [38194, "76393ef37ebe0188585754b06e57dd56f8ab084b9d9ba0f195c595f826ec7cc8"]);
  });
});
