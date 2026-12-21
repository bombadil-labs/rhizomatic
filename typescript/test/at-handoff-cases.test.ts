// Slice 4.26 (docs/alg2/4-26-at-handoff.md), evidence 1–4 variations in process. One is generated
// afresh from the 4.24 fixture with every disclosure granted (as in ./export-recipient.test.ts); the
// committed withdrawal.cbor is never an input here. Each case starts again from the plan of
// at-records §8 and changes one thing. Every expected outcome is in ./at-handoff-fixture.ts (D1–D10)
// or derived inline from the vectors; none is taken from a witness run.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { encodeFile, readFile } from "../src/file.ts";
import { evaluationAuthentications, replayItemBytes } from "../src/replay.ts";
import { T, TWO } from "../trials/handoff/choices.ts";
import {
  arrivalsOf, B, B_MEMBER, CHANGES, digestOf, doubledJson, ENLARGED, EXPECTED, generation3, handCid, handRecord, hexOf, KEYS, PLAN,
  perMemberStream, REVERSED, reversedJson, STRINGS, SUBSET, unhexOf, X, Y, COLLECTION, REVISION, type Change,
} from "./at-handoff-fixture.ts";
import { type Delivery, GuardError, intake, KeyIndex, ReaderWork, recover } from "./at-handoff-reader.ts";
import { fileDigest, keysIn, send, SenderWork } from "./at-handoff-sender.ts";
import {
  checkRecovered, contextOf, deliveryOf, forkRecovered, forkSummary, grantsFor, publish, receive, streamOf, withFresh, yFileOf,
} from "./at-handoff-trial.ts";
import { exportAll, succeed } from "./export-fixture.ts";

const sized = (b: Uint8Array): [number, string] => [b.length, digestOf(b)];
const ONE = (() => {
  const x = exportAll(succeed("withdraw").record);
  assert.ok(x.r.ok);
  return new Uint8Array(x.r.bytes);
})();
const MEMBERS = (() => {
  const r = readFile(ONE);
  assert.ok(r.ok);
  return r.members;
})();
const PUBLISHED = publish(ONE);
const STREAM = streamOf(PUBLISHED, PLAN, ONE);
const EXPECTED_DIGEST = unhexOf(EXPECTED.digest);
const CHOICE = { keys: KEYS, permitted: [X, Y], expected: EXPECTED_DIGEST };
const K21 = KEYS[21]!;
const K24 = KEYS[24]!;

