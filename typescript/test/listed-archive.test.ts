// Slice 4.19 (docs/alg2/4-19-replay-coverage.md), evidence 1: vectors/alg2/replay.md §14, receipts
// §§5–6 and the restored 21-entry cases. Every body, proof, evaluation and Replay comes from the hand
// fixtures of ./listed-fixture.ts and is checked against the published Refs, lengths and digests
// before any witness check; the rosters are the recipient's own choices, never read from a claim.
//
// Opening questions, answered from the text before running anything.
// - Why does S2 with UJ pass for one question and fail when the other archive questions return?
//   Alone, J's receipt QJ (qualification 2, unknown) is the only statement, K is established silent by
//   S2, so the one entry is complete with qualification 2. Restored, the other five archive entries
//   (A at revision 01, boundary 01, generation 2, profile preview.1) establish qualification 1 for that
//   same inventory; 04 §4 requires one qualification per inventory, so the comparison fails.
// - How can a receipt with a digest of 32 zero octets pass this check? Coverage only establishes what
//   the authenticated issuers said: both speakers' receipts must agree, and DJ alone (K silent under
//   S2) agrees with itself. Nothing here compares the committed digest with an actual response; rows
//   wait for repetition, which would find that the zero digest does not commit to the empty set.
// - Which proof supports just one entry after z changes its trust choice? See ./listed-copies.test.ts:
//   proof 1, K's author proof Z of the observation of J's silence, which only aa still requires.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { listedEntry, isListedCoverage } from "../src/listed.ts";
import {
  BODIES, BOTH, check, claimWith, CHANGED_ROOT, cosign, D, DJ, evaluationWith, FILE, hex, holding, J, J_CHOICES, K, K_CHOICES, matchOf,
  ORIGINAL_PROOFS, ORIGINAL_REQUESTS, P, pin, proofRef, proofsOf, PUBLISHED_REFS, Q4, QJ, S2, SELF, sha, sized, SJ, trace, triplesOf,
  W, WITHDRAW_PINS, withAuthorities, WJ, Z, Z2, ZERO32, ZJ, type EntryExpectation, type Holdings, type Triple,
} from "./listed-fixture.ts";
import { author, OBSERVATION, observation, wrap } from "./hand.ts";
import type { RosterEntry } from "../src/coverage.ts";

// ---------------------------------------------------------------------------------------------
// §14 by hand

type KC = (typeof K_CHOICES)[number];
type JC = (typeof J_CHOICES)[number];
const PAIRS = K_CHOICES.flatMap((k) => J_CHOICES.map((j) => [k, j] as const));
/**
 * The table of §14 derived from 06 §4 and 04 §4. C: both strict choices pass; U: only false (an
 * unavailable decision cannot back a strict entry). Both lists two contradictory receipts of K;
 * S2 with SJ leaves no speaker; any two speakers must agree on disposition, qualification and digest.
 */
const TABLE: Record<string, Record<string, "C" | "U" | "-">> = {
  P: { SJ: "C", PJ: "C", TJ: "-", UJ: "-", VJ: "-" },
  T: { SJ: "U", PJ: "-", TJ: "U", UJ: "-", VJ: "-" },
  S2: { SJ: "-", PJ: "C", TJ: "U", UJ: "C", VJ: "C" },
  Both: { SJ: "-", PJ: "-", TJ: "-", UJ: "-", VJ: "-" },
  Self: { SJ: "C", PJ: "C", TJ: "-", UJ: "-", VJ: "-" },
};
const passes = (k: KC, j: JC, strict: boolean) => {
  const cell = TABLE[k[0]]![j[0]]!;
  return cell === "C" || (cell === "U" && !strict);
};
/** The hand expectation of a passing single-entry claim: J then K, each with its receipt or silence. */
function expectation(k: KC, j: JC): EntryExpectation {
  const receiptOf = (listed: readonly Uint8Array[]) => (listed.length === 0 ? null : sha(listed[0]!));
  const all = [...k[2], ...j[2]];
  const r = all[0]!;
  // Each receipt body: inner [q, qualification, answer] after the Bytes pointer.
  const qual = r === QJ ? 2 : 1;
  const answer = r === W || r === WJ ? null : r === DJ ? ZERO32 : D;
  return {
    disposition: answer === null ? "unavailable" : "complete", qualification: qual, digest: answer,
    issuers: [
      { issuer: J, observer: K, observation: sha(j[1]), receipt: receiptOf(j[2]) },
      { issuer: K, observer: k[0] === "Self" ? K : J, observation: sha(k[1]), receipt: receiptOf(k[2]) },
    ],
  };
}
const ALL_BODIES = new Map(Object.values(BODIES).map((b) => [sha(b), b] as const));
const claimOf14 = (k: KC, j: JC, strict: boolean) => {
  const request = withAuthorities(ORIGINAL_REQUESTS[4]!, triplesOf(k, j), strict);
  return claimWith(evaluationWith(sha(CHANGED_ROOT), [request], proofsOf(k, j)));
};
/** The recipient's roster for one choice; A's column is table position 3. Optionally K listed first. */
const rosterFor = (k: KC, j: JC, kFirst = false) => (column: number, q: string): RosterEntry[] => {
  assert.deepEqual([column, q], [3, Q4], "only A's question at n is asked, under A's column");
  const xs = [pin(J, K, sha(j[1])), pin(K, k[0] === "Self" ? K : J, sha(k[1]))];
  return kFirst ? xs.reverse() : xs;
};

