// Slice 4.26 (docs/alg2/4-26-at-handoff.md): can a repost restore the evidence behind the alert?
// The exchange runs in a fresh child (./at-handoff-generate.ts) with ./export-guard.ts preloaded, so
// withdrawal.cbor is unreadable from module load on. Every expectation was derived from the vectors
// before any witness run (./at-handoff-fixture.ts, D1–D10). Only after the child's output has been
// checked against those expectations is the recovered file compared with the committed one.
//
// The opening questions.
// Why can't the reader verify One at 54 arrivals although it counts 54 records and the expected
//   41,674 member octets? Two of the 54 arrivals are copies of 24 (X at 29, Y at 53), and 21, J's
//   observation of archive A's empty answer at n, has not arrived. The member octets agree only
//   because 21 and 24 have the same length (302). The reader's own key list names 21, so the
//   selection is incomplete; the available 53 give handoff §6's 41,542-octet subset, which cannot
//   verify One. A separately granted fresh run refuses incomplete at instructions[24].
// Which delivery supplied the missing body, and who signed it? Arrival 54, Y's binary record of 21,
//   at Y's stipulated location. The record carries only the member. Its signer is J, through
//   evaluation proof 14 inside One's own evaluation (member 51, delivered by X at arrival 2); its
//   receipt 44 (X, arrival 9) is K's under proof 40. Y signed nothing: the carrier proves neither
//   publication by X nor authorship by Y, and Y adds no proof.
// Can the reader change the rule without asking either account again? Yes. From the recovered
//   bytes, T's own pins and a separate grant for Two, the fork runs offline: One → Two gives only
//   removedVerdicts, first different result at instruction 28. Without the grant Two never runs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import {
  AT, arrivalsOf, cidBytes, concat, digestOf, EXPECTED, handCid, handJson, handRecord, HEADS, hexOf, KEY_J, KEY_K, KEYS, KEYS_BIN, KEYS_DIGEST, OBSERVED,
  PLAN, PREFIXES, perMemberStream, RESULTS, STRINGS, SUBSET, TRACE, unhexOf, USES, WORK, X, Y, REVISION, COLLECTION,
} from "./at-handoff-fixture.ts";
import type { CheckSummary, ForkSummary } from "./at-handoff-trial.ts";
import { membersOf, fileOf } from "./export-fixture.ts";

const HERE = new URL(".", import.meta.url);
const ENV = { ...process.env, NODE_OPTIONS: "--max-old-space-size=1500" };
const child = (args: string[]) => spawnSync(process.execPath, args, { cwd: fileURLToPath(HERE), encoding: "utf8", timeout: 180_000, env: ENV, maxBuffer: 8 << 20 });
const GUARD = fileURLToPath(new URL("export-guard.ts", HERE));
const GENERATE = fileURLToPath(new URL("at-handoff-generate.ts", HERE));

interface Attempt {
  arrival: number; representation: string; ok: boolean; stage: string | null; reason: string | null; kind: string | null; octets: number;
  supplied: { did: string; key: string; cid: string; collection: string };
  carrier: { did: string; collection: string; key: string; revision: string | null; cid: string; carriage: string; blobCid: string | null; inclusion: string; arrival: number } | null;
}
interface Recovered {
  ok: boolean; reason: string; closed: boolean; complete: boolean; missing: string[]; unresolved: unknown[];
  selected: { key: string; arrivals: number[]; dids: string[]; kind: string; octets: number }[];
  file: { hex: string; digest: string; exact: boolean; order: { key: string; arrivals: number[] }[] } | null;
  subset: { hex: string; digest: string; order: { key: string; arrivals: number[] }[] } | null;
  work: Record<string, number> & { file: Record<string, number> | null };
  attempts: Attempt[];
}
interface Generated {
  sender: {
    x: { position: number; key: string; cid: string; record: string; json: string; carriage: string }[];
    y: { position: number; key: string; cid: string; carriage: string }[];
    yFile: [number, string];
    work: { x: Record<string, number>; y: Record<string, number> };
  };
  delivered: [number, string];
  representations: string[];
  prefixes: Record<string, { recovery: Recovered; check?: CheckSummary; fork?: ForkSummary }>;
  xOnly55: { recovery: Recovered; check?: CheckSummary };
  xOnly56: { recovery: Recovered; check?: CheckSummary };
  blocked: string[];
}