describe("evidence 1: separate grants per DID, checked before any release", () => {
  test("deny 21 at X with the file disclosed: X releases nothing; Y's separate selection still works", () => {
    const grants = grantsFor(ONE, yFileOf(ONE)).map((g) => (g.did === X ? { ...g, keys: g.keys.filter((k) => k !== K21) } : g));
    const p = publish(ONE, grants);
    // Compact projections only: a failing diff of whole records would be slow to print.
    assert.deepEqual([p.x.ok, p.x.records.length, p.x.ok ? null : p.x.stage], [false, 0, "grant"]);
    // Every member was checked before the grant was asked; none released.
    assert.deepEqual([p.work.x.prepared, p.work.x.asked, p.work.x.matched, p.work.x.released], [54, 1, 0, 0]);
    assert.ok(p.y.ok);
    assert.deepEqual(p.y.records.map((r) => r.key), [K21, K24]);
  });

  test("a grant is for one DID and one exact file: X's grant gives Y nothing, Y's gives X nothing", () => {
    const [gx, gy] = grantsFor(ONE, yFileOf(ONE));
    const onlyX = publish(ONE, [gx!]);
    assert.deepEqual([onlyX.x.ok, onlyX.y.ok, onlyX.y.records.length, onlyX.work.y.released], [true, false, 0, 0]);
    const onlyY = publish(ONE, [gy!]);
    assert.deepEqual([onlyY.x.ok, onlyY.y.ok, onlyY.work.x.released], [false, true, 0]);
    // X's grant relabelled for Y still names X's file: no release at Y.
    const relabelled = publish(ONE, [{ ...gx!, did: Y }]);
    assert.deepEqual([relabelled.x.ok, relabelled.y.ok], [false, false]);
  });

  test("one field of the grant changes while the other two and the key count stay fixed", () => {
    const grant = grantsFor(ONE, yFileOf(ONE))[0]!;
    const pub = { did: X, collection: COLLECTION, revision: REVISION[X]! };
    for (const change of [
      { did: Y },
      { file: fileDigest(yFileOf(ONE)) },
      { keys: [...grant.keys.slice(0, -1), grant.keys[0]!] },
      { keys: [...grant.keys].reverse() },
      { keys: new Array<string>(grant.keys.length) },
    ]) {
      const w = new SenderWork();
      const s = send(ONE, pub, [{ ...grant, ...change }], w);
      assert.deepEqual([s.ok, s.ok ? null : s.stage, s.records.length], [false, "grant", 0], Object.keys(change)[0]);
      assert.deepEqual([w.prepared, w.asked, w.matched, w.released], [54, 1, 0, 0]);
    }
  });

  test("B in a separate selection: one 138-octet blob record with B's raw CID and descriptor", () => {
    const file = encodeFile([B_MEMBER]).bytes;
    const w = new SenderWork();
    const s = send(file, { did: X, collection: COLLECTION, revision: REVISION[X]! }, [{ did: X, file: fileDigest(file), keys: keysIn(file) }], w);
    assert.ok(s.ok);
    const r = s.records[0]!;
    assert.deepEqual([B_MEMBER.length, r.key, r.record.length, r.cid, r.carriage, r.blob!.cid, r.blob!.bytes.length], [B.octets, B.key, B.record, B.cid, "blob", B.raw, B.octets]);
    assert.equal(w.compared, 2 * B.record + 2 * B.octets + 2 * B.octets);
    const h = hexOf(r.record);
    assert.ok(h.includes(B.link + "20" + B.key), "the link: d8 2a 58 25 00 01 55 12 20 and B's digest");
    assert.ok(h.includes(hexOf(new TextEncoder().encode("size")) + B.size), "size 19 8001");
  });

  test("the sender's bounds, each crossed by one: file octets before reading, members after; nothing prepared or released", () => {
    const g = grantsFor(ONE, yFileOf(ONE));
    const pub = { did: X, collection: COLLECTION, revision: REVISION[X]! };
    const w1 = new SenderWork();
    const a = send(ONE, pub, g, w1, { octets: EXPECTED.octets - 1, members: 64 });
    assert.deepEqual([a.ok, a.ok ? null : a.stage, w1.files, w1.prepared, w1.released], [false, "limits", 0, 0, 0]);
    const w2 = new SenderWork();
    const b = send(ONE, pub, g, w2, { octets: 262_144, members: 53 });
    assert.deepEqual([b.ok, b.ok ? null : b.stage, w2.files, w2.prepared, w2.released], [false, "limits", 1, 0, 0]);
    // At the bounds exactly: released.
    assert.ok(send(ONE, pub, g, new SenderWork(), { octets: EXPECTED.octets, members: 54 }).ok);
  });

  test("the envelope itself is never wrapped: no released key is the file digest", () => {
    assert.ok(PUBLISHED.x.ok);
    assert.ok(!PUBLISHED.x.records.some((r) => r.key === fileDigest(ONE)));
  });
});

