// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 3: vectors/alg2/replay.md §19 with the
// premises of handoff §1, and §§5, 14 and 16 with the full tables. One at Withdraw comes from the
// committed file; the recipient's choices, rosters and holdings from the handoff fixture's stores
// (each question's committed response and the bodies behind its rows), never from the claimed items.
// Every edit is made here by hand and accepted only at its published length and digest. Every
// original route is armed to throw.
//
// Why check support when the original request asked only for Answer? A pass confirms every byte of
// the Basis, its designated candidates included, even at Answer: the requested level controls
// disclosure, not the bytes a holder needs to reproduce. Emptying the support Set breaks all four.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { O1_PROOF, tx } from "./hand.ts";
import { FIVE, handoffFile } from "./replay-fixture.ts";
import { arrayItems, questionParts, retain } from "./retain-fixture.ts";
import { claimOf, type Claim, type Recipient } from "./question-fixture.ts";
import { entriesOf, labOf, tableOf, usesOf, type Lab } from "./handoff-fixture.ts";
import {
  ar, BODIES, bs, CHANGED_ROOT, clean, EVALUATION_ITEMS, evaluationWith, FILE, hex, J, J_CHOICES, K, K_CHOICES, member, oneRecipient, ORIGINAL_PROOFS,
  ORIGINAL_REQUESTS, P, pin, proofRef, proofsOf, Q4, S2, sha, sized, triplesOf, twoRecipient, unhex, withAuthorities, WITHDRAW_PINS, Z, Z2, claimWith,
} from "./listed-fixture.ts";
import { hd } from "./hand.ts";
import { answersOf, collection, heldOf, nothing, verifyClaim, type Held, type Verified } from "./reproduce-fixture.ts";