const sized = (b: Uint8Array): [number, string] => [b.length, digestOf(b)];
const run = child(["--import", GUARD, GENERATE]);
const generated = (): Generated => {
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout) as Generated;
};
/** The committed file, read here only, for comparisons after the expectations. */
const COMMITTED = new Uint8Array(readFileSync(new URL("../../vectors/alg2/handoff/withdrawal.cbor", HERE)));
const MEMBERS = membersOf(COMMITTED);

describe("the exchange in a fresh process, withdrawal.cbor unreadable", () => {
  test("control: the guard blocks a read of withdrawal.cbor; the child attempted none", () => {
    const url = new URL("../../vectors/alg2/handoff/withdrawal.cbor", HERE).href;
    const r = child(["--import", GUARD, "--input-type=module", "-e", `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(url)}));`]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /blocked: readFileSync/);
    assert.deepEqual(generated().blocked, []);
  });

  test("the reader's independent inputs: 54 keys in 1,728 octets at 17d16635…, the expected digest, T's 5,910-octet table and Two", () => {
    assert.deepEqual(sized(KEYS_BIN), [1_728, KEYS_DIGEST]);
    assert.equal(KEYS.length, 54);
    assert.ok(KEYS.every((k) => /^[0-9a-f]{64}$/.test(k)));
    assert.equal(unhexOf(EXPECTED.digest).length, 32);
    const read = (p: string) => new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${p}`, HERE)));
    assert.deepEqual(sized(read("handoff/withdraw-pins.json")), [5_910, "1eb552c671b7756e32ebba9828958af2cc586a30dfa8819333d4deec676078ad"]);
    assert.deepEqual(sized(read("handoff/two.cbor")), [4_311, "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8"]);
    // The roster at its Ref (lab-authority, edition 01), and the two detached proofs: 86, the 21-octet
    // domain, 02, the 10-octet profile, then key, Ref and signature heads with 32, 32 and 64 octets.
    assert.deepEqual(sized(read("lab/roster-1.cbor")), [282, "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a"]);
    const proofOctets = 1 + 21 + 1 + 10 + (2 + 32) + (2 + 32) + (2 + 64);
    assert.deepEqual([read("lab/proof-1.cbor").length, read("handoff/publication-proof.cbor").length], [proofOctets, proofOctets]);
    assert.equal(proofOctets, 167);
  });
});

describe("evidence 1: the sender, every member, key, CID and carrier fact", () => {
  test("X: 54 records in file order, each equal to the hand record and JSON; keys, CIDs and the three strings of §8", () => {
    const s = generated().sender;
    assert.equal(s.x.length, 54);
    s.x.forEach((r, p) => {
      const m = MEMBERS[p]!;
      assert.equal(r.position, p);
      assert.equal(r.key, digestOf(m), `key ${p}`);
      assert.equal(r.key, KEYS[p]);
      assert.ok(r.record === hexOf(handRecord(m)), `record ${p}`);
      assert.ok(r.json === hexOf(handJson(m)), `json ${p}`);
      assert.equal(r.cid, handCid(handRecord(m)), `cid ${p}`);
    });
    const records = s.x.map((r) => unhexOf(r.record));
    assert.deepEqual(sized(concat(records)), STRINGS.binary);
    assert.deepEqual(sized(concat(records.map(cidBytes))), STRINGS.cids);
    assert.deepEqual(sized(concat(s.x.map((r) => unhexOf(r.json)))), STRINGS.json);
    // The byte string heads: 58 nn for 19 members, 59 nnnn for 35; the largest is the evaluation.
    assert.deepEqual([records.filter((r) => r[6] === 0x58).length, records.filter((r) => r[6] === 0x59).length], [HEADS.two, HEADS.three]);
    assert.equal(Math.max(...MEMBERS.map((m) => m.length)), HEADS.largest.octets);
    assert.equal(MEMBERS[HEADS.largest.position]!.length, HEADS.largest.octets);
  });

  test("the inline decision per member: all 54 data although the file has 41,847 octets", () => {
    const s = generated().sender;
    assert.ok(EXPECTED.octets > 32_768);
    assert.deepEqual([...new Set(s.x.map((r) => r.carriage))], ["data"]);
    assert.deepEqual(s.y.map((r) => r.carriage), ["data", "data"]);
  });

  test("Y: a separately framed 639-octet file of 21 and 24 under its own grant; two records equal to X's", () => {
    const s = generated().sender;
    // 28 prefix octets, array head 82, two Bstr heads 59 012e, 2 × 302 member octets.
    assert.deepEqual(s.yFile, sized(fileOf([MEMBERS[21]!, MEMBERS[24]!])));
    assert.equal(s.yFile[0], 28 + 1 + 2 * 3 + 2 * 302);
    assert.deepEqual(s.y.map((r) => [r.position, r.key, r.cid]), [[0, KEYS[21], OBSERVED[21].cid], [1, KEYS[24], OBSERVED[24].cid]]);
  });

  test("sender work: one file each, both encodings compared, one grant asked and matched, released only after", () => {
    const w = generated().sender.work;
    // Compared: the binary record from each preparation, then the member back from each representation.
    assert.deepEqual({ ...w.x, meters: undefined }, {
      files: 1, fileOctets: 41_847, members: 54, prepared: 54, recordOctets: 43_869, jsonOctets: 58_698, compared: 2 * 43_869 + 2 * 41_674,
      asked: 1, matched: 1, released: 54, meters: undefined,
    });
    assert.equal(w.x.meters, 1 + 4 * 54); // File, then two preparations and two carrier checks per member.
    assert.deepEqual([w.y.members, w.y.recordOctets, w.y.jsonOctets, w.y.released], [2, 2 * 343, 2 * 461, 2]);
  });
});

describe("evidence 2: the four prefixes from the actual deliveries", () => {
  test("the mixed stream: 56 deliveries, binary at even arrivals, 51,498 octets at 59a01974…", () => {
    const g = generated();
    assert.deepEqual(g.delivered, STRINGS.delivered);
    assert.deepEqual(g.representations, PLAN.map((s) => s.representation));
  });

  for (const n of [53, 54, 55, 56] as const) {
    test(`${n} arrivals: record and member octets, distinct members, missing keys and the reader's work`, () => {
      const r = generated().prefixes[n]!.recovery;
      const e = PREFIXES[n];
      assert.equal(r.attempts.length, n);
      assert.deepEqual(r.attempts.filter((a) => !a.ok).map((a) => [a.arrival, a.stage, a.reason]), []);
      assert.equal(r.attempts.reduce((s, a) => s + a.octets, 0), e.records);
      assert.equal(r.selected.reduce((s, x) => s + x.octets * x.arrivals.length, 0), e.memberOctets);
      assert.equal(r.selected.length, e.distinct);
      assert.deepEqual(r.missing, e.missing.map((p) => KEYS[p]));
      assert.deepEqual(r.unresolved, []);
      assert.equal(r.closed, true);
      const w = WORK[n];
      assert.deepEqual([r.work.attempts, r.work.accepted, r.work.meters, r.work.insertions, r.work.buckets, r.work.copies, r.work.comparedOctets, r.work.unequal],
        [w.attempts, w.attempts, w.attempts, w.attempts, w.buckets, w.copies, w.copiedOctets, 0]);
      assert.deepEqual([r.work.lookups, r.work.visits, r.work.positions, r.work.excluded], [w.lookups, w.visits, w.positions, 0]);
      if (e.missing.length > 0) {
        // Incomplete: no complete file; only the separately authorized subset, never labelled complete.
        assert.deepEqual([r.ok, r.complete, r.file === null], [false, false, true]);
        assert.deepEqual([unhexOf(r.subset!.hex).length, r.subset!.digest], [SUBSET.octets, SUBSET.digest]);
        assert.equal(r.subset!.order.length, SUBSET.members);
      } else {
        assert.deepEqual([r.ok, r.complete, r.file?.exact, r.file?.digest, r.subset === null], [true, true, true, EXPECTED.digest, true]);
        assert.equal(unhexOf(r.file!.hex).length, EXPECTED.octets);
        // Ordering is counted apart (orderings); encodeFile's own meter copies each member once and the
        // written file once, and hashes the file once.
        assert.deepEqual([r.work.file!.copied, r.work.file!.hashed], [EXPECTED.memberOctets + EXPECTED.octets, EXPECTED.octets]);
      }
    });
  }

  test("each attempt keeps location, revision, key, CID, carriage and unproven inclusion apart from the member", () => {
    const r = generated().prefixes[56]!.recovery;
    r.attempts.forEach((a, i) => {
      const s = PLAN[i]!;
      const m = MEMBERS[s.position]!;
      assert.equal(a.representation, s.representation);
      assert.deepEqual(a.carrier, {
        arrival: i, did: s.did, collection: COLLECTION, key: KEYS[s.position], revision: REVISION[s.did], cid: handCid(handRecord(m)),
        carriage: "data", blobCid: null, inclusion: "unproven", representation: s.representation,
      });
      assert.equal(a.octets, (s.representation === "binary" ? handRecord(m) : handJson(m)).length);
    });
  });

  test("both directions of the links: the file position per arrival and the arrivals per member, from the deliveries", () => {
    const r = generated().prefixes[56]!.recovery;
    const order = r.file!.order;
    // Arrival → its verified key → that key's position in the recovered file.
    const position = new Map(order.map((o, p) => [o.key, p]));
    const perArrival = r.attempts.map((a) => position.get(a.carrier!.key)!);
    assert.deepEqual(perArrival, PLAN.map((s) => s.position));
    assert.deepEqual(sized(Uint8Array.from(perArrival)), STRINGS.perArrival);
    // Member in file order → count, then its arrivals ascending.
    const perMember = order.flatMap((o) => [o.arrivals.length, ...o.arrivals]);
    assert.deepEqual(perMember, perMemberStream(PLAN));
    assert.deepEqual(sized(Uint8Array.from(perMember)), STRINGS.perMember);
    assert.deepEqual([order[21]!.arrivals, order[24]!.arrivals, order[50]!.arrivals], [[0x36, 0x37], [0x1d, 0x35], [3]]);
    assert.deepEqual(order.map((o) => o.key), KEYS);
  });

  test("21 and 24: every location and which arrived first", () => {
    const at = (n: number, p: number) => generated().prefixes[n]!.recovery.selected.find((s) => s.key === KEYS[p]);
    assert.deepEqual([at(55, 21)!.arrivals, at(55, 21)!.dids], [[54], [Y]]);
    assert.deepEqual([at(56, 21)!.arrivals, at(56, 21)!.dids], [[54, 55], [Y, X]]);
    assert.deepEqual([at(54, 24)!.arrivals, at(54, 24)!.dids], [[29, 53], [X, Y]]);
    assert.equal(at(54, 21), undefined);
    // Arrivals by hand from the plan.
    assert.deepEqual(arrivalsOf(PLAN)[21], [54, 55]);
    assert.deepEqual(arrivalsOf(PLAN)[24], [29, 53]);
  });

  test("X alone: 21 is missing at 55 (Y's copy excluded, not uninspected) and recovered at 56", () => {
    const g = generated();
    const a = g.xOnly55.recovery;
    assert.deepEqual([a.ok, a.complete, a.missing, a.work.accepted, a.work.excluded], [false, false, [KEYS[21]], 55, 2]);
    const b = g.xOnly56.recovery;
    assert.deepEqual([b.ok, b.file!.digest, b.work.accepted, b.work.excluded], [true, EXPECTED.digest, 56, 2]);
    assert.deepEqual(b.selected.find((s) => s.key === KEYS[21])!.arrivals, [55]);
    assert.deepEqual(b.selected.find((s) => s.key === KEYS[24])!.arrivals, [29]);
  });

  test("after the expectations: the recovered files equal the committed export byte for byte", () => {
    const g = generated();
    for (const n of [55, 56]) assert.ok(g.prefixes[n]!.recovery.file!.hex === hexOf(COMMITTED), `${n}`);
    assert.ok(g.xOnly56.recovery.file!.hex === hexOf(COMMITTED));
    // The subset is the committed file without member 21.
    assert.ok(g.prefixes[54]!.recovery.subset!.hex === hexOf(fileOf(MEMBERS.filter((_, i) => i !== AT.archiveObservation))));
  });
});