describe("evidence 2: other orders, other permissions, other keys", () => {
  test("subset permission on a complete selection writes only the complete file", () => {
    const r = receive(STREAM, { ...CHOICE, subset: true });
    assert.ok(r.ok);
    assert.equal(r.recovery!.subset === null, true);
    assert.equal(r.work.file!.hashed, EXPECTED.octets);
    assert.ok(r.work.orderings > 0);
    // Each accepted delivery hashes at least its binary record for the CID.
    assert.equal(new Set(r.work.meters).size, STREAM.length);
    r.work.meters.forEach((meter, i) => assert.ok(meter.hashed >= handRecord(MEMBERS[PLAN[i]!.position]!).length));
  });

  test("reversed key choices recover the same bytes and the same arrivals per member", () => {
    const a = receive(STREAM, CHOICE);
    const b = receive(STREAM, { ...CHOICE, keys: [...KEYS].reverse() });
    assert.deepEqual([a.ok, b.ok], [true, true]);
    assert.equal(digestOf(b.recovery!.file!.bytes), digestOf(a.recovery!.file!.bytes));
    assert.deepEqual(b.recovery!.file!.order, a.recovery!.file!.order);
  });

  test("reversed arrivals, each delivery in its own representation: the same file, both streams reversed", () => {
    const reversed = [...STREAM].reverse();
    assert.deepEqual(reversed.map((d) => d.representation), REVERSED.map((s) => s.representation));
    const r = receive(reversed, CHOICE);
    assert.ok(r.ok);
    assert.equal(digestOf(r.recovery!.file!.bytes), digestOf(receive(STREAM, CHOICE).recovery!.file!.bytes));
    const order = r.recovery!.file!.order;
    const position = new Map(order.map((o, p) => [o.key, p]));
    assert.deepEqual(r.attempts.map((a) => position.get(a.carrier!.key)), REVERSED.map((s) => s.position));
    assert.deepEqual(order.flatMap((o) => [o.arrivals.length, ...o.arrivals]), perMemberStream(REVERSED));
    // X's 21 now arrives first (0), then Y's (1); 24 from Y at 2, from X at 26.
    assert.deepEqual([order[21]!.arrivals, order[24]!.arrivals], [[0, 1], [2, 26]]);
  });

  test("deny Y, then allow it: at 55 the recovery waits for X; at 56 X alone suffices; Y is still inspected", () => {
    const deny = (n: number) => receive(STREAM.slice(0, n), { ...CHOICE, permitted: [X] });
    const allow = (n: number) => receive(STREAM.slice(0, n), CHOICE);
    assert.deepEqual([deny(55).ok, deny(55).recovery!.missing, deny(55).work.accepted], [false, [K21], 55]);
    assert.deepEqual([allow(55).ok, hexOf(allow(55).recovery!.file!.digest)], [true, EXPECTED.digest]);
    assert.deepEqual([deny(56).ok, hexOf(deny(56).recovery!.file!.digest)], [true, EXPECTED.digest]);
    assert.deepEqual(deny(56).recovery!.selected.find((s) => s.key === K21)!.dids, [X]);
    // No location permitted: everything missing, nothing written.
    const none = receive(STREAM, { ...CHOICE, permitted: [] });
    assert.deepEqual([none.recovery!.missing.length, none.recovery!.file === null, none.work.accepted], [54, true, 56]);
  });

  test("21 removed from the key list, all arrivals kept: only the 53-key subset, which fails the exact file check", () => {
    const r = receive(STREAM, { ...CHOICE, keys: KEYS.filter((k) => k !== K21) });
    const x = r.recovery!;
    assert.deepEqual([r.ok, x.complete, x.file!.exact, x.missing, sized(x.file!.bytes)], [false, true, false, [], [SUBSET.octets, SUBSET.digest]]);
    assert.ok(!x.selected.some((s) => s.key === K21));
    assert.equal(r.work.lookups, 53);
  });

  test("a wrong expected digest for the complete set: every record passes, the exact file check fails", () => {
    const wrong = new Uint8Array(EXPECTED_DIGEST);
    wrong[0] = wrong[0]! ^ 1;
    const r = receive(STREAM, { ...CHOICE, expected: wrong });
    assert.ok(r.attempts.every((a) => a.ok));
    assert.deepEqual([r.ok, r.recovery!.complete, r.recovery!.file!.exact, hexOf(r.recovery!.file!.digest)], [false, true, false, EXPECTED.digest]);
  });
});

/** The plan's deliveries with arrival 54 changed; arrival 55 (X's valid 21) kept. */
function changed(change: Change): Delivery[] {
  const out = STREAM.map((d) => ({ ...d }));
  const y21 = STREAM[54]!;
  const y24 = STREAM[53]!; // Y's 24, delivered in JSON: rebuild its binary record by hand.
  const rec24 = handRecord(MEMBERS[24]!);
  const m21 = MEMBERS[21]!;
  const at = (d: Partial<Delivery>): Delivery => ({ ...y21, ...d });
  switch (change) {
    case "24 at 21's CID": out[54] = at({ record: rec24 }); break;
    case "24 at 24's CID": out[54] = at({ record: rec24, cid: y24.cid }); break;
    case "24 own": out[54] = at({ record: rec24, key: K24, cid: y24.cid }); break;
    case "21 reversed JSON": out[54] = at({ representation: "json", record: reversedJson(m21) }); break;
    case "21 doubled data": out[54] = at({ representation: "json", record: doubledJson(m21) }); break;
    case "21 generation 3": {
      const g = generation3(m21);
      const record = handRecord(g);
      out[54] = at({ record, key: digestOf(g), cid: handCid(record) });
      break;
    }
  }
  return out;
}

