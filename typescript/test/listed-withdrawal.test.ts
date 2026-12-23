import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, replayRecordRoot } from "../src/replay.ts";
import { rootBindingBytes } from "../src/program.ts";
import { response, INCOMING_T, POINTER_T, OBSERVATION, observation, wrap, author } from "./hand.ts";
import { bodyResp, proofResp } from "./policy-fixture.ts";
import { FIVE, handoffFile } from "./replay-fixture.ts";
import { arrayItems, questionParts, retain } from "./retain-fixture.ts";
import { claimOf, type Claim } from "./question-fixture.ts";
import { entriesOf } from "./handoff-fixture.ts";
import {
  ar, bs, clean, EVALUATION_ITEMS, evaluationWith, FILE, FILE_POSITION, hex, J, K, member, oneRecipient, ORIGINAL_PROOFS,
  ORIGINAL_REQUESTS, P, pin, proofRef, Q4, sha, sized, twoRecipient, TWO_CONTEXT, unhex, withAuthorities, WITHDRAW_PINS, Z, Z2,
} from "./listed-fixture.ts";
import { collection, verifyClaim } from "./reproduce-fixture.ts";
import { hd, O1_PROOF as O1_PROOF_HEX } from "./hand.ts";
import { utf8Order } from "./helpers/cbor.ts";
import { LAB, withdrawHeld } from "./helpers/relay.ts";

/** The stipulated observation and receipt of each q, from the handoff fixture's evidence. */
const EVIDENCE = new Map([...LAB.evidence].map(([k, ev]) => [clean(LAB.questions.get(k)!.q), { o: ev.o, z: ev.z }] as const));
const COMMITTED = new Map([...LAB.questions.values()].map((x) => [clean(x.q), sha(clean(x.resp))] as const));
const EMPTY = new Set([sha(clean(response(INCOMING_T.rt, POINTER_T, []))), sha(clean(bodyResp([]))), sha(clean(proofResp([])))]);
/** The coverage bodies alone: every stipulated observation and receipt, no row body. */
const COVERAGE_ONLY = [...EVIDENCE.values()].flatMap((e) => [e.o, e.z]);
/** The table is R, E, M, A; the q's component names its column. */
const COLUMN: Record<string, number> = { R: 0, E: 1, M: 2, A: 3 };
const COMPONENT = new Map([...LAB.questions.values()].map((x) => [clean(x.q), x.component] as const));
/** The recipient's independent rosters: K observed by J at the stipulated observation. */
const stipulated = (over: ReadonlyMap<string, string> = new Map()) => (column: number, q: string) => {
  assert.equal(column, COLUMN[COMPONENT.get(q)!], "each q under its own column");
  return [pin(K, J, over.get(q) ?? WITHDRAW_PINS.get(q)!)];
};
const ORIGINAL = (): Claim => ({ replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") });
const ALL = new Map([...FILE, Z2].map((b) => [sha(b), b] as const));
const ORDERED_Q = (() => {
  const seen = new Map<string, { name: string; q: string }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q) });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key))).map((x) => x.q);
})();

const verifyOne = (claim: Claim, bodies: readonly Uint8Array[] = COVERAGE_ONLY, over: ReadonlyMap<string, string> = new Map()) =>
  verifyClaim(claim, oneRecipient("01"), { rosters: stipulated(over), bodies: collection(bodies, (b) => sha(hex(b))), held: withdrawHeld });