describe("§14: who vouched for the archive answer?", () => {
  test("by hand: the bodies of receipts §§5–6, the changed invocation and the 25 cells", () => {
    for (const [name, ref] of Object.entries(PUBLISHED_REFS)) assert.equal(sha(BODIES[name]!), ref, name);
    assert.deepEqual(sized(CHANGED_ROOT), [461, "02f69d02f146f4c7e721ae0f3a17edf62863cefb159b2a83bfbeeb8c0b96a18d"]);
    // P and Z are the file's members 21 and 44.
    assert.deepEqual([hex(FILE[21]!), hex(FILE[44]!)], [hex(P), hex(Z)]);
    const cells = PAIRS.map(([k, j]) => TABLE[k[0]]![j[0]]!);
    assert.deepEqual([cells.filter((c) => c === "C").length, cells.filter((c) => c === "U").length], [7, 3]);
  });

  test("the 50 claims × 25 recipient choices: 1,200 differ in the pins, 17 pass, every concatenation", () => {
    const evaluations: string[] = [];
    const replays: string[] = [];
    const passingE: string[] = [];
    const passingR: string[] = [];
    const decisions: string[] = [];
    let proofs = 0;
    let pinMismatches = 0;
    let lacking = 0;
    let rowsNeeded = 0;
    for (const [k, j] of PAIRS) {
      for (const strict of [false, true]) {
        const claim = claimOf14(k, j, strict);
        evaluations.push(claim.evaluation);
        replays.push(claim.replay);
        const d = matchOf(claim);
        let any = false;
        for (const [kr, jr] of PAIRS) {
          const c = check(d, rosterFor(kr, jr), holding([...ALL_BODIES.values()]));
          const matching = kr === k && jr === j;
          const want = matching && passes(k, j, strict);
          assert.equal(c.r.ok, want, `${k[0]} ${j[0]} ${strict} under ${kr[0]} ${jr[0]}`);
          decisions.push(c.r.ok ? "01" : "00");
          if (!matching) {
            pinMismatches++;
            // A pin mismatch stops at the roster: one call, no index, no lookup.
            assert.deepEqual([c.meter.rosterCalls, c.meter.indexed, c.meter.lookups], [1, 0, 0]);
            continue;
          }
          const cell = TABLE[k[0]]![j[0]]!;
          if (cell === "-") lacking++;
          else if (cell === "U" && strict) rowsNeeded++;
          if (!c.r.ok) continue;
          any = true;
          trace(c.r.description, d, [expectation(k, j)], ALL_BODIES);
          assert.equal(c.meter.additional, 0, "one proof per body");
        }
        if (any) {
          passingE.push(claim.evaluation);
          passingR.push(claim.replay);
          proofs += proofsOf(k, j).length;
        }
      }
    }
    assert.deepEqual([pinMismatches, lacking, rowsNeeded, decisions.filter((x) => x === "01").length], [1200, 30, 3, 17]);
    assert.equal(proofs, 56);
    assert.deepEqual(sized(evaluations.join("")), [106610, "7e4e00ead23ea11b55d0ca96024ed720a590c90df884a0662e5a76614ef910d4"]);
    assert.deepEqual(sized(replays.join("")), [4900, "53e0e991013b2f0f591aa6b609c21432d3e4d992fe65a8294211595bf95ba360"]);
    assert.deepEqual(sized(passingE.join("")), [34794, "44a5fd4eafb69c0be23b7e0510cb888fc331465ae7579a13816c01b44395779b"]);
    assert.deepEqual(sized(passingR.join("")), [1666, "9fc8db85c046cc3654d91bc860aaf4c47efcec73dd968dd597565c7b19ec8bec"]);
    assert.deepEqual(sized(decisions.join("")), [1250, "74df8e29cbd4932e66800f34398b363322e4fd57883268d8c234d0c19a64366a"]);
  });

  test("both roster orders give the same decision; the three named cells in detail", () => {
    for (const [k, j] of PAIRS) {
      const claim = claimOf14(k, j, true);
      const d = matchOf(claim);
      const a = check(d, rosterFor(k, j, false), holding([...ALL_BODIES.values()]));
      const b = check(d, rosterFor(k, j, true), holding([...ALL_BODIES.values()]));
      assert.equal(a.r.ok, b.r.ok);
      assert.deepEqual(a.log, b.log, "the rosters are sorted by issuer Key before use");
    }
    const at = (k: KC, j: JC) => {
      const d = matchOf(claimOf14(k, j, true));
      const c = check(d, rosterFor(k, j), holding([...ALL_BODIES.values()]));
      assert.ok(c.r.ok);
      return listedEntry(c.r.description, 0);
    };
    const [s2uj, s2vj] = [at(K_CHOICES[2], J_CHOICES[3]), at(K_CHOICES[2], J_CHOICES[4])];
    assert.deepEqual([s2uj.qualification, hex(s2uj.digest!)], [2, D]);
    assert.deepEqual([s2vj.qualification, hex(s2vj.digest!)], [1, ZERO32], "a sole all-zero digest is accepted as a claim");
  });

  test("the traversal at Both: W missing still asks for Z; Both's proof missing asks for neither", () => {
    const [k, j] = [K_CHOICES[3], J_CHOICES[0]];
    const d = matchOf(claimOf14(k, j, false));
    const noW = check(d, rosterFor(k, j), holding([BOTH, Z, SJ]));
    assert.deepEqual(noW.r, { ok: false });
    // Issuers by Key: J (SJ), then K (Both, then its members in Ref order W, Z).
    assert.deepEqual(noW.log.filter((x) => x[0] === "resolve").map((x) => x[1]), [sha(SJ), sha(BOTH), sha(W), sha(Z)]);
    // Both's proof removed from the claim: Both fails authentication, so neither member is reached.
    const proofs = proofsOf(k, j).filter((p) => proofRef(p) !== sha(BOTH));
    const claim = claimWith(evaluationWith(sha(CHANGED_ROOT), [withAuthorities(ORIGINAL_REQUESTS[4]!, triplesOf(k, j), false)], proofs));
    const e = check(matchOf(claim), rosterFor(k, j), holding([...ALL_BODIES.values()]));
    assert.deepEqual(e.r, { ok: false });
    assert.deepEqual(e.log.filter((x) => x[0] === "resolve").map((x) => x[1]), [sha(SJ), sha(BOTH)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Receipts §§5–6: a wrong question, a wrong observer, a wrong issuer

describe("receipts §§5–6 as listed entries", () => {
  const one = (triples: readonly Triple[], proofs: readonly Uint8Array[], held: Holdings, strict = false) => {
    const claim = claimWith(evaluationWith(sha(CHANGED_ROOT), [withAuthorities(ORIGINAL_REQUESTS[4]!, triples, strict)], proofs.map(hex)));
    const d = matchOf(claim);
    return check(d, () => triples.map(([i, o, r]) => pin(i, o, r)), held);
  };
  // M's receipt at n (file member 47), and P with its member changed to it.
  const M_RECEIPT = FILE[47]!;
  const P_M = wrap(J, OBSERVATION, observation(Q4, K, "01", [sha(M_RECEIPT)]));

  test("the member that answers another question: P′ reaches M's receipt and fails", () => {
    assert.deepEqual([sha(M_RECEIPT), sha(P_M)], [
      "0b8ba14f955cc1a5b3aa4d3da4f4c9cacbdf2a3c30aa1c8c563f8f71886ad563", "718528d16f0b4d826e7c1d9b6cab7dbfa66629cb5f120e4c76c32e3dad94edd6",
    ]);
    const c = one([[K, J, sha(P_M)]], [author(P_M), author(M_RECEIPT)], holding([P_M, M_RECEIPT]));
    assert.deepEqual(c.r, { ok: false });
    assert.deepEqual(c.log.filter((x) => x[0] === "resolve").map((x) => x[1]), [sha(P_M), sha(M_RECEIPT)]);
    // The control with P passes.
    assert.ok(one([[K, J, sha(P)]], [author(P), author(Z)], holding([P, Z])).r.ok);
  });

  test("whose silence and whose signature: three cases stay negative", () => {
    const held = holding([...ALL_BODIES.values()]);
    // K at (J, P) and J at (J, S2): S2 reports K's silence and cannot establish J's.
    assert.deepEqual(one([[J, J, sha(S2)], [K, J, sha(P)]], [author(S2), author(P), author(Z)], held).r, { ok: false });
    // K at (J, Self) with K's author proof and J's co-signature on Self: Self claims K.
    assert.deepEqual(one([[K, J, sha(SELF)]], [author(SELF), cosign(SELF), author(Z)], held).r, { ok: false });
    // K at (J, P), J at K's observation listing Z for J, with J's co-signature on Z.
    const OJ16 = wrap(K, OBSERVATION, observation(Q4, J, "16", [sha(Z)]));
    assert.equal(sha(OJ16), "2c5b54b731b5c4efe3a3d320942b0fe552b5e5b1bb46beebf3d81800f24ea1e2");
    assert.equal(sha(cosign(Z)), "b3a335f26bd882a81c06b561d9ecc36e098cde8a433d9ffe066cb657b672ab4d");
    assert.deepEqual(one([[J, K, sha(OJ16)], [K, J, sha(P)]], [author(OJ16), author(P), author(Z), cosign(Z)], holding([OJ16, P, Z])).r, { ok: false });
    // Controls: P with SJ passes; Self pinned under its own observer K passes.
    assert.ok(one([[J, K, sha(SJ)], [K, J, sha(P)]], [author(SJ), author(P), author(Z)], held).r.ok);
    assert.ok(one([[K, K, sha(SELF)]], [author(SELF), author(Z)], held).r.ok);
  });

  test("a wrong observer and a wrong issuer in the recorded triple fail even when the roster agrees", () => {
    const held = holding([...ALL_BODIES.values()]);
    // P is J's observation of K: observer K or issuer J cannot use it.
    assert.deepEqual(one([[K, K, sha(P)]], [author(P), author(Z)], held).r, { ok: false });
    assert.deepEqual(one([[J, J, sha(P)]], [author(P), author(Z)], held).r, { ok: false });
    // ZJ is J's receipt: K's observation listing it for K fails (claimed author J, issuer K).
    const OK = wrap(J, OBSERVATION, observation(Q4, K, "17", [sha(ZJ)]));
    assert.deepEqual(one([[K, J, sha(OK)]], [author(OK), author(ZJ)], holding([OK, ZJ])).r, { ok: false });
  });

  test("two proofs of one receipt: both listed, both support Z", () => {
    const proofs = [author(P), author(Z), Z2];
    const c = one([[K, J, sha(P)]], proofs, holding([P, Z]));
    assert.ok(c.r.ok);
    assert.deepEqual([c.meter.additional, c.meter.supported], [1, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// The restored 21 entries

/** The 21 entries with entry 4 replaced: the 20 others keep their original triples and proofs. */
const restored = (k: KC, j: JC, strict: boolean) => {
  const requests = ORIGINAL_REQUESTS.map((r, i) => (i === 4 ? withAuthorities(r, triplesOf(k, j), strict) : r));
  const dropped = new Set([sha(P), sha(Z)]);
  const proofs = [...ORIGINAL_PROOFS.filter((p) => !dropped.has(proofRef(p))), ...proofsOf(k, j)];
  return claimWith(evaluationWith(sha(CHANGED_ROOT), requests, proofs));
};
const STIPULATED = (k: KC, j: JC, o: { wrongAt?: number } = {}) => {
  let entry = -1;
  return (column: number, q: string): RosterEntry[] => {
    entry += 1;
    if (q === Q4) return [pin(J, K, sha(j[1])), pin(K, k[0] === "Self" ? K : J, sha(k[1]))];
    const ref = WITHDRAW_PINS.get(q)!;
    assert.ok(ref !== undefined, "one of the 21 q");
    return [pin(K, J, o.wrongAt === entry ? sha(P) === ref ? sha(S2) : sha(P) : ref)];
  };
};
const FILE_HELD = holding([...FILE, ...ALL_BODIES.values()]);

describe("the restored 21-entry cases", () => {
  const ROWS = [
    [K_CHOICES[2], J_CHOICES[3], true, 12128, "45bee5bbc4d93d1d5c8cd3c1fd5eb8b2054e5b4df16960700d9607c3adc63bb2", "cb72ed6f65fc1db0589347c091885968c61c0b1b2613efb63461231abcc65f36", false],
    [K_CHOICES[2], J_CHOICES[4], true, 12128, "de6ce0eda862a2295807d7d95acb81ecf9ea138667c7268cce88a8795fa156f3", "eff5bbd832abebf632b8e69be2f9f3466b84d118cf02b96a70160f498df0db99", true],
    [K_CHOICES[1], J_CHOICES[2], false, 12297, "b4c938741ded8a5b50682f520811fb925425cd11b7f9c4f94b72c71adbe0f8b6", "1642209a8dfb8c080ea083ad662fd4d51fb493148c487f724d1548d981def0a7", true],
  ] as const;

  test("S2,UJ fails on the inventory; S2,VJ and T,TJ pass coverage", () => {
    for (const [k, j, strict, octets, evaluation, replay, ok] of ROWS) {
      const claim = restored(k, j, strict);
      assert.deepEqual(sized(claim.evaluation), [octets, evaluation]);
      assert.equal(sha(claim.replay), replay);
      const d = matchOf(claim);
      const c = check(d, STIPULATED(k, j), FILE_HELD);
      assert.equal(c.r.ok, ok, `${k[0]} ${j[0]}`);
      // Every roster agreed, so all 21 positions ran to the end; each roster was asked for once, before any lookup.
      assert.deepEqual([c.meter.rosterCalls, c.meter.demands.demands], [21, 21]);
      const kinds = c.log.map((x) => x[0]);
      assert.deepEqual([kinds.filter((x) => x === "roster").length, kinds.lastIndexOf("roster") < kinds.indexOf("resolve")], [21, true]);
      if (c.r.ok) assert.equal(listedEntry(c.r.description, 4).disposition, k[0] === "T" ? "unavailable" : "complete");
    }
  });

  test("a pin mismatch at entry 0 stops after one roster call, with no index and no lookup; at entry 20 after 21 calls", () => {
    const [k, j, strict] = ROWS[0];
    const d = matchOf(restored(k, j, strict));
    let roster = STIPULATED(k, j, { wrongAt: 0 });
    let calls = 0;
    const armed = (column: number, q: string) => {
      calls += 1;
      if (calls > 1) throw new Error("a later roster call");
      return roster(column, q);
    };
    const never: Holdings = { get: () => { throw new Error("a body lookup"); } };
    for (const limits of [undefined, { rosters: 1 }]) {
      calls = 0;
      roster = STIPULATED(k, j, { wrongAt: 0 });
      const c = check(d, armed, never, limits === undefined ? {} : { limits });
      assert.deepEqual(c.r, { ok: false });
      assert.deepEqual([c.meter.rosterCalls, c.meter.indexed, c.meter.lookups, c.meter.negatives], [1, 0, 0, 1]);
    }
    const last = check(d, STIPULATED(k, j, { wrongAt: 20 }), never);
    assert.deepEqual(last.r, { ok: false });
    assert.deepEqual([last.meter.rosterCalls, last.meter.rosters, last.meter.indexed, last.meter.lookups], [21, 21, 0, 0]);
    // The roster allowance that fits just the first entry crosses at the second when the first matches.
    assert.throws(() => check(d, STIPULATED(k, j), never, { limits: { rosters: 1 } }), ExecutionLimit);
  });

  test("a valid description is sealed", () => {
    const [k, j, strict] = ROWS[1];
    const c = check(matchOf(restored(k, j, strict)), STIPULATED(k, j), FILE_HELD);
    assert.ok(c.r.ok && isListedCoverage(c.r.description));
  });
});