describe("evidence 3: one changed delivery at arrival 54", () => {
  for (const row of CHANGES) {
    test(`${row.change}: ${row.outcome.ok ? "accepted" : `${row.outcome.reason} at the ${row.outcome.stage}`}; earlier successes kept; arrival 55 recovers 21`, () => {
      const stream = changed(row.change);
      assert.equal(stream[54]!.representation, row.representation);
      const at55 = receive(stream.slice(0, 55), CHOICE);
      assert.equal(at55.attempts.length, 55, at55.reason);
      const a = at55.attempts[54]!;
      assert.deepEqual({ ok: a.ok, stage: a.stage, reason: a.reason }, row.outcome);
      assert.ok(at55.attempts.slice(0, 54).every((x) => x.ok));
      // Only the equivalent JSON supplies 21 at 54.
      const recovers = row.change === "21 reversed JSON";
      assert.deepEqual([at55.ok, at55.recovery!.missing], [recovers, recovers ? [] : [K21]]);
      if (row.change === "24 own") assert.deepEqual(at55.recovery!.selected.find((s) => s.key === K24)!.arrivals, [29, 53, 54]);
      // The later valid arrival recovers 21 in every case; the change stays recorded.
      const at56 = receive(stream, CHOICE);
      assert.deepEqual([at56.ok, hexOf(at56.recovery!.file!.digest)], [true, EXPECTED.digest]);
      assert.deepEqual({ ok: at56.attempts[54]!.ok, stage: at56.attempts[54]!.stage, reason: at56.attempts[54]!.reason }, row.outcome);
      assert.deepEqual(at56.recovery!.selected.find((s) => s.key === K21)!.arrivals, recovers ? [54, 55] : [55]);
    });
  }

  test("generation 3: the candidate is kept at its new key; selecting that key leaves it unresolved with its refusal and writes no file", () => {
    const stream = changed("21 generation 3");
    const g = digestOf(generation3(MEMBERS[21]!));
    const r = receive(stream, CHOICE);
    assert.deepEqual([r.attempts[54]!.carrier!.key, r.work.memberRefused, r.work.buckets], [g, 1, 55]);
    // The original 54-key selection never visits that bucket and recovers One at arrival 55.
    assert.deepEqual([r.ok, r.work.lookups, r.work.visits], [true, 54, 54]);
    const more = receive(stream, { ...CHOICE, keys: [...KEYS, g] });
    const x = more.recovery!;
    assert.deepEqual([more.ok, x.complete, x.file === null, x.missing], [false, false, true, []]);
    assert.deepEqual(x.unresolved, [{ key: g, reason: "refused", refusals: ["unsupported"], candidates: 1 }]);
    // Neither supplies 21: at 55 arrivals the enlarged selection lacks 21 as well.
    const early = receive(stream.slice(0, 55), { ...CHOICE, keys: [...KEYS, g] });
    assert.deepEqual([early.recovery!.missing, early.recovery!.unresolved.length], [[K21], 1]);
  });

  test("the pin for 24 at entry 4 defeats verification of the intact report although every record passes", () => {
    const r = receive(STREAM, CHOICE);
    assert.ok(r.attempts.every((a) => a.ok) && r.ok);
    const context = contextOf();
    const rows = JSON.parse(Buffer.from(context.pins).toString("utf8")) as [string, string, string][];
    const swapped = rows.map((x, i) => (i === 4 ? [x[0], x[1], rows[12]![2]] : x));
    const report = checkRecovered(r.recovery!.file!.bytes, T, { ...context, pins: new Uint8Array(Buffer.from(JSON.stringify(swapped))) });
    assert.deepEqual([report.status, report.ended?.stage], [1, "verification"]);
    assert.equal(checkRecovered(r.recovery!.file!.bytes, T, { ...context, pins: new Uint8Array(Buffer.from(JSON.stringify(rows))) }).status, 0);
  });
});

