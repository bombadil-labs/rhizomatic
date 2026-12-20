// Slice 4.22 (docs/alg2/4-22-check-one.md): the consumer of typescript/trials/handoff/check.ts
// against the vectors, evidence items 2–4. Every expectation is written here from the vectors,
// with its source, before any run; the files are edited by the hand encoder of
// ./trial-handoff-fixture.ts and accepted only at their published lengths and digests.
//
// Derivations recorded for the later Rust export.
// - Uses (basis §11, handoff §2). The policy call reads R's body then proof of O1 (entries 18,
//   20). One reads R's pointers of O1 at 2 (19), E's pointers at 7 (6), M's incoming keys at 13
//   in typed key order, budget then measurement (13, 14), M's headers of b then a at 18 (7, 8)
//   and their proofs at 19 (15, 16). The correction at 24 visits its seeds b, a in Ref order
//   (b6 < d3) and then n. At b it asks M then A for incoming negates (10, 2) and judges n → b,
//   reading n's header (9, 1), n's proof (17, 5) and b's header (7 again, then 0). At a: 11, 3.
//   At n: 12, 4. So 22 uses; entry 7 serves uses 6 and 16; entry 4 is first used last.
// - Work of one check on the complete file: 54 members, 54 index entries, no copy and no build
//   comparison. Lookups of the check: 4 items + the publication + 2 program pins + 42 coverage
//   bodies + 15 (entry, row body) pairs = 64 digests and 64 candidates, and 21 roster questions.
//   The explanation: per entry 4 digests (observation located and read, its one receipt located
//   and read) = 84, plus the 16 row bodies kept in row order and the two reading bodies = 102.
//   A fresh run: 2 program pins + 42 coverage lookups + 15 row bodies = 59 digests; 21 pin and
//   21 answer questions.
// - A fresh run on the file without member 21 asks the same 21 pins and 21 answers; its lookups
//   stop short of A's receipt, which only the missing observation names: 58 digests, 57 found.
// - The byte limit: withdrawal.cbor is 41,847 octets; a file of one member of z zero octets takes
//   the 28-octet prefix, the one-octet array head 81 and a five-octet Bstr head 5a, 34 octets of
//   framing, so 41,847 + 34 + 220,263 = 262,144 exactly.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeRequest } from "../src/request.ts";
import { CheckWork, Lookups, Questions } from "../trials/handoff/check.ts";
import { author, hex, sha, unhex } from "./hand.ts";
import { NUMBER_HEAVY, NUMBER_ONE } from "./members-fixture.ts";
import {
  check, CONTEXT, fileOf, MEMBERS, OBSERVATION_POSITIONS, permitted, PIN_ROWS, pinsOf, PUBLISHED, refAt, REFS, T, varied, vector, WITHDRAWAL,
  withFresh, without,
} from "./trial-handoff-fixture.ts";

const sized = (b: Uint8Array): [number, string] => [b.length, sha(b)];
const concat = (parts: readonly Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(parts));
const FULL = check([WITHDRAWAL]);
const X = FULL.explanation!;