describe("§16: does the receipt still have an author?", () => {
  test("the original: 21 commitments, eight to empty sets; the 84 position octets; the §11 columns; verifies through verifyReplay", () => {
    assert.ok(verifyOne(ORIGINAL()).r.ok);
    const qs = ORDERED_Q;
    assert.equal(qs.filter((q) => EMPTY.has(COMMITTED.get(q)!)).length, 8);
    assert.equal(qs[4], Q4);
    const proofAt = (ref: string) => ORIGINAL_PROOFS.findIndex((p) => proofRef(p) === ref);
    const hand = qs.flatMap((q) => {
      const e = EVIDENCE.get(q)!;
      return [FILE_POSITION.get(sha(e.o))!, proofAt(sha(e.o)), FILE_POSITION.get(sha(e.z))!, proofAt(sha(e.z))];
    });
    assert.deepEqual(hand.slice(16, 20), [21, 14, 44, 40]);
    assert.deepEqual(hand.slice(48, 52), [24, 13, 47, 22]);
    assert.deepEqual(sized(hex(Uint8Array.from(hand))), [84, "76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83"]);
    const obsCol = qs.map((q) => hex(EVIDENCE.get(q)!.o)).join("");
    const recCol = qs.map((q) => hex(EVIDENCE.get(q)!.z)).join("");
    assert.deepEqual(sized(obsCol), [6072, "e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e"]);
    assert.deepEqual(sized(recCol), [5253, "a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8"]);
  });

  test("withholding member 21 or member 44 fails", () => {
    for (const k of [21, 44]) {
      assert.equal(verifyOne(ORIGINAL(), COVERAGE_ONLY.filter((b) => sha(b) !== sha(FILE[k]!))).r.ok, false, `member ${k}`);
    }
  });

  test("the second proof of the archive receipt: Add verifies; Remove fails even with Z2 beside the report", () => {
    const withProofs = (ps: readonly string[]) => ar(...EVALUATION_ITEMS.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const add = withProofs([...ORIGINAL_PROOFS, hex(Z2)].sort((a, b) => Buffer.compare(unhex(a), unhex(b))));
    const remove = withProofs(ORIGINAL_PROOFS.filter((_, i) => i !== 40));
    assert.deepEqual(sized(add), [12025, "09be12963f52707a960947d7828d2cdb286a3ad022d6905c01876ef246d547d3"]);
    assert.deepEqual(sized(remove), [11687, "723dd7175632a4f8a636a6a6d309ebd58c7d519bdf6eb20f869a5b3dc9bd9f2c"]);
    const addClaim = claimOf(add, member("basis"), member("invocation"));
    const removeClaim = claimOf(remove, member("basis"), member("invocation"));
    assert.equal(sha(addClaim.replay), "d1db679e9b6ded5bdc9cc4299948225d5220fc048f08be6fe2d8c43b7c9f5eb2");
    assert.equal(sha(removeClaim.replay), "8ac095f04664060fa9dc44eb72915d18f6529dd315a21c01e91087e9e286e7e3");
    assert.ok(verifyOne(addClaim).r.ok);
    assert.equal(verifyOne(addClaim, COVERAGE_ONLY.filter((b) => sha(b) !== sha(Z))).r.ok, false);
    const proof40 = unhex(ORIGINAL_PROOFS[40]!);
    assert.equal(proofRef(ORIGINAL_PROOFS[40]!), sha(Z));
    const baseBodies = collection(COVERAGE_ONLY, (b) => sha(hex(b)));
    const removed = verifyClaim(removeClaim, oneRecipient("01"), {
      rosters: stipulated(),
      bodies: (ref) => (ref === sha(Z) ? [Z, Z2, proof40] : baseBodies(ref)),
      held: withdrawHeld,
    });
    assert.equal(removed.r.ok, false);
  });

  test("the §5 edits under their own addresses: all fail offline verification", () => {
    const original = member("evaluation");
    const proofs = ORIGINAL_PROOFS;
    const withAuth = (ps: readonly string[]) => ar(...EVALUATION_ITEMS.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const remove14 = withAuth(proofs.filter((_, i) => i !== 14));
    const at4 = original.indexOf(FIVE.pins[0].observation);
    const pin12 = original.slice(0, at4) + FIVE.pins[1].observation + original.slice(at4 + 64);
    const publicationProof = hexOfFile("publication-proof.cbor");
    const at = proofs.findIndex((p) => Buffer.compare(unhex(publicationProof), unhex(p)) < 0);
    const publication = withAuth([...proofs.slice(0, at), publicationProof, ...proofs.slice(at)]);
    for (const [k, evaluation] of [["remove14", remove14], ["pin12", pin12], ["publication", publication]] as const) {
      assert.deepEqual(sized(evaluation), [FIVE.edits[k].octets, FIVE.edits[k].evaluation], k);
      const claim = claimOf(evaluation, member("basis"), member("invocation"));
      assert.equal(verifyOne(claim).r.ok, false, k);
    }
    const ff = original.replace(bs(publicationProof), bs("ff"));
    assert.equal(sha(ff), FIVE.edits.ff.evaluation);
    assert.equal(verifyOne(claimOf(ff, member("basis"), member("invocation"))).r.ok, false);
    const basis = unhex(member("basis"));
    const offset = member("basis").indexOf(O1_PROOF_HEX) / 2 + O1_PROOF_HEX.length / 2 - 1;
    basis[offset] = basis[offset]! ^ 1;
    const flipped = claimOf(original, hex(basis), member("invocation"));
    assert.equal(sha(flipped.replay), FIVE.flip.replay);
    assert.equal(verifyOne(flipped).r.ok, false);
  });

  test("A given M's member, then M's whole observation, under altered pins; and against the original choices", () => {
    const M_RECEIPT = FILE[47]!;
    const P_M = wrap(J, OBSERVATION, observation(Q4, K, "01", [sha(M_RECEIPT)]));
    const M_OBS = FILE[24]!;
    assert.equal(sha(M_OBS), FIVE.pins[1].observation);
    for (const [obs, extra] of [[P_M, [hex(author(P_M))]], [M_OBS, []]] as const) {
      const requests = ORIGINAL_REQUESTS.map((r, i) => (i === 4 ? withAuthorities(r, [[K, J, sha(obs)]]) : r));
      const dropped = new Set([sha(P), sha(Z)]);
      const proofs = [...ORIGINAL_PROOFS.filter((p) => !dropped.has(proofRef(p))), ...extra];
      const claim = claimOf(evaluationWith(sha(member("invocation")), requests, proofs), member("basis"), member("invocation"));
      const altered = verifyOne(claim, [...COVERAGE_ONLY, P_M], new Map([[Q4, sha(obs)]]));
      assert.equal(altered.r.ok, false);
      const asked = altered.log.filter((x) => x[0] === "resolve").map((x) => x[1]);
      assert.ok(asked.includes(sha(obs)));
      if (obs === P_M) assert.ok(asked.includes(sha(M_RECEIPT)));
      assert.equal(verifyOne(claim).r.ok, false);
    }
  });

  test("Two with its own inputs verifies through verifyReplay", () => {
    const { level: _level, ...inputs } = twoRecipient();
    const p = retain(inputs);
    const root = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
    const basis = hex(basisBytes(p.r.basis!));
    assert.deepEqual(sized(root), [425, "a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a"]);
    const one = arrayItems(member("evaluation"));
    const evaluation = ar(...one.slice(0, 3), bs(sha(root)), one[4]!, clean(TWO_CONTEXT), ...one.slice(6));
    assert.deepEqual(sized(evaluation), [11634, "f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23"]);
    const claim = claimOf(evaluation, basis, root);
    assert.equal(sha(claim.replay), "90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d");
    const c = verifyClaim(claim, twoRecipient(), {
      rosters: stipulated(), bodies: collection(COVERAGE_ONLY, (b) => sha(hex(b))), held: withdrawHeld,
    });
    assert.ok(c.r.ok);
  });
});

const hexOfFile = (name: string) => hex(handoffFile(name));