describe("evidence 3: one more selected key, B, after arrival 55", () => {
  const bFile = encodeFile([B_MEMBER]).bytes;
  const sent = send(bFile, { did: X, collection: COLLECTION, revision: REVISION[X]! }, [{ did: X, file: fileDigest(bFile), keys: keysIn(bFile) }], new SenderWork());
  assert.ok(sent.ok);
  const bDelivery = deliveryOf(sent.records[0]!, sent, "binary");
  test("intake measures and copies the same record and blob from a single read", () => {
    // A second read would put the batch one octet over its limit. Try each field separately.
    const limits = { deliveries: 1, keys: 1, octets: B.record + B.octets };
    for (const field of ["record", "blob"] as const) {
      let reads = 0;
      const original = bDelivery[field]!;
      const d = Object.defineProperty({ ...bDelivery }, field, {
        get: () => ++reads === 1 ? original : new Uint8Array(original.length + 1),
      });
      const work = new ReaderWork();
      const r = intake([d], work, limits);
      assert.equal(reads, 1, field);
      assert.ok(r.ok);
      assert.deepEqual([work.attempts, work.accepted, work.octets], [1, 1, limits.octets]);
    }
  });

  test("a shadowed byte length cannot hide a record or blob over the batch limit", () => {
    const limits = { deliveries: 1, keys: 1, octets: B.record + B.octets - 1 };
    for (const field of ["record", "blob"] as const) {
      const bytes = new Uint8Array(bDelivery[field]!);
      Object.defineProperty(bytes, "length", { value: bytes.length - 1 });
      const work = new ReaderWork();
      const r = intake([{ ...bDelivery, [field]: bytes }], work, limits);
      assert.deepEqual([r.ok, work.attempts], [false, 0], field);
    }
  });

  test("blob octets count before the first intake attempt", () => {
    const choice = { ...CHOICE, keys: [B.key], expected: unhexOf(fileDigest(bFile)) };
    const limits = { deliveries: 1, keys: 1, octets: B.record + B.octets };
    const fit = receive([bDelivery], choice, limits);
    assert.deepEqual([fit.ok, fit.work.attempts, fit.work.octets], [true, 1, limits.octets]);
    const stop = receive([bDelivery], choice, { ...limits, octets: limits.octets - 1 });
    assert.deepEqual([stop.ok, stop.work.attempts, stop.recovery === null], [false, 0, true]);
  });

  const enlarged = { ...CHOICE, keys: [...KEYS, B.key], expected: unhexOf(ENLARGED.digest) };
  const cases = [
    ["no blob", { ...bDelivery, blob: undefined }, "blob-unavailable"],
    ["a truncated blob", { ...bDelivery, blob: B_MEMBER.subarray(0, B.octets - 1) }, "blob-mismatch"],
    ["the exact blob", bDelivery, null],
  ] as const;
  for (const [name, d, refusal] of cases) {
    test(`${name}: ${refusal ?? "B supplied at file position zero"}; the original 54 still recover One`, () => {
      const stream = [...STREAM, d as Delivery];
      const one = receive(stream, CHOICE);
      assert.deepEqual([one.ok, hexOf(one.recovery!.file!.digest)], [true, EXPECTED.digest]);
      const r = receive(stream, enlarged);
      const a = r.attempts[56]!;
      if (refusal !== null) {
        assert.deepEqual([a.ok, a.stage, a.reason], [false, "carrier", refusal]);
        assert.deepEqual([r.ok, r.recovery!.complete, r.recovery!.missing, r.recovery!.file === null], [false, false, [B.key], true]);
      } else {
        assert.deepEqual([a.ok, a.carrier!.carriage, a.carrier!.blobCid], [true, "blob", B.raw]);
        const f = r.recovery!.file!;
        assert.deepEqual([r.ok, f.exact, sized(f.bytes)], [true, true, [ENLARGED.octets, ENLARGED.digest]]);
        assert.deepEqual([f.order[0]!.key, f.order[0]!.arrivals, f.order.length], [B.key, [56], ENLARGED.members]);
        // 55 members: array head 98 37, then B's Bstr head 59 8001.
        assert.equal(hexOf(f.bytes.subarray(28, 33)), "9837598001");
      }
    });
  }
});