describe("evidence 2: the file, its edits and its members", () => {
  test("One verifies; the four items, Answer and Candidates of handoff §§3–4 and both program pins", () => {
    assert.deepEqual(sized(WITHDRAWAL), PUBLISHED.file);
    assert.equal(FULL.status, 0);
    for (const k of ["replay", "evaluation", "basis", "invocation"] as const) {
      const found = FULL.index!.lookup(unhex(PUBLISHED[k][1]), new Lookups());
      assert.equal(found.length, 1, k);
      assert.deepEqual(sized(found[0]!.bytes), PUBLISHED[k], k);
      assert.equal(found[0]!.outcome.kind, k);
    }
    assert.deepEqual(sized(X.answer), PUBLISHED.answer);
    assert.deepEqual(sized(X.candidates), PUBLISHED.candidates);
    assert.deepEqual(X.verdicts.map((v) => [hex(v.report), hex(v.budget), v.verdict]), [[REFS.O1, REFS.E, true]]);
    assert.deepEqual(X.support.map(hex), [REFS.a]);
    // files §5: One at 2 and the policy at 1 under their pins.
    assert.deepEqual([refAt(2), refAt(1)], [hex(T.onePin), hex(T.importPin)]);
  });

  test("handoff §6: the observation position of each of the 21 entries; 672 octets of observation Refs", () => {
    assert.deepEqual(X.entries.map((e) => e.observation.at.map((l) => l.position)), OBSERVATION_POSITIONS.map((p) => [p]));
    const refs = concat(X.entries.map((e) => e.observation.ref));
    assert.deepEqual(sized(refs), [672, "b6b9dece6da4d8d7883929014842bd11844a24186efa7cbf0b5f5ddf9021eb3b"]);
    // The table T supplied names the same Refs in the same order.
    assert.deepEqual(PIN_ROWS.map((r) => r[2]), X.entries.map((e) => hex(e.observation.ref)));
  });

  test("handoff §6 file edits: each digest and verdict, and each restoration in both orders and repeated", () => {
    const M_BODY = vector("handoff/m.cbor");
    const rows: [string, Uint8Array, number, string, number | null][] = [
      ["remove import 1", without(1), 40_907, "112cbf8f8ff1edc18f459605c3013ead716064590ed33bbc3da4257fec0fe80c", 1],
      ["remove One at 2", without(2), 37_533, "a4f858bdfd52007d4bd328d75b5957dca4ce82c4b3d6f4d0e5165e72c2654ec9", 2],
      ["remove observation 21", without(21), 41_542, "16f1de7eba750a85f214a4ccfb139abe292c6cce58b7ec644dd4b1ca81f93c6e", 21],
      ["remove receipt 44", without(44), 41_581, "a387ccc620fc0f40d809ed809925cbad779dbc7d34ac6afc1eb3b11eba00f1d2", 44],
      ["remove O1 at 50", without(50), 41_627, "417adbf767f158709636df4139c5f0d09db843bd852736a882635be7df25ea7b", 50],
      ["add m", fileOf([...MEMBERS, M_BODY]), 41_966, "fa769e82356c495ba04cffd8a2503265b301fc9ad2478d45c29356dfa721076b", null],
    ];
    assert.equal(sha(M_BODY), REFS.m);
    for (const [name, file, octets, digest, removed] of rows) {
      assert.deepEqual(sized(file), [octets, digest], name);
      const r = check([file]);
      if (removed === null) {
        // The historical Replay still checks; n stays effective and a alone supports the verdict.
        assert.equal(r.status, 0, name);
        assert.deepEqual(r.explanation!.support.map(hex), [REFS.a]);
        continue;
      }
      assert.equal(r.status, 1, name);
      assert.equal(r.explanation, null, "no claimed verdict on failure");
      const alone = fileOf([MEMBERS[removed]!]);
      for (const deliveries of [[file, alone], [alone, file], [alone, file, alone], [file, alone, file]]) {
        assert.equal(check(deliveries).status, 0, `${name}: restored`);
      }
    }
  });

  test("each of the 54 single removals leaves One unverified; the missing member alone restores it", () => {
    for (let i = 0; i < MEMBERS.length; i += 1) {
      const file = without(i);
      assert.equal(check([file]).status, 1, `without ${i}`);
      assert.equal(check([file, fileOf([MEMBERS[i]!])]).status, 0, `restored ${i}`);
    }
    assert.equal(MEMBERS.length, 54);
  });

  test("an unrelated second Replay alongside (filter.cbor) verifies; only intake and indexing costs rise", () => {
    const filter = vector("files/filter.cbor");
    assert.deepEqual(sized(filter), [539, "1e36d0836e0956e90d4aa102f06da5c9f466830852180a79b654381f476af9d3"]);
    for (const deliveries of [[WITHDRAWAL, filter], [filter, WITHDRAWAL]]) {
      const r = check(deliveries);
      assert.equal(r.status, 0);
      assert.deepEqual([r.work.deliveries, r.work.fileOctets, r.work.membersInspected, r.work.indexEntries], [2, 41_847 + 539, 59, 59]);
      for (const phase of ["check", "explain"] as const) {
        assert.deepEqual({ ...r.work[phase] }, { ...FULL.work[phase] }, phase);
      }
    }
  });

  test("a refused unrelated member alongside verifies; the refused bytes stay in the index", () => {
    const junk = unhex("f6");
    const r = check([WITHDRAWAL, fileOf([junk])]);
    assert.equal(r.status, 0);
    const found = r.index!.lookup(unhex(sha(junk)), new Lookups());
    assert.deepEqual([found.length, found[0]!.outcome.kind, hex(found[0]!.bytes)], [1, "refused", "f6"]);
  });

  test("a symbolic collision at the index insertion boundary keeps both candidates and gives no winner", () => {
    // Tests only: an address function that sends NUMBER_ONE to another member's address. Both
    // candidates stay, in either arrival order, and each consumer sees both. The outcome follows
    // from the consuming check, never from the order: a coverage resolver recomputes each
    // candidate's real Ref and drops the intruder; the program resolver refuses two programs at
    // One's pin; the consumer refuses two members at T's Replay digest.
    const cases: [string, number, number, string | undefined][] = [
      [REFS.archiveObservation, 21, 0, undefined],
      [hex(T.onePin), 2, 1, "selection"],
      [PUBLISHED.replay[1], 0, 1, "items"],
    ];
    for (const [target, member, status, stage] of cases) {
      const address = (b: Uint8Array): Uint8Array => unhex(hex(b) === hex(NUMBER_ONE) ? target : sha(b));
      const intruder = fileOf([NUMBER_ONE]);
      for (const deliveries of [[WITHDRAWAL, intruder], [intruder, WITHDRAWAL]]) {
        const r = check(deliveries, T, { address });
        // Inserting the second candidate compares it with the first, unequal, and keeps both.
        assert.deepEqual([r.work.indexEntries, r.work.buildComparisons, r.work.copiesCombined], [55, 1, 0]);
        const found = r.index!.lookup(unhex(target), new Lookups());
        assert.deepEqual(found.map((x) => hex(x.bytes)).sort(), [hex(NUMBER_ONE), hex(MEMBERS[member]!)].sort());
        assert.deepEqual([r.status, r.ended?.stage], [status, stage], target);
      }
    }
  });

  test("after indexing the deliveries are never read again: detached buffers still verify at the same counts", () => {
    const d = new Uint8Array(WITHDRAWAL);
    const r = check([d], T, { afterIntake: () => { d.buffer.transfer(); } });
    assert.equal(d.byteLength, 0, "detached");
    assert.equal(r.status, 0);
    assert.deepEqual({ ...r.work.check }, { digests: 64, candidates: 64, questions: 21 });
  });

  test("an extra loose proof can neither stand in for a missing body nor change the authentication list", () => {
    const loose = author(MEMBERS[21]!); // J's proof of the archive observation, the bytes the evaluation records
    assert.equal(loose.length, 167);
    assert.equal(check([without(21), fileOf([loose])]).status, 1);
    const both = check([WITHDRAWAL, fileOf([loose, CONTEXT.publicationProof])]);
    assert.equal(both.status, 0);
    assert.deepEqual(sized(both.explanation!.candidates), PUBLISHED.candidates);
  });
});

