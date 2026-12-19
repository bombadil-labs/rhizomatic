// Slice 4.19 (docs/alg2/4-19-replay-coverage.md), evidence 3: vectors/alg2/replay.md §16. One at
// Withdraw from the committed file, the independent handoff pins of handoff §4 (as the handoff
// fixture stipulates them, K observed by J for every q, never read from member 51), the coverage
// bodies alone, the §16 edits, the §5 edits under their own addresses, and Two with its own inputs.
//
// Derived before running: every entry lists K alone with J as observer, one observation and one
// receipt each, so 42 bodies, 42 occurrences and 42 authentications each linked once; every entry is
// complete with qualification 1, eight committing to typed empty sets (A's incoming negates at a, b
// and n, A's body of b and n, A's proof of n, and M's incoming negates at a and n). The second proof
// of Z adds one authentication at 41 that also supports member 44. Without proof 40, Z has no
// recorded proof and the entry fails, whatever lies beside the report.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { rootBindingBytes } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import { bodyAuthentication, listedBody, listedEntry, listedIssuer } from "../src/listed.ts";
import { response, INCOMING_T, POINTER_T, OBSERVATION, observation, wrap, author } from "./hand.ts";
import { bodyResp, proofResp } from "./policy-fixture.ts";
import { FIVE, handoffFile } from "./replay-fixture.ts";
import { arrayItems, questionParts, retain } from "./retain-fixture.ts";
import { ask, claimOf, itemsOf, type Claim } from "./question-fixture.ts";
import { entriesOf, labOf } from "./handoff-fixture.ts";
import {
  ar, bs, check, clean, EVALUATION_ITEMS, evaluationWith, FILE, FILE_POSITION, hex, holding, J, K, matchOf, member, oneRecipient, ORIGINAL_PROOFS,
  ORIGINAL_REQUESTS, P, pin, proofRef, Q4, sha, sized, trace, twoRecipient, TWO_CONTEXT, unhex, withAuthorities, WITHDRAW_PINS, Z, Z2,
  type EntryExpectation, type Holdings,
} from "./listed-fixture.ts";
import { hd, O1_PROOF as O1_PROOF_HEX } from "./hand.ts";

const LAB = labOf("withdraw");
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
/** The 21 q in evaluation order, from the evaluation's own request keys only through 4.18's description. */
const entriesFor = (qs: readonly string[]): EntryExpectation[] => qs.map((q) => {
  const ev = EVIDENCE.get(q)!;
  return {
    disposition: "complete", qualification: 1, digest: COMMITTED.get(q)!,
    issuers: [{ issuer: K, observer: J, observation: sha(ev.o), receipt: sha(ev.z) }],
  };
});
const ALL = new Map([...FILE, Z2].map((b) => [sha(b), b] as const));
/** The 21 q in 14 §2 table order by hand (component, index, key), as in ./question-requests.test.ts. */
const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const ORDERED_Q = (() => {
  const seen = new Map<string, { name: string; q: string }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q) });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key))).map((x) => x.q);
})();