describe("the index boundary: unequal bytes at one key, in both orders", () => {
  const loc = (arrival: number) => ({
    arrival, did: X, collection: COLLECTION, key: "00".repeat(32), revision: null, cid: "synthetic", carriage: "data" as const, blobCid: null,
    inclusion: "unproven" as const, representation: "binary" as const,
  });
  const p = Uint8Array.of(1, 2, 3);
  const q = Uint8Array.of(1, 2, 4);
  for (const [name, first, second] of [["p then q", p, q], ["q then p", q, p]] as const) {
    test(`${name}: both kept, no winner; the key is unresolved and no file is written; an equal copy only adds a location`, () => {
      const work = new ReaderWork();
      const index = new KeyIndex(work);
      const key = "00".repeat(32);
      index.insert(key, first, null, "synthetic", loc(0));
      index.insert(key, second, null, "synthetic", loc(1));
      index.insert(key, new Uint8Array(first), null, "synthetic", loc(2));
      // The second insertion compares 3 octets with the first; the copy matches the first candidate at once: 3 more.
      assert.deepEqual([work.buckets, work.unequal, work.copies, work.comparedOctets], [1, 1, 1, 3 + 3]);
      const r = recover(index, { keys: [key], permitted: [X], expected: new Uint8Array(32) }, work);
      assert.deepEqual([r.complete, r.file === null, r.selected.length], [false, true, 0]);
      assert.deepEqual(r.unresolved, [{ key, reason: "unequal-candidates", refusals: [null, null], candidates: 2 }]);
    });
  }
});

describe("bounds and the guard", () => {
  test("the reader's bounds, each crossed by one, refuse before intake with no attempt", () => {
    const total = STREAM.reduce((s, d) => s + d.record.length, 0);
    assert.equal(total, STRINGS.delivered[0]);
    const limits = { deliveries: 64, octets: 262_144, keys: 64 };
    for (const [l, ok] of [[{ ...limits, deliveries: 55 }, false], [{ ...limits, deliveries: 56 }, true], [{ ...limits, octets: total - 1 }, false], [{ ...limits, octets: total }, true]] as const) {
      const r = receive(STREAM, CHOICE, l);
      assert.equal(r.ok, ok, JSON.stringify(l));
      if (!ok) assert.deepEqual([r.attempts.length, r.recovery === null, r.work.attempts, r.work.meters.length], [0, true, 0, 0]);
    }
    const k = receive(STREAM, CHOICE, { ...limits, keys: 53 });
    assert.deepEqual([k.ok, k.recovery!.file === null, k.recovery!.selected.length, k.work.lookups], [false, true, 0, 0]);
    assert.equal(receive(STREAM, CHOICE, { ...limits, keys: 54 }).ok, true);
  });

  test("a requested key with no bucket also permits just one lookup", () => {
    const work = new ReaderWork();
    const index = new KeyIndex(work);
    index.seal([K21]);
    assert.deepEqual(index.lookup(K21), []);
    assert.throws(() => index.lookup(K21), /a second visit/);
    assert.deepEqual([work.lookups, work.visits], [1, 0]);
  });

  test("sealed lookups never enumerate the bucket map, even to compare keys alone", () => {
    const work = new ReaderWork();
    const r = intake(STREAM.slice(0, 3), work);
    assert.ok(r.ok);
    const keys = [KEYS[51]!, K21, KEYS[52]!, KEYS[53]!];
    r.index.seal(keys);
    // Trap the standard traversal paths only during synchronous lookups. This also
    // sees a key scan that touches no candidates and updates no work counter.
    const stop = (): never => { throw new GuardError("map traversal during lookup"); };
    // Save the symbol descriptor too. Node 24's mock.restoreAll left its proxy installed.
    const methods = [Symbol.iterator, "entries", "keys", "values", "forEach"];
    const saved = methods.map((k) => [k, Object.getOwnPropertyDescriptor(Map.prototype, k)!] as const);
    let counts: number[];
    try {
      for (const k of methods) Object.defineProperty(Map.prototype, k, { value: stop });
      assert.throws(() => [...new Map()], GuardError);
      counts = keys.map((k) => r.index.lookup(k).length);
    } finally {
      for (const [k, descriptor] of saved) Object.defineProperty(Map.prototype, k, descriptor);
    }
    for (const [k, descriptor] of saved) assert.equal(Reflect.get(Map.prototype, k), descriptor.value);
    assert.deepEqual(counts, [1, 0, 1, 1]);
    assert.deepEqual([work.lookups, work.visits], [4, 3]);
  });

  test("after indexing the delivery list is closed and only the selection's buckets can be visited", () => {
    const work = new ReaderWork();
    const r = intake(STREAM.slice(0, 3), work);
    assert.ok(r.ok);
    assert.throws(() => r.deliveries.list, GuardError);
    assert.equal(r.index.sealed, false);
    assert.throws(() => r.index.lookup(KEYS[53]!), GuardError);
    recover(r.index, { keys: [KEYS[53]!], permitted: [X], expected: new Uint8Array(32) }, work);
    // An unrelated key that is indexed (52) and one never delivered (0): both refused by the guard.
    assert.throws(() => r.index.lookup(KEYS[52]!), GuardError);
    assert.throws(() => r.index.lookup(KEYS[0]!), GuardError);
    assert.throws(() => r.index.visit(KEYS[52]!), GuardError);
    // The selected bucket was visited once by its lookup; a second visit or lookup is refused.
    assert.throws(() => r.index.visit(KEYS[53]!), /a second visit/);
    assert.throws(() => r.index.lookup(KEYS[53]!), /a second visit/);
    assert.throws(() => r.index.insert(KEYS[52]!, Uint8Array.of(1), null, null, r.attempts[1]!.carrier!), GuardError);
    // The guard does not depend on the counters: they are unchanged by the refused visits.
    assert.deepEqual([work.lookups, work.visits], [1, 1]);
  });
});