describe("evidence 3: uses, entries and the explanation", () => {
  test("22 uses to 21 entries in first-use order; entry 7 serves uses 6 and 16; entry 4 is last", () => {
    const entries = X.uses.map((u) => u.entry);
    assert.deepEqual(entries, [18, 20, 19, 6, 13, 14, 7, 8, 15, 16, 10, 2, 9, 1, 17, 5, 7, 0, 11, 3, 12, 4]);
    assert.deepEqual(X.uses.map((u) => u.kind), [...Array(10).fill("read"), "incoming", "incoming", ...Array(6).fill("endpoint"), ...Array(4).fill("incoming")]);
    assert.deepEqual([entries[6], entries[16]], [7, 7]);
    const first = [...new Set(entries)];
    assert.deepEqual([first.length, first.at(-1)], [21, 4]);
  });

  test("replay §11 concatenations and the §16 coverage positions", () => {
    const at = (l: { readonly at: readonly { readonly position: number }[] }) => l.at[0]!.position;
    assert.deepEqual(sized(concat(X.entries.map((e) => e.q))), [2_103, "4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2"]);
    assert.deepEqual(sized(concat(X.entries.map((e) => MEMBERS[at(e.observation)]!))), [6_072, "e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e"]);
    assert.deepEqual(sized(concat(X.entries.flatMap((e) => e.receipts.map((r) => MEMBERS[at(r.body)]!)))), [5_253, "a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8"]);
    assert.deepEqual(sized(concat(X.entries.map((e) => e.response))), [5_032, "2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610"]);
    const rows = X.entries.flatMap((e) => e.rows.map(at));
    assert.deepEqual(rows, [4, 28, 27, 3, 3, 28, 27, 28, 27, 28, 27, 3, 50, 50, 50, 50]);
    assert.deepEqual(sized(concat(rows.map((p) => MEMBERS[p]!))), [2_737, "5795550c2b80c3fae297befd9345ab08bcb08ee4126d51da58ba0369c3fd388a"]);
    const positions = X.entries.flatMap((e) => [at(e.observation), e.observationProofs[0]!, at(e.receipts[0]!.body), e.receipts[0]!.proofs[0]!]);
    assert.deepEqual(positions.slice(16, 20), [21, 14, 44, 40]);
    assert.deepEqual(positions.slice(48, 52), [24, 13, 47, 22]);
    assert.deepEqual(sized(Uint8Array.from(positions)), [84, "76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83"]);
    assert.ok(X.entries.every((e) => e.observationProofs.length === 1 && e.receipts.length === 1 && e.receipts[0]!.proofs.length === 1));
  });

  test("entries 4 and 12: both empty answers at n, each through its own observation and receipt proofs", () => {
    // Replay §5: the first 21 authentications name J, the next 21 K. Observations are J's, receipts K's.
    assert.deepEqual(X.atN.map((u) => [u.use, u.entry, u.rows]), [[20, 12, 0], [21, 4, 0]]);
    for (const [entry, observation, receipt] of [[4, REFS.archiveObservation, 44], [12, REFS.mapsObservation, 47]] as const) {
      const e = X.entries[entry]!;
      assert.deepEqual([e.empty, hex(e.observation.ref), hex(e.receipts[0]!.body.ref)], [true, observation, refAt(receipt)]);
      assert.ok(e.observationProofs[0]! < 21 && e.receipts[0]!.proofs[0]! >= 21);
      // The receipt names the complete empty response at its own q.
      assert.equal(hex(e.receipts[0]!.answer!), sha(e.response));
    }
    assert.equal(hex(X.entries[4]!.response), hex(X.entries[12]!.response), "the same empty Set");
    assert.notEqual(hex(X.entries[4]!.q), hex(X.entries[12]!.q));
  });

  test("entry 19: both pointer rows of O1 lead to member 50; the readings link to their bodies", () => {
    assert.deepEqual(X.entries[19]!.rows.map((r) => r.at.map((l) => l.position)), [[50], [50]]);
    assert.deepEqual([X.reading.entry, X.reading.role, X.reading.position, X.reading.value, hex(X.reading.body.ref), X.reading.body.at[0]!.position],
      [19, "elapsedMs", "1", "1000", REFS.O1, 50]);
    assert.deepEqual([X.limit.entry, X.limit.role, X.limit.position, X.limit.value, hex(X.limit.body.ref), X.limit.body.at[0]!.position],
      [6, "limitSeconds", "0", "4/5", REFS.E, 4]);
    assert.equal(X.over, true);
  });

  test("the two mapping authors, their standing, the threshold and n's suppressing link", () => {
    const view = X.mappings.map((m) => [hex(m.ref), m.measurement.entry, m.measurement.position, m.budget.entry, m.budget.position,
      m.header.entry, hex(m.header.author), m.proof.entry, hex(m.proof.signer), m.standing, m.kept]);
    assert.deepEqual(view.sort(), [
      [REFS.a, 14, "0", 13, "1", 8, hex(T.mapper), 16, hex(T.mapper), true, true],
      [REFS.b, 14, "0", 13, "1", 7, hex(T.mapper), 15, hex(T.mapper), false, false],
    ].sort());
    assert.deepEqual([X.count, X.enough, X.mapperAccepted], ["1", true, true]);
    const w = X.withdrawal;
    assert.deepEqual([hex(w.source), hex(w.target), w.disposition, w.effective, w.incoming.entry, w.incoming.use], [REFS.n, REFS.b, "suppress", true, 10, 10]);
    assert.deepEqual(w.fields.map((f) => [f.field, f.index, hex(f.ref), f.entries, f.empty]), [
      ["sourceHeader", "body", REFS.n, [9, 1], [1]],
      ["sourceSigners", "proof", REFS.n, [17, 5], [5]],
      ["targetHeader", "body", REFS.b, [7, 0], [0]],
    ]);
  });

  test("a separately granted complete run reproduces One; without the grant no second run begins", () => {
    const r = check([WITHDRAWAL], withFresh());
    assert.equal(r.status, 0);
    assert.ok(r.fresh.kind === "success");
    assert.deepEqual([hex(r.fresh.replay), r.fresh.absent], [PUBLISHED.replay[1], []]);
    assert.deepEqual({ ...r.work.fresh }, { digests: 59, candidates: 59, questions: 42 });
    assert.deepEqual([r.work.answersIndexed, r.work.proofsIndexed], [21, 42]);
    assert.equal(FULL.fresh.kind, "not-authorized");
    assert.deepEqual({ ...FULL.work.fresh }, { digests: 0, candidates: 0, questions: 0 });
    assert.deepEqual([FULL.work.answersIndexed, FULL.work.proofsIndexed], [0, 0]);
  });

  test("with member 21 missing the fresh run looks up its Ref, finds no body and refuses with the §3 bytes", () => {
    const r = check([without(21)], withFresh());
    assert.deepEqual([r.status, r.ended?.stage, r.explanation], [1, "verification", null]);
    assert.ok(r.fresh.kind === "refused");
    assert.deepEqual([r.fresh.reason, r.fresh.site, sized(r.fresh.bytes)], ["incomplete", [["instructions", 24]], [...PUBLISHED.refusal]]);
    assert.deepEqual(r.fresh.absent, [REFS.archiveObservation]);
    // The run itself found the gap: every pin and answer was asked (21 + 21), every coverage body
    // looked up up to the missing one, whose receipt it never reached: 2 + 41 + 15 = 58 digests,
    // of which the one at member 21's Ref found nothing.
    assert.deepEqual({ ...r.work.fresh }, { digests: 58, candidates: 57, questions: 42 });
    assert.deepEqual([r.work.answersIndexed, r.work.proofsIndexed], [21, 42]);
    const plain = check([without(21)]);
    assert.deepEqual([plain.status, plain.fresh.kind, plain.work.fresh.digests], [1, "not-authorized", 0]);
  });
});