describe("evidence 4: One's check and the fork at each prefix", () => {
  for (const n of [53, 54] as const) {
    test(`${n}: on the authorized subset One is unverified; a granted fresh run refuses incomplete at instructions[24]; the fork gives status 1`, () => {
      const p = generated().prefixes[n]!;
      const c = p.check!;
      assert.deepEqual([c.status, c.stage], [1, "verification"]);
      assert.deepEqual(c.fresh, { kind: "refused", reason: "incomplete", site: [["instructions", 24]], result: [...RESULTS.refusal] });
      assert.deepEqual(c.intake, { deliveries: 1, octets: SUBSET.octets, members: SUBSET.members });
      const f = p.fork!;
      assert.deepEqual([f.status, f.one.status, f.two.kind, f.two.reason, f.two.site, f.two.result, f.comparison], [1, 1, "refused", "incomplete", [["instructions", 24]], [...RESULTS.refusal], null]);
    });
  }

  for (const n of [55, 56] as const) {
    test(`${n}: One verifies; the fork to Two with its own grant; 21 entries, 22 uses, results and the One → Two report`, () => {
      const p = generated().prefixes[n]!;
      const c = p.check!;
      assert.deepEqual([c.status, c.stage, c.fresh.kind], [0, null, "success"]);
      assert.deepEqual(c.lookups, { digests: 64, candidates: 64, questions: 21 });
      const f = p.fork!;
      assert.deepEqual([f.status, f.one.status, f.two.kind], [0, 0, "success"]);
      for (const [x, passes] of [[c.explanation!, true], [f.one.explanation!, true], [f.two.explanation!, false]] as const) {
        // Replay §11 pins the complete columns. Check each boundary across the fork too.
        assert.equal(x.questions.length, 21);
        assert.equal(x.responses.length, 21);
        assert.deepEqual(x.questions, c.explanation!.questions);
        assert.deepEqual(x.responses, c.explanation!.responses);
        assert.deepEqual(sized(concat(x.questions.map(unhexOf))), [2_103, "4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2"]);
        assert.deepEqual(sized(concat(x.responses.map(unhexOf))), [5_032, "2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610"]);
        assert.deepEqual(x.uses, USES);
        assert.equal(x.count, "1");
        assert.equal(x.enough, passes);
        // Both keep a at 25 and the threshold; only One emits past 28.
        assert.deepEqual(x.results[25], [1]);
        // File positions 27 and 28 are mappings a and b. The last bit is membership at 29.
        assert.deepEqual([...x.kept].sort(), [[KEYS[27], true, passes], [KEYS[28], false, false]].sort());
      }
      assert.deepEqual([c.explanation!.answer, c.explanation!.candidates], [[...RESULTS.oneAnswer], [...RESULTS.oneCandidates]]);
      assert.deepEqual([f.oneAnswer, f.oneCandidates, f.two.answer, f.two.result], [[...RESULTS.oneAnswer], [...RESULTS.oneCandidates], [...RESULTS.twoAnswer], [...RESULTS.twoCandidates]]);
      assert.deepEqual(f.comparison, {
        bytes: [...RESULTS.oneToTwo], outcome: "changes", verification: "verified", checked: true,
        changes: [["addedVerdicts", 0], ["removedVerdicts", 1], ["addedSupport", 0], ["removedSupport", 0], ["unmatchedBefore", 0], ["unmatchedAfter", 0]],
      });
      assert.equal(f.firstDifference, 28);
    });

    test(`${n}: entries 4, 12 and 18–20 traced from both explanations to members, proof inputs and deliveries`, () => {
      const p = generated().prefixes[n]!;
      const r = p.recovery;
      const arrivals = (pos: number) => r.file!.order[pos]!.arrivals;
      for (const x of [p.check!.explanation!, p.fork!.one.explanation!, p.fork!.two.explanation!]) {
        assert.deepEqual(x.trace, TRACE);
        const positions = x.trace.flatMap((t) => [
          ...t.observation, ...t.observationProofs, ...t.receipts[0]!.at, ...t.receipts[0]!.proofs,
        ]);
        assert.deepEqual(sized(Uint8Array.from(positions)), [84, "76489d78c275fe53d790c22a491751756fa1e101e099a1ae24f507ef6d6f1d83"]);
      }
      // The deliveries behind those members (by hand from the plan).
      assert.deepEqual(arrivals(21), arrivalsOf(PLAN, n)[21]);
      assert.deepEqual([arrivals(44), arrivals(24), arrivals(47), arrivals(50)], [[9], [29, 53], [6], [3]]);
      assert.deepEqual([arrivals(11), arrivals(18), arrivals(16), arrivals(34), arrivals(41), arrivals(39)], [[41], [34], [36], [19], [12], [14]]);
      // Proof inputs: the Ref each named evaluation proof covers and its signer.
      const auth = p.check!.signers!.authentications;
      for (const t of TRACE) {
        const receipt = t.receipts[0]!;
        assert.deepEqual(auth[t.observationProofs[0]!], [KEYS[t.observation[0]!], KEY_J]);
        assert.deepEqual(auth[receipt.proofs[0]!], [KEYS[receipt.at[0]!], KEY_K]);
      }
      assert.deepEqual([auth[14], auth[40], auth[13], auth[22]], [[KEYS[21], KEY_J], [KEYS[44], KEY_K], [KEYS[24], KEY_J], [KEYS[47], KEY_K]]);
    });
  }

  test("the same signers at 55, at 56 and from X alone: 42 evaluation proofs, 21 J and 21 K; neither delivery of 21 adds one", () => {
    const g = generated();
    const s = [g.prefixes[55]!.check!.signers!, g.prefixes[56]!.check!.signers!, g.xOnly56.check!.signers!];
    assert.deepEqual(s[1], s[0]);
    assert.deepEqual(s[2], s[0]);
    const a = s[0]!;
    assert.equal(a.authentications.length, 42);
    assert.deepEqual([a.authentications.filter(([, k]) => k === KEY_J).length, a.authentications.filter(([, k]) => k === KEY_K).length], [21, 21]);
    assert.deepEqual([a.roster, a.publication, a.report, a.mappings], [KEY_J, KEY_J, KEY_K, [KEY_J, KEY_J]]);
    assert.equal(g.xOnly56.check!.status, 0);
    // Neither DID is a signer label: the records carry no key.
    assert.ok(![X, Y].some((d) => a.authentications.some(([, k]) => k === d)));
  });
});