const LAB = labOf("withdraw");
const COMPONENT = new Map([...LAB.questions.values()].map((x) => [clean(x.q), x.component] as const));
const COLUMN: Record<string, number> = { R: 0, E: 1, M: 2, A: 3 };
/** The recipient's own rosters: K observed by J at the stipulated observation of each q, under its own column. */
const stipulated = (column: number, q: string) => {
  assert.equal(column, COLUMN[COMPONENT.get(q)!], "each q under its own column");
  return [pin(K, J, WITHDRAW_PINS.get(q)!)];
};
const EVIDENCE = [...LAB.evidence.values()];
const COVERAGE_ONLY = collection(EVIDENCE.flatMap((e) => [e.o, e.z]), (b) => sha(hex(b)));
/** The 21 q in 14 §2 table order by hand (component, index, key): the evaluation's positions. */
const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const ORDERED = (() => {
  const seen = new Map<string, { name: string; q: string; number: number }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q), number: k });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key)));
})();
const POSITION_OF = new Map(ORDERED.map((x, p) => [x.number, p] as const));
/** What the caller holds at position p: the store's committed response and the bodies behind its rows. */
const original = (lab: Lab = LAB) => (p: number): Held => {
  const x = lab.questions.get(ORDERED[p]!.number)!;
  return heldOf(clean(x.resp), x.candidates);
};
const ORIGINAL = (): Claim => ({ replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") });
type Level = "answer" | "candidates" | "basis" | "replay";
const LEVELS: readonly Level[] = ["answer", "candidates", "basis", "replay"];
const at = (level: Level): Recipient => ({ ...oneRecipient("01"), level });
const run = (claim: Claim, recipient: Recipient = at("replay"), held: (p: number) => Held = original()): Verified =>
  verifyClaim(claim, recipient, { rosters: stipulated, bodies: COVERAGE_ONLY, held });

/** The invocation at another requested level: only the level Text changes. */
const invocationAt = (level: Level) => {
  const items = arrayItems(member("invocation"));
  assert.equal(items[8], tx("replay"));
  items[8] = tx(level);
  return ar(...items);
};
/** The original evaluation with another invocation address. */
const evaluationFor = (invocation: string) => ar(...EVALUATION_ITEMS.slice(0, 3), bs(sha(invocation)), ...EVALUATION_ITEMS.slice(4));
/** The original Basis with just the support Set emptied in the candidate pair; its type and the answer pair kept. */
const EMPTY_SUPPORT = (() => {
  const items = arrayItems(member("basis"));
  const [type, payload] = arrayItems(items[11]!);
  const fields = arrayItems(payload!);
  assert.equal(fields.length, 1, "support is the one designated field");
  items[11] = ar(type!, ar("80"));
  return ar(...items);
})();

describe("§19: what survives a change in disclosure?", () => {
  const PUBLISHED: Record<Level, readonly [number, string, number, string, string, string]> = {
    answer: [461, "737d8a9b2124cc5e26d67fe43c03dd44cdf6c262560aade6d847387f2cbac3ec", 11856, "d4c80e29f3ac897eb18fd84d8550184c45eda3eeb93acdb3a014601fc600eb9b",
      "991da519bb5d76af5c09b8dba4bf00da019aaa5b4b00bc42cbc2b9a8c2946949", "f7d4e70db5edff3367691cd110dc63b7ea76c954359a904514a0d9c43e21d03f"],
    candidates: [465, "80adfc6a9be641b1ee23a3f1208f110925e7a88e9632809524b0064dd98ff2c9", 11856, "ef05040ac9a27b4c1b40a94eff4dd20580d74e0f3855bb123d6f3c050530a2d1",
      "9815eb64e66e19b1c26b7602abdca217f765d7cf7ec6215a338a197cda57b9d3", "3c5147f5725724459c1e494c29cfa51443e7139d9d25a65ee92ff8ef62ea66c7"],
    basis: [460, "ba51cd22b55760238252a343d4afc448358d917af59caa34186b66c87a64dcad", 11856, "aba35241ed15e782671931262149dabd5b6abfca8863432d59cd2fd76836c157",
      "217281b611f89224bbabeb08a4816b7101968e86e6dd38648fb3326bcc38ba15", "348e634cdd1a8ce6837a7f46b2e97c2c941fca46bcf53af310b96ee31e604780"],
    replay: [461, "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c", 11856, "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492",
      "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126", "e49a63f0be679350fe3aa60c7414f700e59302946b965cac58cedc44835dceb6"],
  };
  const claimAt = (level: Level, basis = member("basis")) => {
    const invocation = invocationAt(level);
    return claimOf(evaluationFor(invocation), basis, invocation);
  };

  test("all four levels verify on the original Basis; any other recipient level fails; the empty support Set fails at every level", () => {
    assert.deepEqual(sized(EMPTY_SUPPORT), [7339, "d8fd168bf3dfeec97cefa085d4451e33037a885190a19e125aa36221c138ca86"]);
    for (const level of LEVELS) {
      const [io, id, eo, ed, rd, re] = PUBLISHED[level];
      const claim = claimAt(level);
      assert.deepEqual(sized(claim.invocation), [io, id], level);
      assert.deepEqual(sized(claim.evaluation), [eo, ed], level);
      assert.equal(sha(claim.replay), rd, level);
      const empty = claimAt(level, EMPTY_SUPPORT);
      assert.equal(sha(empty.replay), re, level);
      for (const chosen of LEVELS) {
        const v = run(claim, at(chosen));
        assert.equal(v.r.ok, chosen === level, `${level} under ${chosen}`);
        // Another level loses the root comparison: no listing, no execution.
        if (chosen !== level) assert.deepEqual([v.meter.listings, v.meter.executions], [0, 0]);
      }
      const ve = run(empty, at(level));
      assert.equal(ve.r.ok, false, `empty support at ${level}`);
      // The evaluation agrees; the Basis comparison fails, even at Answer.
      assert.deepEqual([ve.meter.comparisons, ve.meter.verified], [2, 0], level);
    }
  });

  test("the run at Withdraw: 22 uses to 21 positions; entry 7 serves uses 6 and 16; entry 4 is answered last", () => {
    const uses = usesOf("withdraw").map((k) => POSITION_OF.get(k)!);
    assert.equal(uses.length, 22);
    assert.equal(new Set(uses).size, 21);
    assert.deepEqual([uses[6], uses[16]], [7, 7]);
    const firstUse = [...new Set(uses)];
    assert.equal(firstUse.at(-1), 4);
    const v = run(ORIGINAL());
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), firstUse, "one answer per position, in execution order");
    // 42 coverage bodies, each d = 1 and k = 1: one delivery and one proof each. 21 matched positions.
    assert.deepEqual([v.meter.matched, v.meter.answers, v.meter.bodyDeliveries, v.meter.proofDeliveries, v.meter.absent], [21, 21, 42, 42, 0]);
  });

  test("entries 4 and 12: omitted with their two proofs, or strict false; each fails", () => {
    const rows = [
      [4, [14, 40], 11336, "d9aac618501c3ce00cc03ff31879fb9337609607329e40d93e2a4042afab1cfc", "8019b63dfa42e7fa57c65658ffaf96c4b4b4e710e19633fd2b93141582a3c81d",
        "fc8aee5d754686d9f257b8299f8d9124a1065de615fa8474cc5e17e5689bbac9", "61914079a3fdaa97c91dfcb8c3cc54bf77142a418938bf405665e80910c70893"],
      [12, [13, 22], 11336, "65996b7ea78b7e3bec3728f30404c282f0f56ae158bdd7693d9b7c8662904526", "1e47c4b102fd74ffa986b31bb57d717a5aa001677ae0e95b34b36ae888b847b4",
        "829858264230a8d6d2e995abcf34e09108dd6304e5c865d9e9803b3465d72bbd", "c3f6e18e66bb10c6850b28d9a92466ad38dc130b414173a856605e9def46bbbe"],
    ] as const;
    const withAuth = (requests: readonly string[], proofs: readonly string[]) =>
      ar(...EVALUATION_ITEMS.slice(0, 6), hd(4, requests.length) + requests.join(""), hd(4, proofs.length) + proofs.map(bs).join(""));
    for (const [e, ps, octets, omitEv, omitR, falseEv, falseR] of rows) {
      const omit = withAuth(ORIGINAL_REQUESTS.filter((_, i) => i !== e), ORIGINAL_PROOFS.filter((_, i) => !(ps as readonly number[]).includes(i)));
      assert.deepEqual(sized(omit), [octets, omitEv]);
      const off = withAuth(ORIGINAL_REQUESTS.map((r, i) => (i === e ? withAuthorities(r, [[K, J, WITHDRAW_PINS.get(ORDERED[e]!.q)!]], false) : r)), ORIGINAL_PROOFS);
      assert.equal(sha(off), falseEv);
      for (const [ev, replay, label] of [[omit, omitR, "omit"], [off, falseR, "false"]] as const) {
        const claim = claimOf(ev, member("basis"), member("invocation"));
        assert.equal(sha(claim.replay), replay);
        // The omitted entry's held answers shift: the caller holds by its own table, so recompute positions.
        const held = label === "omit" ? (p: number) => original()(p >= e ? p + 1 : p) : original();
        const v = run(claim, at("replay"), held);
        assert.equal(v.r.ok, false, `${e} ${label}`);
        // Every listed statement authenticates; the run stops at the pins of that entry's q.
        assert.deepEqual([v.meter.listed.passes, v.meter.misses], [1, 1], `${e} ${label}`);
      }
    }
  });

  test("36 missing deliveries fail: each of the 21 responses, then each of the 15 (request, body) pairs", () => {
    let failures = 0;
    for (let p = 0; p < 21; p += 1) {
      const v = run(ORIGINAL(), at("replay"), (x) => (x === p ? nothing : original()(x)));
      assert.equal(v.r.ok, false, `response ${p}`);
      failures += 1;
    }
    let pairs = 0;
    for (let p = 0; p < 21; p += 1) {
      const bodies = original()(p).candidates;
      for (const body of new Set(bodies)) {
        pairs += 1;
        const v = run(ORIGINAL(), at("replay"), (x) => {
          const h = original()(x);
          return x === p ? { response: h.response, candidates: h.candidates.filter((b) => b !== body) } : h;
        });
        assert.equal(v.r.ok, false, `body at ${p}`);
        failures += 1;
      }
    }
    assert.deepEqual([pairs, failures], [15, 36]);
  });

  test("position 19: member 50 twice or once verifies identically; withheld at 19 alone it fails though 18 and 20 hold it", () => {
    const at19 = original()(19);
    assert.equal(at19.candidates.length, 1);
    assert.deepEqual(sized(hex(at19.candidates[0]!)), [218, sha(FILE[50]!)]);
    for (const n of [18, 20]) assert.ok(original()(n).candidates.some((b) => hex(b) === hex(FILE[50]!)), `member 50 at ${n}`);
    for (const copies of [2, 1]) {
      const v = run(ORIGINAL(), at("replay"), (x) => (x === 19 ? heldOf(hex(at19.response!), Array(copies).fill(FILE[50]!)) : original()(x)));
      assert.equal(v.r.ok, true, `${copies} copies`);
    }
    const v = run(ORIGINAL(), at("replay"), (x) => (x === 19 ? heldOf(hex(at19.response!)) : original()(x)));
    assert.equal(v.r.ok, false);
  });
});