describe("evidence 4: grants, not carriage, authorize Two", () => {
  const exact = receive(STREAM, CHOICE).recovery!.file!.bytes;

  test("Two denied: One verifies, Two is never entered, no comparison", () => {
    const f = forkSummary(forkRecovered(exact, TWO));
    assert.deepEqual([f.status, f.one.status, f.two.kind, f.comparison], [1, 0, "not-authorized", null]);
  });

  test("on the subset, a fresh run of One needs its own grant: without it, no run", () => {
    const subset = receive(STREAM.slice(0, 54), { ...CHOICE, subset: true }).recovery!.subset!.bytes;
    assert.deepEqual(sized(subset), [SUBSET.octets, SUBSET.digest]);
    const a = checkRecovered(subset);
    assert.deepEqual([a.status, a.fresh.kind], [1, "not-authorized"]);
    const b = checkRecovered(subset, withFresh());
    assert.deepEqual([b.status, b.fresh.kind], [1, "refused"]);
  });

  test("One's evaluation holds the same 42 proofs whether 21 came from Y or X", () => {
    const fromY = checkRecovered(receive(STREAM.slice(0, 55), CHOICE).recovery!.file!.bytes);
    const fromX = checkRecovered(receive(STREAM, { ...CHOICE, permitted: [X] }).recovery!.file!.bytes);
    assert.equal(evaluationAuthentications(fromY.items!.evaluation), 42);
    assert.equal(evaluationAuthentications(fromX.items!.evaluation), 42);
    assert.deepEqual(arrivalsOf(PLAN, 56, [X])[21], [55]);
    assert.deepEqual([fromY.status, fromX.status], [0, 0]);
    assert.equal(hexOf(replayItemBytes(fromY.items!.replay)), hexOf(replayItemBytes(fromX.items!.replay)));
  });
});

describe("what the reader can reach", () => {
  test("the reader module imports only public witness modules and Node built-ins: no sender, fixture, key, route or store", () => {
    const source = readFileSync(new URL("./at-handoff-reader.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ["../src/at.ts", "../src/at-json.ts", "../src/file.ts", "node:crypto"]);
  });
});