describe("evidence 4: T's choices, premises and limits", () => {
  const flip = (b: Uint8Array) => { const c = new Uint8Array(b); c[c.length - 1]! ^= 1; return c; };
  const zeros = new Uint8Array(32);

  test("each varied choice leaves the complete file unverified, each at its own stage", () => {
    const cases: [string, ReturnType<typeof varied>, string][] = [
      ["expected digest", varied({ replay: zeros }), "items"],
      ["coverage issuer", varied({ coverageIssuer: T.observer }), "verification"],
      ["observer", varied({ observer: T.coverageIssuer }), "verification"],
      ["M's revision", varied({ columns: T.columns.map((c) => (c.name === "M" ? { ...c, revision: unhex("01") } : c)) }), "verification"],
      ["roster edition 02", varied({ rosterEdition: unhex("d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181") }), "roster"],
      ["intended use", varied({ use: { ...T.use, scope: unhex("76") } }), "roster"],
      ["terms", varied({ terms: new Uint8Array([...T.terms.subarray(0, 366), 0x21]) }), "verification"],
      ["import pin", varied({ importPin: zeros }), "selection"],
      ["disclosure", permitted({ disclose: false }), "verification"],
      ["repetition", permitted({ repeat: false }), "verification"],
      ["inspection", permitted({ inspect: false }), "permission"],
    ];
    for (const [name, c, stage] of cases) {
      const r = check([WITHDRAWAL], c);
      assert.deepEqual([r.status, r.ended?.stage, r.explanation], [1, stage, null], name);
    }
    const proof = check([WITHDRAWAL], T, {}, { ...CONTEXT, publicationProof: flip(CONTEXT.publicationProof) });
    assert.deepEqual([proof.status, proof.ended?.stage], [1, "publication"]);
  });

  test("the premise check alone: a changed roster or publication signature fails before the verifier", () => {
    const roster = check([WITHDRAWAL], withFresh(), {}, { ...CONTEXT, rosterProof: flip(CONTEXT.rosterProof) });
    assert.deepEqual([roster.status, roster.ended?.stage, roster.premises, roster.verifyWork], [1, "roster", null, null]);
    assert.match(roster.ended?.reason ?? "", /roster proof does not verify/);
    const pub = check([WITHDRAWAL], withFresh(), {}, { ...CONTEXT, publicationProof: flip(CONTEXT.publicationProof) });
    assert.deepEqual([pub.status, pub.ended?.stage, pub.premises, pub.verifyWork], [1, "publication", null, null]);
    assert.match(pub.ended?.reason ?? "", /publication proof does not verify/);
    // A failure before repetition starts no fresh run, even with the grant.
    assert.deepEqual([roster.fresh.kind, pub.fresh.kind], ["not-started", "not-started"]);
    assert.deepEqual(sized(CONTEXT.publicationProof), PUBLISHED.publicationProof);
    assert.equal(T.terms.length, 367);
  });

  test("the original edition with another intended use fails before g is built", () => {
    const r = check([WITHDRAWAL], varied({ use: { ...T.use, account: "did:web:engineering.example.com" } }));
    assert.deepEqual([r.status, r.ended?.stage, r.premises, r.verifyWork], [1, "roster", null, null]);
    assert.match(r.ended?.reason ?? "", /another use/);
  });

  test("edition 02 with its own roster and proof: the premises pass, the bound question differs", () => {
    // lab-authority §1: edition 02 also lists K. g changes, so the root changes, so One does not verify.
    const c = varied({ rosterEdition: unhex("d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181") });
    const r = check([WITHDRAWAL], c, {}, { ...CONTEXT, roster: vector("lab/roster-2.cbor"), rosterProof: vector("lab/proof-2.cbor") });
    assert.deepEqual([r.status, r.ended?.stage], [1, "verification"]);
    assert.equal(hex(r.premises!.roster.ref), "d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181");
  });

  test("handoff §6 pin controls: entry 12's pin at 4 fails, reversed rows verify, a missing or repeated pin fails", () => {
    assert.deepEqual(sized(CONTEXT.pins), PUBLISHED.pins);
    const swapped = PIN_ROWS.map((r, i) => (i === 4 ? [r[0], r[1], PIN_ROWS[12]![2]] as [string, string, string] : r));
    assert.equal(check([WITHDRAWAL], T, {}, { ...CONTEXT, pins: pinsOf(swapped) }).status, 1);
    assert.equal(check([WITHDRAWAL], T, {}, { ...CONTEXT, pins: pinsOf([...PIN_ROWS].reverse()) }).status, 0);
    const missing = check([WITHDRAWAL], T, {}, { ...CONTEXT, pins: pinsOf(PIN_ROWS.filter((_, i) => i !== 4)) });
    assert.deepEqual([missing.status, missing.ended?.stage], [1, "verification"]);
    const repeated = check([WITHDRAWAL], T, {}, { ...CONTEXT, pins: pinsOf([...PIN_ROWS, PIN_ROWS[4]!]) });
    assert.deepEqual([repeated.status, repeated.ended?.stage], [1, "pins"]);
  });

  test("the curator T accepted must match One before checking or starting a fresh run", () => {
    // One's instructions 18–22 require J. Keep J as publisher but choose K for mappings.
    for (const file of [WITHDRAWAL, without(21)]) {
      for (const repeat of [false, true]) {
        const other = { ...permitted({ repeat }), mapper: T.coverageIssuer };
        for (const c of [withFresh(other), other]) {
          const r = check([file], c);
          assert.deepEqual([r.fresh.kind, r.work.fresh.digests], [c.permissions.fresh ? "not-started" : "not-authorized", 0]);
          assert.deepEqual([r.status, r.ended?.stage, r.explanation, r.verifyWork], [1, "mapper", null, null]);
        }
      }
    }
    // A denied repetition alone does not revoke a separately granted execution.
    const separate = check([WITHDRAWAL], withFresh(permitted({ repeat: false })));
    assert.deepEqual([separate.status, separate.ended?.stage, separate.fresh.kind], [1, "verification", "success"]);
  });

  test("an identical question in two named columns keeps the pins separate", () => {
    // The fixture normally uses different sources. At the table boundary, give the same
    // encoded request two distinct column names. A lookup by question alone cannot pick both.
    const [, q, first] = PIN_ROWS[4]!;
    const second = PIN_ROWS[12]![2];
    const table = Questions.parse(pinsOf([["left", q, first], ["right", q, second]]), ["left", "right"], new CheckWork());
    const decoded = decodeRequest(unhex(q));
    assert.ok(table && decoded.ok);
    const work = new Lookups();
    assert.equal(hex(table.pin("left", decoded.request, work)!), first);
    assert.equal(hex(table.pin("right", decoded.request, work)!), second);
    assert.equal(table.pin("other", decoded.request, work), undefined);
  });

  test("the file count limit: four files verify, five stop before intake", () => {
    const small = [fileOf([NUMBER_ONE]), fileOf([unhex("f6")]), vector("files/filter.cbor")];
    assert.equal(check([WITHDRAWAL, ...small]).status, 0);
    const r = check([WITHDRAWAL, ...small, fileOf([NUMBER_ONE])]);
    assert.deepEqual([r.status, r.ended?.stage, r.work.deliveries, r.intake], [2, "limits", 0, null]);
  });

  test("the byte limit: 262,144 file octets in all verify, one more stops before intake", () => {
    const filled = (z: number) => fileOf([new Uint8Array(z)]);
    assert.equal(filled(220_263).length, 220_297);
    assert.equal(WITHDRAWAL.length + filled(220_263).length, 262_144);
    assert.equal(check([WITHDRAWAL, filled(220_263)]).status, 0);
    const r = check([WITHDRAWAL, filled(220_264)]);
    assert.deepEqual([r.status, r.ended?.stage, r.work.deliveries], [2, "limits", 0]);
  });

  test("intake work accumulates across files: Number 1/1 twice is two attempts and two units for one member", () => {
    const one = fileOf([NUMBER_ONE]);
    const r = check([one, one]);
    assert.deepEqual([r.work.deliveries, r.work.membersInspected, r.work.fractionUnits, r.work.indexEntries, r.work.copiesCombined, r.work.buildComparisons],
      [2, 2, 2, 1, 1, 1]);
    assert.equal(r.status, 1);
  });

  test("an interrupted inspection is a local stop with no result from partial intake", () => {
    for (const deliveries of [[fileOf([NUMBER_ONE, NUMBER_HEAVY])], [WITHDRAWAL, fileOf([NUMBER_ONE, NUMBER_HEAVY])]]) {
      const r = check(deliveries, withFresh());
      assert.deepEqual([r.status, r.interrupted?.kind, r.intake, r.index, r.ended], [2, "limit", null, null, null]);
      assert.equal(r.fresh.kind, "not-started");
    }
  });

  test("a refused envelope ends the check with nothing used", () => {
    const r = check([WITHDRAWAL, unhex("f6")]);
    assert.deepEqual([r.status, r.ended?.stage, r.index], [1, "envelope", null]);
  });

  test("the consumer's work record of one check: construction apart from lookups", () => {
    const w = FULL.work;
    assert.deepEqual([w.deliveries, w.fileOctets, w.membersInspected, w.indexEntries, w.copiesCombined, w.buildComparisons, w.questionsIndexed],
      [1, 41_847, 54, 54, 0, 0, 21]);
    assert.deepEqual({ ...w.check }, { digests: 64, candidates: 64, questions: 21 });
    assert.deepEqual({ ...w.explain }, { digests: 102, candidates: 102, questions: 0 });
  });
});