describe("§§5, 14 and 16 under repetition", () => {
  test("§5's edits each fail; the changed indexed proof fails both ways of supplying it", () => {
    const evaluation0 = member("evaluation");
    const withAuth = (ps: readonly string[]) => ar(...EVALUATION_ITEMS.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const remove14 = withAuth(ORIGINAL_PROOFS.filter((_, i) => i !== 14));
    const pin12 = ar(...EVALUATION_ITEMS.slice(0, 6), hd(4, 21) + ORIGINAL_REQUESTS.map((r, i) =>
      (i === 4 ? withAuthorities(r, [[K, J, FIVE.pins[1].observation]]) : r)).join(""), EVALUATION_ITEMS[7]!);
    const publicationProof = hex(handoffFile("publication-proof.cbor"));
    const pos = ORIGINAL_PROOFS.findIndex((p) => Buffer.compare(unhex(publicationProof), unhex(p)) < 0);
    const publication = withAuth([...ORIGINAL_PROOFS.slice(0, pos), publicationProof, ...ORIGINAL_PROOFS.slice(pos)]);
    const ff = evaluation0.replace(bs(publicationProof), bs("ff"));
    for (const [k, ev] of [["remove14", remove14], ["pin12", pin12], ["publication", publication], ["ff", ff]] as const) {
      assert.deepEqual(sized(ev), [FIVE.edits[k].octets, FIVE.edits[k].evaluation], k);
      assert.equal(run(claimOf(ev, member("basis"), member("invocation"))).r.ok, false, k);
    }
    // The indexed proof of R at entry 20 flipped in the Basis only.
    const basis = unhex(member("basis"));
    const offset = member("basis").indexOf(O1_PROOF) / 2 + O1_PROOF.length / 2 - 1;
    basis[offset] = basis[offset]! ^ 1;
    const flipped = claimOf(evaluation0, hex(basis), member("invocation"));
    assert.equal(sha(flipped.replay), FIVE.flip.replay);
    // Supplying the original committed rows reconstructs a different Basis.
    const rows = run(flipped);
    assert.equal(rows.r.ok, false);
    assert.deepEqual([rows.meter.comparisons, rows.meter.assemblies], [2, 3]);
    // Supplying the altered proof row instead breaks the commitment: the repetition refuses.
    const altered = (p: number): Held => {
      const h = original()(p);
      const resp = hex(h.response!);
      if (!resp.includes(O1_PROOF)) return h;
      const b = unhex(resp);
      const o = resp.indexOf(O1_PROOF) / 2 + O1_PROOF.length / 2 - 1;
      b[o] = b[o]! ^ 1;
      return { response: b, candidates: h.candidates };
    };
    const row = run(flipped, at("replay"), altered);
    assert.equal(row.r.ok, false);
    assert.deepEqual([row.meter.assemblies, row.meter.comparisons], [0, 0]);
  });

  test("§14's restored 21-entry rows: S2,UJ fails coverage; S2,VJ and T,TJ pass coverage and fail repetition", () => {
    const rows = [
      [K_CHOICES[2], J_CHOICES[3], true, "45bee5bbc4d93d1d5c8cd3c1fd5eb8b2054e5b4df16960700d9607c3adc63bb2", false],
      [K_CHOICES[2], J_CHOICES[4], true, "de6ce0eda862a2295807d7d95acb81ecf9ea138667c7268cce88a8795fa156f3", true],
      [K_CHOICES[1], J_CHOICES[2], false, "b4c938741ded8a5b50682f520811fb925425cd11b7f9c4f94b72c71adbe0f8b6", true],
    ] as const;
    const all = collection([...FILE, ...Object.values(BODIES)], (b) => sha(hex(b)));
    for (const [k, j, strict, digest, coverage] of rows) {
      const requests = ORIGINAL_REQUESTS.map((r, i) => (i === 4 ? withAuthorities(r, triplesOf(k, j), strict) : r));
      const dropped = new Set([sha(P), sha(Z)]);
      const proofs = [...ORIGINAL_PROOFS.filter((p) => !dropped.has(proofRef(p))), ...proofsOf(k, j)];
      const claim = claimWith(evaluationWith(sha(CHANGED_ROOT), requests, proofs));
      assert.equal(sha(claim.evaluation), digest);
      const rosters = (column: number, q: string) =>
        (q === Q4 ? [pin(J, K, sha(j[1])), pin(K, (k[0] as string) === "Self" ? K : J, sha(k[1]))] : stipulated(column, q));
      const v = verifyClaim(claim, oneRecipient("02"), { rosters, bodies: all, held: original() });
      assert.equal(v.r.ok, false, `${k[0]} ${j[0]}`);
      assert.equal(v.meter.listed.passes, coverage ? 1 : 0, `${k[0]} ${j[0]}`);
      // S2,VJ commits to 32 zero octets: entry 4 is matched and answered, and its response fails the commitment.
      // T,TJ lists entry 4 as a probe: the run stops at its pins.
      if (coverage) assert.deepEqual([v.meter.assemblies, v.meter.misses], strict ? [0, 0] : [0, 1], `${k[0]} ${j[0]}`);
    }
    assert.ok(S2);
  });

  test("§16: the second archive proof verifies with both proofs on member 44's sole lookup; the removal fails", () => {
    const withProofs = (ps: readonly string[]) => ar(...EVALUATION_ITEMS.slice(0, 7), hd(4, ps.length) + ps.map(bs).join(""));
    const add = withProofs([...ORIGINAL_PROOFS, hex(Z2)].sort((a, b) => Buffer.compare(unhex(a), unhex(b))));
    const remove = withProofs(ORIGINAL_PROOFS.filter((_, i) => i !== 40));
    assert.deepEqual(sized(add), [12025, "09be12963f52707a960947d7828d2cdb286a3ad022d6905c01876ef246d547d3"]);
    assert.deepEqual(sized(remove), [11687, "723dd7175632a4f8a636a6a6d309ebd58c7d519bdf6eb20f869a5b3dc9bd9f2c"]);
    const va = run(claimOf(add, member("basis"), member("invocation")));
    assert.equal(va.r.ok, true);
    // 42 body deliveries; member 44 has d = 1 and k = 2, so 43 proofs.
    assert.deepEqual([va.meter.bodyDeliveries, va.meter.proofDeliveries], [42, 43]);
    assert.equal(run(claimOf(remove, member("basis"), member("invocation"))).r.ok, false);
    // Withholding member 44 itself defeats both.
    const without44 = collection(EVIDENCE.flatMap((e) => [e.o, e.z]).filter((b) => sha(hex(b)) !== sha(FILE[44]!)), (b) => sha(hex(b)));
    for (const ev of [member("evaluation"), add]) {
      assert.equal(verifyClaim(claimOf(ev, member("basis"), member("invocation")), at("replay"), { rosters: stipulated, bodies: without44, held: original() }).r.ok, false);
    }
  });

  test("withhold member 21: the report is unverifiable, while a fresh read refuses incomplete at instructions[24]", () => {
    assert.equal(sha(FILE[21]!), FIVE.pins[0].observation);
    const without21 = collection(EVIDENCE.flatMap((e) => [e.o, e.z]).filter((b) => sha(hex(b)) !== sha(FILE[21]!)), (b) => sha(hex(b)));
    const v = verifyClaim(ORIGINAL(), at("replay"), { rosters: stipulated, bodies: without21, held: original() });
    assert.deepEqual(v.r, { ok: false });
    assert.deepEqual([v.meter.listed.negatives, v.meter.executions, v.meter.answers], [1, 0, 0]);
    // The fresh read without that observation: A's store pins it but cannot deliver it.
    const lab = labOf("withdraw");
    lab.A.held.set(sha(FILE[21]!), () => null);
    const base = oneRecipient("01");
    const fresh = retain({
      ...base, table: (log: unknown[]) => tableOf(lab, log as never).map((c, i) => (i === 3 ? { ...c, trust: { authority: unhex("54"), choice: unhex("01") } } : c)),
    } as never);
    assert.equal(fresh.r.outcome.ok, false);
    assert.deepEqual(fresh.r.outcome.ok ? null : [fresh.r.outcome.reason, fresh.r.outcome.site], ["incomplete", [["instructions", 24]]]);
  });

  test("Two verifies under its own inputs; One's inputs do not match Two's report", () => {
    const p = retain(twoRecipient() as never);
    assert.ok(p.r.record !== null);
    const rec = p.r.record!;
    const claim: Claim = {
      replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
      basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
    };
    assert.deepEqual(sized(claim.evaluation), [11634, "f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23"]);
    assert.equal(sha(claim.replay), "90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d");
    assert.deepEqual(sized(claim.basis), [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"]);
    // Two's own evaluation keeps One's requests exactly: the same positions and holdings.
    assert.equal(arrayItems(claim.evaluation)[6], EVALUATION_ITEMS[6]);
    const v = verifyClaim(claim, twoRecipient(), { rosters: stipulated, bodies: COVERAGE_ONLY, held: original() });
    assert.equal(v.r.ok, true);
    assert.equal(verifyClaim(claim, oneRecipient("01"), { rosters: stipulated, bodies: COVERAGE_ONLY, held: original() }).r.ok, false);
    assert.equal(verifyClaim(ORIGINAL(), twoRecipient(), { rosters: stipulated, bodies: COVERAGE_ONLY, held: original() }).r.ok, false);
  });
});