describe("§16: does the receipt still have an author?", () => {
  test("the original: 21 commitments, eight to empty sets; the 84 position octets; the §11 columns", () => {
    const d = matchOf(ORIGINAL(), oneRecipient("01"));
    const c = check(d, stipulated(), holding(COVERAGE_ONLY));
    assert.ok(c.r.ok);
    const desc = c.r.description;
    const qs = ORDERED_Q;
    trace(desc, d, entriesFor(qs), ALL);
    assert.equal(qs.filter((q) => EMPTY.has(COMMITTED.get(q)!)).length, 8);
    assert.equal(qs[4], Q4);
    // By hand: file positions of the stipulated bodies and the proof positions by Ref in the evaluation.
    const proofAt = (ref: string) => ORIGINAL_PROOFS.findIndex((p) => proofRef(p) === ref);
    const hand = qs.flatMap((q) => {
      const e = EVIDENCE.get(q)!;
      return [FILE_POSITION.get(sha(e.o))!, proofAt(sha(e.o)), FILE_POSITION.get(sha(e.z))!, proofAt(sha(e.z))];
    });
    assert.deepEqual(hand.slice(16, 20), [21, 14, 44, 40]);
    assert.deepEqual(hand.slice(48, 52), [24, 13, 47, 22]);
    const witness = Array.from({ length: 21 }, (_, p) => {
      const x = listedIssuer(desc, p, 0);
      const o = listedBody(desc, x.observation);
      const r = listedBody(desc, x.receipt!);
      return [FILE_POSITION.get(hex(o.ref))!, bodyAuthentication(desc, x.observation, 0), FILE_POSITION.get(hex(r.ref))!, bodyAuthentication(desc, x.receipt!, 0)];
    }).flat();
    assert.deepEqual(witness, hand);
    assert.deepEqual(sized(hex(Uint8Array.from(hand))), [84, "76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83"]);
    const column = (role: "observation" | "receipt") => Array.from({ length: 21 }, (_, p) => {
      const x = listedIssuer(desc, p, 0);
      return hex(listedBody(desc, role === "observation" ? x.observation : x.receipt!).bytes);
    }).join("");
    assert.deepEqual(sized(column("observation")), [6072, "e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e"]);
    assert.deepEqual(sized(column("receipt")), [5253, "a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8"]);
    // 42 lookups, 84 candidates (42 bodies and 42 first proofs) and 20,442 comparison octets.
    assert.deepEqual([c.meter.lookups, c.meter.demands.candidates, c.meter.demands.octets, c.meter.additional], [42, 84, 20442, 0]);
    assert.equal(listedEntry(desc, 4).digest !== null && hex(listedEntry(desc, 4).digest!), COMMITTED.get(Q4));
  });

  test("withholding member 21 or member 44 fails", () => {
    const d = matchOf(ORIGINAL(), oneRecipient("01"));
    for (const k of [21, 44]) {
      const c = check(d, stipulated(), holding(COVERAGE_ONLY.filter((b) => sha(b) !== sha(FILE[k]!))));
      assert.deepEqual(c.r, { ok: false }, `member ${k}`);
    }
  });

  test("the second proof of the archive receipt: Add passes with 40 and 41 at member 44; Remove fails, with Z2 only beside the report", () => {
    const withProofs = (ps: readonly string[]) => ar(...EVALUATION_ITEMS.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const add = withProofs([...ORIGINAL_PROOFS, hex(Z2)].sort((a, b) => Buffer.compare(unhex(a), unhex(b))));
    const remove = withProofs(ORIGINAL_PROOFS.filter((_, i) => i !== 40));
    assert.deepEqual(sized(add), [12025, "09be12963f52707a960947d7828d2cdb286a3ad022d6905c01876ef246d547d3"]);
    assert.deepEqual(sized(remove), [11687, "723dd7175632a4f8a636a6a6d309ebd58c7d519bdf6eb20f869a5b3dc9bd9f2c"]);
    const addClaim = claimOf(add, member("basis"), member("invocation"));
    const removeClaim = claimOf(remove, member("basis"), member("invocation"));
    assert.equal(sha(addClaim.replay), "d1db679e9b6ded5bdc9cc4299948225d5220fc048f08be6fe2d8c43b7c9f5eb2");
    assert.equal(sha(removeClaim.replay), "8ac095f04664060fa9dc44eb72915d18f6529dd315a21c01e91087e9e286e7e3");
    const d = matchOf(addClaim, oneRecipient("01"));
    const c = check(d, stipulated(), holding(COVERAGE_ONLY));
    assert.ok(c.r.ok);
    const byRef = trace(c.r.description, d, entriesFor(ORDERED_Q), ALL);
    assert.deepEqual(byRef.get(sha(Z)), [40, 41]);
    assert.deepEqual([c.meter.additional, c.meter.supported], [1, 1]);
    // Withholding member 44 defeats the addition too.
    assert.deepEqual(check(d, stipulated(), holding(COVERAGE_ONLY.filter((b) => sha(b) !== sha(Z)))).r, { ok: false });
    // Remove: Z2 and the removed proof 40 itself, offered as body candidates beside the report (an
    // unrelated role), repair nothing.
    const r = matchOf(removeClaim, oneRecipient("01"));
    const proof40 = unhex(ORIGINAL_PROOFS[40]!);
    assert.equal(proofRef(ORIGINAL_PROOFS[40]!), sha(Z));
    const held: Holdings = { get: (ref) => (ref === sha(Z) ? [Z, Z2, proof40] : holding(COVERAGE_ONLY).get(ref)) };
    const removed = check(r, stipulated(), held);
    assert.deepEqual(removed.r, { ok: false });
    assert.equal(removed.meter.indexed, 41);
  });

  test("the §5 edits under their own addresses: three fail, the Basis-only edit passes", () => {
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
      const d = matchOf(claim, oneRecipient("01"));
      const c = check(d, stipulated(), holding(COVERAGE_ONLY));
      assert.deepEqual(c.r, { ok: false }, k);
      // The pin edit stops at entry 4's roster; the others reach the comparison.
      assert.deepEqual([c.meter.rosterCalls, c.meter.indexed > 0], k === "pin12" ? [5, false] : [21, true], k);
    }
    // The changed publication premise already lost the 4.18 match.
    const ff = original.replace(bs(publicationProof), bs("ff"));
    assert.equal(sha(ff), FIVE.edits.ff.evaluation);
    assert.equal(ask(itemsOf(claimOf(ff, member("basis"), member("invocation"))), oneRecipient("01")).r.ok, false);
    // The edit confined to the Basis still passes coverage.
    const basis = unhex(member("basis"));
    const offset = member("basis").indexOf(O1_PROOF_HEX) / 2 + O1_PROOF_HEX.length / 2 - 1;
    basis[offset] = basis[offset]! ^ 1;
    const flipped = claimOf(original, hex(basis), member("invocation"));
    assert.equal(sha(flipped.replay), FIVE.flip.replay);
    assert.ok(check(matchOf(flipped, oneRecipient("01")), stipulated(), holding(COVERAGE_ONLY)).r.ok);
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
      const d = matchOf(claim, oneRecipient("01"));
      const altered = check(d, stipulated(new Map([[Q4, sha(obs)]])), holding([...COVERAGE_ONLY, P_M]));
      assert.deepEqual(altered.r, { ok: false });
      // Entry 4 reaches the substituted observation, and P′ its member, M's receipt.
      const asked = altered.log.filter((x) => x[0] === "resolve").map((x) => x[1]);
      assert.ok(asked.includes(sha(obs)));
      if (obs === P_M) assert.ok(asked.includes(sha(M_RECEIPT)));
      const original = check(d, stipulated(), holding(COVERAGE_ONLY));
      assert.deepEqual([original.r.ok, original.meter.rosterCalls, original.meter.lookups], [false, 5, 0]);
    }
  });

  test("Two with its own inputs: the same coverage suffices", () => {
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
    const d = matchOf(claim, twoRecipient());
    const c = check(d, stipulated(), holding(COVERAGE_ONLY));
    assert.ok(c.r.ok);
    trace(c.r.description, d, entriesFor(ORDERED_Q), ALL);
  });
});

const hexOfFile = (name: string) => hex(handoffFile(name));
