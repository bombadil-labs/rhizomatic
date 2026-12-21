// Slice 2.2 (docs/alg2/2-2-at-binary.md): one member per binary AT record, spec/alg2/17-at-records.md.
//
// Records are assembled here by hand from the literal layouts of 17 §2 and vectors/alg2/at-records.md.
// Keys, record CIDs, raw CIDs, octet counts and file digests are transcribed from those vectors.
// Where a vector gives a recipe instead of an identifier (a structural change, a chapter 16
// member, the 2.1 bodies), this file derives it with node:crypto and its own base32 below,
// never with the witness. The binary form only: the AT JSON cases are out of scope.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/assertion.ts";
import {
  checkCarrier,
  COLLECTION,
  inspectDelivery,
  prepareRecord,
  type Delivery,
} from "../src/at.ts";
import { encodeFile, readFile, receiveClaim, Work } from "../src/file.ts";
import { signAssertion, verifyProof } from "../src/proof.ts";

const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));
const xs = (n: number): Uint8Array => new Uint8Array(n).fill(0x78);
const digest = (bytes: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(bytes).digest());
const key = (bytes: Uint8Array): string => hx(digest(bytes));
const vector = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${path}`, import.meta.url)));

/** Base32 lowercase, no padding, by one big integer: an independent spelling from the witness. */
function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = cat(prefix, digest(bytes));
  let n = BigInt(`0x${hx(octets)}`) << 2n; // 288 bits padded to 290, 58 digits
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}
const recordCid = (record: Uint8Array): string => cidOf("01711220", record);
const rawCid = (member: Uint8Array): string => cidOf("01551220", member);

// 17 §2 layouts, from the literal hex of at-records.md §§1–2.
const TYPE = "65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031";
const DATA = "a2 64 64617461";
const bstrHead = (n: number): string =>
  n < 24 ? (0x40 + n).toString(16) : n < 0x100 ? `58 ${n.toString(16).padStart(2, "0")}` : `59 ${n.toString(16).padStart(4, "0")}`;
const inline = (member: Uint8Array): Uint8Array => cat(DATA, bstrHead(member.length), member, TYPE);
const DESCRIPTOR_TAIL = "65 2474797065 64 626c6f62 68 6d696d6554797065 78 18 6170706c69636174696f6e2f6f637465742d73747265616d";
const blobRecord = (digestHex: string, size: string, link = "d8 2a 58 25 00 01 55 12 20"): Uint8Array =>
  cat(`a2 64 626c6f62 a4 63 726566 ${link}`, digestHex, "64 73697a65", size, DESCRIPTOR_TAIL, TYPE);

const DID = "did:plc:research0000000000000000";
const DID2 = "did:plc:engineering000000000000";
const deliver = (record: Uint8Array, k: string, cid: string, more: Partial<Delivery> = {}): Delivery => ({
  did: DID,
  collection: COLLECTION,
  key: k,
  record,
  cid,
  ...more,
});
const reason = (result: { ok: boolean; reason?: string }): string => (result.ok ? "ok" : result.reason!);

// The claim of vectors/alg2/at-records.md §1.
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
/** RFC 8032 §7.1 test 1: the seed of K. A test identity only. */
const SEED_K = h("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const PROFILE = "69 707265766965772e31";
const HEAD = (generation: string): string =>
  `88 74 7268697a6f6d617469632e617373657274696f6e ${generation} ${PROFILE} 5820 ${K} f6 f6 f6 81 83 6178`;
const A = h(`${HEAD("02")} 82 00 f5 f6`);
const A_KEY = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const A_CID = "bafyreibkvuqtzrbzg2ekuq55vh6c2qj2tbw76vm2x37bwybwqcxec6icuy";
const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 ${PROFILE} 5820 ${K} 5820 ${A_KEY} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
const P_KEY = "a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff";
const P_CID = "bafyreidojqf3wujja6lzgylce6jewavrlbk5vwxphqeb5mvyopsfdv7zku";
const A_RECORD = vector("at/assertion.cbor");
const P_RECORD = vector("at/proof.cbor");
const CLAIM = vector("files/claim.cbor");

// The boundary values of at-records.md §2.
const VALUE = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 02";
const I = cat(VALUE, "79 7fdf", xs(32_735));
const B = cat(VALUE, "79 7fe0", xs(32_736));
const M = cat(VALUE, "7a 007fffdd", xs(8_388_573));
const X = cat(VALUE, "7a 007fffde", xs(8_388_574));
const I_KEY = "eebbadcee75b558d18928809d15e87966b5baf3167acef7d0c853ff01abaa492";
const I_CID = "bafyreicexwdbjeugua37lj3zn6mb6zjleyad2zyowimrpjbdq5gfjyyhoq";
const B_KEY = "ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434";
const B_CID = "bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju";
const B_RAW = "bafkreihoao6pod72oygx6ljbdjln4bpiqc75bbntnuqgwcesm3boo6pegq";
const M_KEY = "7f596035c8278ee3d4ded8e28ad7f66a36c14b2b59f88911c7fc5f5a40e40fa7";
const M_CID = "bafyreidaboitumy2lfy73iqgup24fjdrtslnyfvhwqbuyaxqpynrm2gspi";
const M_RAW = "bafkreid7lfqdlsbhr3r5jxwy4kfnp5tkg3auwk2z7cerdr74l5nebzapu4";
const B_RECORD = vector("at/blob.cbor");
const I_RECORD = cat(DATA, "59 8000", I, TYPE);
const M_RECORD = blobRecord(M_KEY, "1a 00800000");

describe("the published claim: A and P (at-records.md §1)", () => {
  test("the fixtures have the literal data layout", () => {
    assert.deepEqual(A_RECORD, cat(DATA, "58 4e", A, TYPE));
    assert.deepEqual(P_RECORD, cat(DATA, "58 a7", P, TYPE));
    assert.equal(A_RECORD.length, 118);
    assert.equal(P_RECORD.length, 207);
    const claim = readFile(CLAIM);
    assert.ok(claim.ok);
    assert.deepEqual(claim.members, [P, A]);
  });

  for (const [name, member, record, k, cid] of [
    ["A", A, A_RECORD, A_KEY, A_CID],
    ["P", P, P_RECORD, P_KEY, P_CID],
  ] as const) {
    test(`${name}: prepare gives the fixture record, key and CID`, () => {
      const prepared = prepareRecord(member);
      assert.ok(prepared.ok);
      assert.equal(prepared.collection, COLLECTION);
      assert.equal(prepared.key, k);
      assert.deepEqual(prepared.record, record);
      assert.equal(prepared.cid, cid);
      assert.equal(prepared.blob, null);
      assert.equal(prepared.outcome.kind, name === "A" ? "body" : "proof");
    });

    test(`${name}: the fixture record gives back the exact member`, () => {
      const checked = checkCarrier(deliver(record, k, cid, { revision: "3lrev" }));
      assert.ok(checked.ok);
      assert.deepEqual(checked.candidate, member);
      assert.deepEqual(checked.carrier, {
        did: DID,
        collection: COLLECTION,
        key: k,
        revision: "3lrev",
        cid,
        carriage: "data",
        blobCid: null,
        inclusion: "unproven",
      });
      const inspected = inspectDelivery(deliver(record, k, cid));
      assert.ok(inspected.ok);
      assert.deepEqual(inspected.member, member);
      assert.equal(inspected.outcome.kind, name === "A" ? "body" : "proof");
      assert.equal(inspected.carrier.revision, null);
    });
  }

  const received = (...members: Uint8Array[]) => receiveClaim([encodeFile(members).bytes], h(A_KEY));
  const take = (record: Uint8Array, k: string, cid: string, did = DID): Uint8Array => {
    const result = inspectDelivery(deliver(record, k, cid, { did }));
    assert.ok(result.ok);
    return result.member;
  };

  test("P first is pending; with A in one selection, K verifies and the file is claim.cbor", () => {
    const p = take(P_RECORD, P_KEY, P_CID);
    const pending = received(p);
    assert.ok(pending.ok);
    assert.equal(pending.body, null);
    assert.deepEqual(pending.pending, [P]);
    assert.deepEqual(pending.signers, []);
    const a = take(A_RECORD, A_KEY, A_CID);
    const both = received(a, p);
    assert.ok(both.ok);
    assert.deepEqual(both.signers, [h(K)]);
    assert.equal(both.author, true);
    assert.deepEqual(encodeFile([a, p]).bytes, CLAIM);
  });

  test("reversal, retries and a repost from a second DID leave the file and signer set unchanged", () => {
    const first = checkCarrier(deliver(A_RECORD, A_KEY, A_CID));
    const repost = checkCarrier(deliver(A_RECORD, A_KEY, A_CID, { did: DID2 }));
    assert.ok(first.ok && repost.ok);
    assert.notEqual(first.carrier.did, repost.carrier.did);
    assert.equal(first.carrier.cid, repost.carrier.cid);
    assert.deepEqual(first.candidate, repost.candidate);
    const p = take(P_RECORD, P_KEY, P_CID);
    const orders = [
      [repost.candidate, p],
      [p, first.candidate, p, repost.candidate],
    ];
    for (const order of orders) {
      assert.deepEqual(encodeFile(order).bytes, CLAIM);
      const result = received(...order);
      assert.ok(result.ok);
      assert.deepEqual(result.signers, [h(K)]);
    }
  });

  test("A only at the second DID and P only at the first: separate reads find no signer", () => {
    const a = received(take(A_RECORD, A_KEY, A_CID, DID2));
    const p = received(take(P_RECORD, P_KEY, P_CID, DID));
    assert.ok(a.ok && p.ok);
    assert.deepEqual([...a.signers, ...p.signers], []);
    assert.deepEqual(a.verified, []);
    assert.deepEqual(p.pending, [P]);
  });

  test("a flipped signature bit: the shape is accepted, the proof fails against A, a valid P stays", () => {
    const bad = cat(P.subarray(0, P.length - 1), "07");
    const prepared = prepareRecord(bad);
    assert.ok(prepared.ok);
    assert.equal(prepared.outcome.kind, "proof");
    assert.equal(prepared.key, key(bad));
    assert.equal(prepared.cid, recordCid(inline(bad)));
    const shaped = take(inline(bad), key(bad), recordCid(inline(bad)));
    const failed = received(A, shaped);
    assert.ok(failed.ok);
    assert.deepEqual(failed.failed, [bad]);
    assert.deepEqual(failed.signers, []);
    assert.equal(failed.author, false);
    const mixed = received(A, shaped, P);
    assert.ok(mixed.ok);
    assert.deepEqual(mixed.verified, [P]);
    assert.deepEqual(mixed.failed, [bad]);
    assert.equal(mixed.author, true);
  });
});

describe("chapter 16 files, one record per member (at-records.md §1)", () => {
  const cases = [
    { name: "claim", records: 2, octets: 325, file: 278 },
    { name: "filter", records: 5, octets: 700, file: 539 },
    { name: "read", records: 8, octets: 2_335, file: 2_060 },
  ];
  for (const c of cases) {
    test(`${c.name}: ${c.records} records, ${c.octets} record octets, recovered in reverse to ${c.file} octets`, () => {
      const original = vector(`files/${c.name}.cbor`);
      assert.equal(original.length, c.file);
      const read = readFile(original);
      assert.ok(read.ok);
      assert.equal(read.members.length, c.records);
      const records = read.members.map(inline);
      assert.equal(
        records.reduce((sum, record) => sum + record.length, 0),
        c.octets,
      );
      const recovered = [...read.members].reverse().map((member) => {
        const checked = checkCarrier(deliver(inline(member), key(member), recordCid(inline(member))));
        assert.ok(checked.ok);
        assert.deepEqual(checked.candidate, member);
        return checked.candidate;
      });
      assert.deepEqual(encodeFile(recovered).bytes, original);
    });
  }

  test("claim: prepare reproduces both hand-assembled records", () => {
    const read = readFile(CLAIM);
    assert.ok(read.ok);
    for (const member of read.members) {
      const prepared = prepareRecord(member);
      assert.ok(prepared.ok);
      assert.deepEqual(prepared.record, inline(member));
      assert.equal(prepared.cid, recordCid(inline(member)));
    }
  });

  test("read without A: seven records pass alone; A from another DID restores the exact file", () => {
    const original = vector("files/read.cbor");
    const read = readFile(original);
    assert.ok(read.ok);
    const others = read.members.filter((member) => key(member) !== A_KEY);
    assert.equal(others.length, 7);
    const seven = others.map((member) => {
      const checked = checkCarrier(deliver(inline(member), key(member), recordCid(inline(member))));
      assert.ok(checked.ok);
      return checked.candidate;
    });
    assert.notDeepEqual(encodeFile(seven).bytes, original);
    const a = checkCarrier(deliver(A_RECORD, A_KEY, A_CID, { did: DID2 }));
    assert.ok(a.ok);
    assert.deepEqual(encodeFile([...seven, a.candidate]).bytes, original);
  });

  // Superseded by slice 4.21 (docs/alg2/4-21-file-members.md): the program member is checked on
  // its own and accepted. BATCH_P is P of program-bytes.md §1 with the slot section 80 replaced by
  // [["s","batch"]] (ten octets for one), 119 octets. Slice 3.65 (docs/alg2/3-65-census.md) removes
  // its local stop: a batch slot is valid, so that member is now accepted too.
  test("a program member passes the carrier check and its inspection; a batch slot no longer stops (3.65)", () => {
    const read = readFile(vector("files/filter.cbor"));
    assert.ok(read.ok);
    const program = read.members.find((member) => member.length === 110)!;
    const delivery = deliver(inline(program), key(program), recordCid(inline(program)));
    assert.ok(checkCarrier(delivery).ok);
    const inspected = inspectDelivery(delivery);
    assert.ok(inspected.ok && inspected.outcome.kind === "program");
    assert.deepEqual(inspected.member, program);
    const prepared = prepareRecord(program);
    assert.ok(prepared.ok && prepared.outcome.kind === "program");
    const batch = h(hx(program).replace("8182626f6b00808081", "8182626f6b0081826173656261746368" + "8081"));
    assert.equal(batch.length, 119);
    const stop = deliver(inline(batch), key(batch), recordCid(inline(batch)));
    assert.ok(checkCarrier(stop).ok);
    const batchInspected = inspectDelivery(stop);
    assert.ok(batchInspected.ok && batchInspected.outcome.kind === "program");
    assert.deepEqual(batchInspected.member, batch);
    const batchPrepared = prepareRecord(batch);
    assert.ok(batchPrepared.ok && batchPrepared.outcome.kind === "program");
  });
});

describe("inline and blob boundaries (at-records.md §2)", () => {
  test("member lengths and keys", () => {
    assert.deepEqual([I.length, B.length, M.length, X.length], [32_768, 32_769, 8_388_608, 8_388_609]);
    assert.deepEqual([key(I), key(B), key(M)], [I_KEY, B_KEY, M_KEY]);
  });

  // Superseded by slice 4.21: I and B are standalone Text values (05 §2, type 2) and are accepted.
  test("I is inline at 32,809 octets and passes the carrier check and its inspection as a Text value", () => {
    assert.equal(I_RECORD.length, 32_809);
    assert.equal(recordCid(I_RECORD), I_CID);
    const delivery = deliver(I_RECORD, I_KEY, I_CID);
    const checked = checkCarrier(delivery);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, I);
    assert.equal(checked.carrier.carriage, "data");
    const inspected = inspectDelivery(delivery);
    assert.ok(inspected.ok && inspected.outcome.kind === "value");
    assert.equal(hx(inspected.outcome.digest), I_KEY);
    const prepared = prepareRecord(I);
    assert.ok(prepared.ok && prepared.outcome.kind === "value" && prepared.blob === null);
    assert.equal(prepared.key, I_KEY);
  });

  test("B's fixture has the literal descriptor and passes with its blob and its inspection as a Text value", () => {
    assert.equal(B_RECORD.length, 138);
    assert.deepEqual(B_RECORD, blobRecord(B_KEY, "19 8001"));
    const delivery = deliver(B_RECORD, B_KEY, B_CID, { blob: B });
    const checked = checkCarrier(delivery);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, B);
    assert.equal(checked.carrier.carriage, "blob");
    assert.equal(checked.carrier.blobCid, B_RAW);
    const inspected = inspectDelivery(delivery);
    assert.ok(inspected.ok && inspected.outcome.kind === "value");
    assert.equal(hx(inspected.outcome.digest), B_KEY);
    const prepared = prepareRecord(B);
    assert.ok(prepared.ok && prepared.outcome.kind === "value" && prepared.blob !== null);
    assert.equal(prepared.blob.cid, B_RAW);
  });

  test("M differs from B only in digest and size: 140 octets, the maximum blob", () => {
    assert.equal(M_RECORD.length, 140);
    const checked = checkCarrier(deliver(M_RECORD, M_KEY, M_CID, { blob: M }));
    assert.ok(checked.ok);
    assert.equal(checked.carrier.blobCid, M_RAW);
    assert.equal(checked.candidate.length, 8_388_608);
  });

  test("X and an empty member are unavailable before inspection", () => {
    assert.deepEqual(prepareRecord(X), { ok: false, reason: "unavailable" });
    assert.deepEqual(prepareRecord(new Uint8Array(0)), { ok: false, reason: "unavailable" });
  });

  test("the descriptor alone supplies no member", () => {
    assert.deepEqual(checkCarrier(deliver(B_RECORD, B_KEY, B_CID)), { ok: false, reason: "blob-unavailable" });
  });
});

describe("candidate decisions (at-records.md §3, binary form)", () => {
  const A_PAYLOAD = `58 4e ${hx(A)}`;
  /** A structural change with recomputed identifiers: key of A, CID of the changed record. */
  const changedA = (record: Uint8Array) => reason(checkCarrier(deliver(record, A_KEY, recordCid(record))));
  const changedB = (record: Uint8Array, blob: Uint8Array | undefined = B) =>
    reason(checkCarrier(deliver(record, B_KEY, recordCid(record), blob === undefined ? {} : { blob })));
  const COLLECTION_ENTRY = TYPE;

  const cases: [string, () => string, string][] = [
    [
      "pub.rhizomatic.claim as collection, data omitted",
      () => {
        const record = cat("a1", COLLECTION_ENTRY);
        return reason(
          checkCarrier({ ...deliver(record, A_KEY, recordCid(record)), collection: "pub.rhizomatic.claim" }),
        );
      },
      "invalid-location",
    ],
    ["uppercase first digit of A's key", () => reason(checkCarrier(deliver(A_RECORD, `E${A_KEY.slice(1)}`, A_CID))), "invalid-location"],
    ["P's key at A's record and CID", () => reason(checkCarrier(deliver(A_RECORD, P_KEY, A_CID))), "member-mismatch"],
    ["P's advertised CID for A", () => reason(checkCarrier(deliver(A_RECORD, A_KEY, P_CID))), "record-mismatch"],
    ["$type omitted", () => changedA(cat("a1 64 64617461", A_PAYLOAD)), "invalid-record"],
    [
      "#main appended to $type",
      () => changedA(cat(DATA, A_PAYLOAD, "65 2474797065 78 1d 7075622e7268697a6f6d617469632e6f626a656374327031 236d61696e")),
      "invalid-record",
    ],
    [
      "createdAt added",
      () => changedA(cat("a3 64 64617461", A_PAYLOAD, TYPE, "69 637265617465644174 61 30")),
      "invalid-record",
    ],
    [
      "both data and blob",
      () =>
        changedA(
          cat("a3 64 64617461", A_PAYLOAD, "64 626c6f62 a4 63 726566 d8 2a 58 25 00 01 55 12 20", B_KEY, "64 73697a65 19 8001", DESCRIPTOR_TAIL, TYPE),
        ),
      "invalid-record",
    ],
    ["neither data nor blob", () => changedA(cat("a1", TYPE)), "invalid-record"],
    ["data of zero length", () => changedA(cat(DATA, "40", TYPE)), "invalid-record"],
    ["B inline", () => changedB(cat(DATA, "59 8001", B, TYPE)), "invalid-record"],
    ["I via blob at size 32768", () => reason(checkCarrier(deliver(blobRecord(I_KEY, "19 8000"), I_KEY, recordCid(blobRecord(I_KEY, "19 8000")), { blob: I }))), "invalid-record"],
    ["a Text string in place of the bytes", () => changedA(cat(DATA, "61 78", TYPE)), "invalid-record"],
    ["the data key duplicated", () => changedA(cat("a3 64 64617461", A_PAYLOAD, "64 64617461", A_PAYLOAD, TYPE)), "invalid-record"],
    ["binary map order reversed", () => changedA(cat("a2", TYPE, "64 64617461", A_PAYLOAD)), "invalid-record"],
    ["a nonminimal data length", () => changedA(cat(DATA, "59 004e", A, TYPE)), "invalid-record"],
    ["f6 appended", () => changedA(cat(A_RECORD, "f6")), "invalid-record"],
    ["a record CID codec inside B's raw link", () => changedB(blobRecord(B_KEY, "19 8001", "d8 2a 58 25 00 01 71 12 20")), "invalid-record"],
    ["B's size 32768", () => changedB(blobRecord(B_KEY, "19 8000")), "invalid-record"],
    ["I's key for B, blob omitted", () => reason(checkCarrier(deliver(B_RECORD, I_KEY, B_CID))), "member-mismatch"],
    ["B with a wrong advertised CID, blob omitted", () => reason(checkCarrier(deliver(B_RECORD, B_KEY, A_CID))), "record-mismatch"],
    ["B's blob withheld", () => reason(checkCarrier(deliver(B_RECORD, B_KEY, B_CID))), "blob-unavailable"],
    ["B's blob truncated", () => reason(checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob: B.subarray(0, -1) }))), "blob-mismatch"],
    [
      "one octet of B's blob flipped at the same length",
      () => {
        const flipped = new Uint8Array(B);
        flipped[40] = flipped[40]! ^ 1;
        return reason(checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob: flipped })));
      },
      "blob-mismatch",
    ],
  ];
  for (const [name, run, expected] of cases) test(`${name}: ${expected}`, () => assert.equal(run(), expected));

  test("A at generation 3 with updated identifiers: the candidate is kept with unsupported", () => {
    const gen3 = h(`${HEAD("03")} 82 00 f5 f6`);
    const record = inline(gen3);
    const delivery = deliver(record, key(gen3), recordCid(record));
    assert.ok(checkCarrier(delivery).ok);
    const result = inspectDelivery(delivery);
    assert.ok(!result.ok && result.stage === "member");
    assert.equal(result.reason, "unsupported");
    assert.deepEqual(result.candidate, gen3);
    assert.equal(result.carrier.key, key(gen3));
    assert.deepEqual(prepareRecord(gen3), { ok: false, reason: "unsupported" });
  });

  test("the file envelope carried inline at its own digest: invalid-encoding from member inspection", () => {
    const record = inline(CLAIM);
    const result = inspectDelivery(deliver(record, key(CLAIM), recordCid(record)));
    assert.ok(!result.ok && result.stage === "member");
    assert.equal(result.reason, "invalid-encoding");
    assert.deepEqual(result.candidate, CLAIM);
  });

  test("a wrong key supplies no candidate", () => {
    const result = inspectDelivery(deliver(A_RECORD, P_KEY, A_CID));
    assert.deepEqual(result, { ok: false, stage: "carrier", reason: "member-mismatch" });
  });
});

describe("further faults and precedence (2-2-at-binary.md)", () => {
  const A_PAYLOAD = `58 4e ${hx(A)}`;
  const changedA = (record: Uint8Array) => reason(checkCarrier(deliver(record, A_KEY, recordCid(record))));
  const changedB = (record: Uint8Array) => reason(checkCarrier(deliver(record, B_KEY, recordCid(record), { blob: B })));

  const faults: [string, () => string, string][] = [
    ["a wrong link tag", () => changedB(blobRecord(B_KEY, "19 8001", "d8 2b 58 25 00 01 55 12 20")), "invalid-record"],
    ["a link without the 00 prefix", () => changedB(cat(`a2 64 626c6f62 a4 63 726566 d8 2a 58 24 01 55 12 20`, B_KEY, "64 73697a65 19 8001", DESCRIPTOR_TAIL, TYPE)), "invalid-record"],
    ["an extra descriptor field", () => changedB(cat(`a2 64 626c6f62 a5 63 726566 d8 2a 58 25 00 01 55 12 20`, B_KEY, "64 73697a65 19 8001", DESCRIPTOR_TAIL, "61 78 f6", TYPE)), "invalid-record"],
    ["a nonminimal size", () => changedB(blobRecord(B_KEY, "1a 00008001")), "invalid-record"],
    ["size above 8 MiB", () => changedB(blobRecord(B_KEY, "1a 00800001")), "invalid-record"],
    ["a data length longer than the payload", () => changedA(cat(DATA, "58 4f", A, TYPE)), "invalid-record"],
    ["a data length shorter than the payload", () => changedA(cat(DATA, "58 4d", A, TYPE)), "invalid-record"],
    ["trailing bytes after a blob record", () => changedB(cat(B_RECORD, "00")), "invalid-record"],
    ["an empty record", () => changedA(new Uint8Array(0)), "invalid-record"],
    ["a record above 32,809 octets", () => changedA(cat(DATA, "59 8001", xs(32_769), TYPE)), "invalid-record"],
    ["a final CID pad bit set", () => reason(checkCarrier(deliver(A_RECORD, A_KEY, `${A_CID.slice(0, -1)}z`))), "record-mismatch"],
    ["an uppercase CID", () => reason(checkCarrier(deliver(A_RECORD, A_KEY, A_CID.toUpperCase()))), "record-mismatch"],
    ["a key with a trailing newline", () => reason(checkCarrier(deliver(A_RECORD, `${A_KEY}\n`, A_CID))), "invalid-location"],
    ["a 63-digit key", () => reason(checkCarrier(deliver(A_RECORD, A_KEY.slice(1), A_CID))), "invalid-location"],
    ["a collection with a trailing space", () => reason(checkCarrier({ ...deliver(A_RECORD, A_KEY, A_CID), collection: `${COLLECTION} ` })), "invalid-location"],
    // Precedence: each pair fails at the earlier step.
    ["a bad key and a bad record", () => reason(checkCarrier(deliver(cat(A_RECORD, "f6"), A_KEY.toUpperCase(), A_CID))), "invalid-location"],
    ["a bad record and a wrong CID", () => reason(checkCarrier(deliver(cat(A_RECORD, "f6"), A_KEY, P_CID))), "invalid-record"],
    ["a wrong CID and a wrong member key", () => reason(checkCarrier(deliver(A_RECORD, P_KEY, P_CID))), "record-mismatch"],
    ["B: a wrong descriptor key and a bad blob", () => reason(checkCarrier(deliver(B_RECORD, I_KEY, B_CID, { blob: B.subarray(1) }))), "member-mismatch"],
    ["B: a wrong CID and a bad blob", () => reason(checkCarrier(deliver(B_RECORD, B_KEY, A_CID, { blob: B.subarray(1) }))), "record-mismatch"],
    ["B: a supplied empty blob", () => reason(checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob: new Uint8Array(0) }))), "blob-mismatch"],
    ["inline: a wrong key with an unrelated blob", () => reason(checkCarrier(deliver(A_RECORD, P_KEY, A_CID, { blob: B }))), "member-mismatch"],
  ];
  for (const [name, run, expected] of faults) test(`${name}: ${expected}`, () => assert.equal(run(), expected));

  test("an inline success ignores unrelated blob bytes", () => {
    const work = new Work();
    const checked = checkCarrier(deliver(A_RECORD, A_KEY, A_CID, { blob: B }), work);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);
    assert.equal(checked.carrier.blobCid, null);
    assert.equal(work.hashed, 118 + 78, "the unrelated blob is never hashed");
  });

  test("mutating inputs after success leaves the retained bytes", () => {
    const record = new Uint8Array(A_RECORD);
    const checked = checkCarrier(deliver(record, A_KEY, A_CID));
    record.fill(0);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);
    const blob = new Uint8Array(B);
    const fromBlob = checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob }));
    blob.fill(0);
    assert.ok(fromBlob.ok);
    assert.deepEqual(fromBlob.candidate, B);
    const member = new Uint8Array(P);
    const prepared = prepareRecord(member);
    member.fill(0);
    assert.ok(prepared.ok);
    assert.deepEqual(prepared.record, P_RECORD);
  });

  test("the payload and descriptor digest come from the exact view hashed for the CID", () => {
    const record = cat("00", A_RECORD, "ff").subarray(1, 1 + A_RECORD.length);
    Object.defineProperty(record, "subarray", { value: () => P });
    assert.equal(reason(checkCarrier(deliver(record, P_KEY, A_CID))), "member-mismatch");
    const checked = checkCarrier(deliver(record, A_KEY, A_CID));
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);

    const descriptor = new Uint8Array(B_RECORD);
    Object.defineProperty(descriptor, "subarray", { value: () => h(I_KEY) });
    assert.equal(reason(checkCarrier(deliver(descriptor, I_KEY, B_CID))), "member-mismatch");
  });

  test("reject an oversized shared record before taking a snapshot", () => {
    const record = new Uint8Array(new SharedArrayBuffer(32_810));
    Object.defineProperty(record, "buffer", { get() { assert.fail("accessed the oversized backing store"); } });
    assert.equal(reason(checkCarrier(deliver(record, A_KEY, A_CID))), "invalid-record");
  });

  test("shared storage: a record and blob in a SharedArrayBuffer give owned results", () => {
    const shared = (bytes: Uint8Array): Uint8Array => {
      const view = new Uint8Array(new SharedArrayBuffer(bytes.length));
      view.set(bytes);
      return view;
    };
    const record = shared(B_RECORD);
    const blob = shared(B);
    const work = new Work();
    const checked = checkCarrier(deliver(record, B_KEY, B_CID, { blob }), work);
    assert.ok(checked.ok);
    assert.equal(work.copied, record.length + blob.length);
    blob.fill(0);
    record.fill(0);
    assert.ok(!(checked.candidate.buffer instanceof SharedArrayBuffer));
    assert.deepEqual(checked.candidate, B);
    const inlineShared = checkCarrier(deliver(shared(A_RECORD), A_KEY, A_CID));
    assert.ok(inlineShared.ok);
    assert.ok(!(inlineShared.candidate.buffer instanceof SharedArrayBuffer));
    const prepared = prepareRecord(shared(P));
    assert.ok(prepared.ok);
    assert.deepEqual(prepared.record, P_RECORD);
  });

  test("a prepared blob is owned and separate from the caller's member", () => {
    const large = cat(`${HEAD("02")} 82 02 79 7fb1`, xs(32_689), "f6");
    const prepared = prepareRecord(large);
    assert.ok(prepared.ok && prepared.blob !== null);
    assert.notEqual(prepared.blob.bytes.buffer, large.buffer);
    assert.deepEqual(prepared.blob.bytes, large);
  });

  test("wrong argument kinds throw TypeError", () => {
    const good = deliver(A_RECORD, A_KEY, A_CID);
    const bad: unknown[] = [
      null,
      "record",
      { ...good, did: undefined },
      { ...good, collection: 1 },
      { ...good, key: h(A_KEY) },
      { ...good, record: [...A_RECORD] },
      { ...good, record: A_RECORD.buffer },
      { ...good, cid: undefined },
      { ...good, blob: null },
      { ...good, blob: "x" },
      { ...good, revision: 7 },
    ];
    for (const input of bad) {
      assert.throws(() => checkCarrier(input as Delivery), TypeError);
      assert.throws(() => inspectDelivery(input as Delivery), TypeError);
    }
    assert.throws(() => prepareRecord([1] as unknown as Uint8Array), TypeError);
  });

  test("each field is read once, before any check", () => {
    let reads = 0;
    const good = deliver(A_RECORD, A_KEY, A_CID);
    const counted = {
      ...good,
      get record() {
        reads += 1;
        return reads === 1 ? A_RECORD : new Uint8Array(0);
      },
    };
    const checked = checkCarrier(counted);
    assert.equal(reads, 1);
    assert.ok(checked.ok);
  });

  test("route costs: one record hash, one member copy and one member hash", () => {
    const inlineWork = new Work();
    assert.ok(checkCarrier(deliver(A_RECORD, A_KEY, A_CID), inlineWork).ok);
    assert.deepEqual([inlineWork.hashed, inlineWork.copied, inlineWork.retained], [118 + 78, 78, 78]);
    const blobWork = new Work();
    assert.ok(checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob: B }), blobWork).ok);
    assert.deepEqual([blobWork.hashed, blobWork.copied, blobWork.retained], [138 + 32_769, 32_769, 32_769]);
    const refused = new Work();
    checkCarrier(deliver(B_RECORD, B_KEY, B_CID, { blob: B.subarray(1) }), refused);
    assert.deepEqual([refused.hashed, refused.copied], [138, 0], "a wrong length is refused before any copy");
    const prepared = new Work();
    assert.ok(prepareRecord(A, prepared).ok);
    // Copy of the member, its Ref in inspection, its key, then the record written and hashed.
    assert.deepEqual([prepared.copied, prepared.hashed], [78 + 118, 78 + 78 + 118]);
  });
});

describe("signed assertions at the size boundaries (at-records.md §5)", () => {
  const assertion = (header: string, count: number): Uint8Array =>
    cat(`${HEAD("02")} 82 02 ${header}`, xs(count), "f6");
  const Zero = assertion("78 27", 39);
  const Inline = assertion("79 7fb0", 32_688);
  const Large = assertion("79 7fb1", 32_689);
  const Maximum = assertion("7a 007fffae", 8_388_526);
  const Over = assertion("7a 007fffaf", 8_388_527);
  const Marked = cat(Large.subarray(0, 128), Buffer.from("DICM", "ascii"), Large.subarray(132));
  const PROOF_RECORD = vector("at/large-proof-record.cbor");
  const LARGE_RECORD = vector("at/large-record.cbor");
  const LARGE_KEY = "a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6";
  const LARGE_CID = "bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali";
  const PROOF_KEY = "a2b57497d4d3daff9bb1e125decc6d9ce17ba0ee9e308ab1028b6f1f0c2eb688";
  const PROOF_CID = "bafyreihhpcz65fmfjlzuld6yriazyza4zevvlrxi6h45wdd5eip5flaufi";
  const MARKED_KEY = "a67a0a8866bca5789e2f93888539dd3ce03bcbb5ed3cd4d079cc07496aa49003";
  const MARKED_CID = "bafyreif34hekg6o3dfaukti3mplshmnrww52zcjhfxl4fhrmsmsgtkcruq";

  const table: [string, Uint8Array, number, number, string, string, string | null][] = [
    ["Zero", Zero, 118, 158, "007093ea43952db7afdeea72c2a8aede9a2409284e2fcf4a2a043ad37636e913", "bafyreidcqbn5gotq62fi2jvngu7m4ojvrkbqzx3kybigizqywj7mo5x3jq", null],
    ["Inline", Inline, 32_768, 32_809, "df11f6a4f5d9f5b0400148517fafd630e019cb53f8b248e41090110223813504", "bafyreih2oyli73p324kwcerqteezflabqyjwrvk5avyyuee6qvznkfhgmy", null],
    ["Large", Large, 32_769, 138, LARGE_KEY, LARGE_CID, "bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy"],
    ["Marked", Marked, 32_769, 138, MARKED_KEY, MARKED_CID, "bafkreifgpifiqzv4uv4j4l4trccttxj44a54xnpnhtkna6oma5ewvjeqam"],
    ["Maximum", Maximum, 8_388_608, 140, "91cd7ed046c9450c1051bb63a087d64f36bdde2bab51c796721a953eb1ce7b6d", "bafyreiemklo3bpndz6bn52fqgaouzx6h5wxnqq55vtr6kr2qygz2prgen4", "bafkreierzv7narwjiugbaun3moqipvspg2654k5lkhdzm4q2su7ldtt3nu"],
  ];
  for (const [name, member, octets, recordOctets, k, cid, raw] of table) {
    test(`${name}: ${octets} member octets, a ${recordOctets}-octet record, ${raw === null ? "inline" : "blob"}`, () => {
      assert.equal(member.length, octets);
      const prepared = prepareRecord(member);
      assert.ok(prepared.ok);
      assert.equal(prepared.outcome.kind, "body");
      assert.equal(prepared.key, k);
      assert.equal(prepared.record.length, recordOctets);
      assert.equal(prepared.cid, cid);
      assert.equal(prepared.blob?.cid ?? null, raw);
      if (prepared.blob !== null) assert.deepEqual(prepared.blob.bytes, member);
      const result = inspectDelivery(deliver(prepared.record, k, cid, prepared.blob ? { blob: member } : {}));
      assert.ok(result.ok);
      assert.deepEqual(result.member, member);
      assert.equal(result.carrier.blobCid, raw);
    });
  }

  test("Zero's key begins 00; dropping its first two digits is invalid-location", () => {
    const prepared = prepareRecord(Zero);
    assert.ok(prepared.ok);
    assert.ok(prepared.key.startsWith("00"));
    assert.equal(reason(checkCarrier(deliver(prepared.record, prepared.key.slice(2), prepared.cid))), "invalid-location");
  });

  test("Over is a valid assertion with no record", () => {
    assert.equal(Over.length, 8_388_609);
    assert.equal(key(Over), "e0a2f275f8b2e0ec3e3c9652657297f2596850b3bd22b6cc2e5a6a1572f9dbac");
    assert.deepEqual(prepareRecord(Over), { ok: false, reason: "unavailable" });
  });

  test("Large and Proof match their fixtures; Proof is K's 167-octet author proof", () => {
    const prepared = prepareRecord(Large);
    assert.ok(prepared.ok);
    assert.deepEqual(prepared.record, LARGE_RECORD);
    const proof = PROOF_RECORD.subarray(8, 8 + 167);
    assert.deepEqual(PROOF_RECORD, cat(DATA, "58 a7", proof, TYPE));
    const signed = signAssertion(Large, "author", SEED_K);
    assert.ok(signed.ok);
    assert.deepEqual(signed.proof, proof);
    const preparedProof = prepareRecord(proof);
    assert.ok(preparedProof.ok);
    assert.equal(preparedProof.key, PROOF_KEY);
    assert.equal(preparedProof.cid, PROOF_CID);
    assert.deepEqual(preparedProof.record, PROOF_RECORD);
  });

  test("Proof first; a withheld or substituted blob settles nothing; the exact blob verifies under K", () => {
    const proofDelivery = inspectDelivery(deliver(PROOF_RECORD, PROOF_KEY, PROOF_CID));
    assert.ok(proofDelivery.ok && proofDelivery.outcome.kind === "proof");
    const proof = proofDelivery.member;
    const pending = receiveClaim([encodeFile([proof]).bytes], h(LARGE_KEY));
    assert.ok(pending.ok);
    assert.deepEqual(pending.pending, [proof]);

    assert.deepEqual(inspectDelivery(deliver(LARGE_RECORD, LARGE_KEY, LARGE_CID)), {
      ok: false,
      stage: "carrier",
      reason: "blob-unavailable",
    });
    assert.equal(Marked.length, Large.length);
    assert.deepEqual(inspectDelivery(deliver(LARGE_RECORD, LARGE_KEY, LARGE_CID, { blob: Marked })), {
      ok: false,
      stage: "carrier",
      reason: "blob-mismatch",
    });

    const body = inspectDelivery(deliver(LARGE_RECORD, LARGE_KEY, LARGE_CID, { blob: Large }));
    assert.ok(body.ok);
    const repost = inspectDelivery(deliver(LARGE_RECORD, LARGE_KEY, LARGE_CID, { did: DID2, blob: Large }));
    assert.ok(repost.ok);
    assert.notEqual(repost.carrier.did, proofDelivery.carrier.did);
    assert.equal(repost.carrier.cid, body.carrier.cid);
    for (const order of [
      [proof, body.member],
      [repost.member, proof],
      [body.member, proof, proof, body.member],
    ]) {
      const file = encodeFile(order).bytes;
      assert.equal(file.length, 32_970);
      assert.equal(key(file), "efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583");
      // The two Bstr headers, Proof's first: after the 28-octet file head and the 82 items head.
      assert.equal(hx(file.subarray(28, 31)), "8258a7");
      assert.equal(hx(file.subarray(31 + 167, 31 + 167 + 3)), "598001");
      const verified = receiveClaim([file], h(LARGE_KEY));
      assert.ok(verified.ok);
      assert.deepEqual(verified.signers, [h(K)]);
      assert.equal(verified.author, true);
    }
  });

  test("Marked under its own key and descriptor passes; Proof cannot verify against it", () => {
    const record = blobRecord(MARKED_KEY, "19 8001");
    assert.equal(recordCid(record), MARKED_CID);
    const result = inspectDelivery(deliver(record, MARKED_KEY, MARKED_CID, { blob: Marked }));
    assert.ok(result.ok);
    assert.notEqual(key(Marked), LARGE_KEY);
    const proof = PROOF_RECORD.subarray(8, 8 + 167);
    assert.equal(verifyProof(Marked, proof).ok, false);
  });
});

describe("the fraction budget per record (2-1-fractions.md)", () => {
  const big = (magnitude: string): string => `c2 59 ${(magnitude.length / 2).toString(16).padStart(4, "0")} ${magnitude}`;
  const body = (role: string, n: string, d: string): Uint8Array =>
    h(`${HEAD("02").replace(/83 6178$/, `83 ${role}`)} 83 01 ${n} ${d} f6`);
  const fibonacci = (k: number): string => {
    let [a, b] = [0n, 1n];
    for (let i = 0; i < k; i += 1) [a, b] = [b, a + b];
    const digits = a.toString(16);
    return digits.length % 2 === 0 ? digits : `0${digits}`;
  };
  const power = (k: number, addend: number): string => `01${"00".repeat(k - 1)}${addend.toString(16).padStart(2, "0")}`;
  const FIB = body("6178", big(fibonacci(12000)), big(fibonacci(12001)));
  const EXACT_X = body("6178", big(power(1023, 0)), big(power(1023, 1)));
  const EXACT_Y = body("6179", big(power(1023, 0)), big(power(1023, 1)));
  const recordOf = (member: Uint8Array) => {
    const record = inline(member);
    return deliver(record, key(member), recordCid(record));
  };

  test("the bodies are as 2.1 states", () => {
    assert.equal(FIB.length, 2_169);
    assert.equal(EXACT_X.length, 2_133);
    assert.equal(key(EXACT_X), "3db4442c20a42522f6e06481229bfe1052a502ddd19344c1abba155c1ecf28c8");
    assert.equal(inline(FIB).length, 2_169 + 3 + 38);
  });

  test("the Fibonacci record: a wrong CID fails first; correct identifiers pass the carrier, inspection stops", () => {
    const delivery = recordOf(FIB);
    const wrong = { ...delivery, cid: A_CID };
    assert.deepEqual(inspectDelivery(wrong), { ok: false, stage: "carrier", reason: "record-mismatch" });
    const checked = checkCarrier(delivery);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, FIB);
    const work = new Work();
    assert.throws(() => inspectDelivery(delivery, work), ExecutionLimit);
    assert.equal(work.fractions, 0);
    assert.throws(() => prepareRecord(FIB), ExecutionLimit);
  });

  test("two records each using the exact budget both pass with fresh budgets", () => {
    for (const member of [EXACT_X, EXACT_Y]) {
      const work = new Work();
      const result = inspectDelivery(recordOf(member), work);
      assert.ok(result.ok);
      assert.equal(work.fractions, 1_048_576);
      assert.ok(inspectDelivery(recordOf(member)).ok, "the default meter is fresh");
      assert.ok(prepareRecord(member).ok);
    }
  });

  test("a meter shared by the caller is shared: the second exact record stops", () => {
    const work = new Work();
    assert.ok(inspectDelivery(recordOf(EXACT_X), work).ok);
    assert.throws(() => inspectDelivery(recordOf(EXACT_Y), work), ExecutionLimit);
  });

  test("an earlier valid claim still verifies after another record stops", () => {
    const a = inspectDelivery(deliver(A_RECORD, A_KEY, A_CID));
    const p = inspectDelivery(deliver(P_RECORD, P_KEY, P_CID));
    assert.ok(a.ok && p.ok);
    assert.throws(() => inspectDelivery(recordOf(FIB)), ExecutionLimit);
    const again = inspectDelivery(deliver(A_RECORD, A_KEY, A_CID));
    assert.ok(again.ok);
    const result = receiveClaim([encodeFile([a.member, p.member]).bytes], h(A_KEY));
    assert.ok(result.ok);
    assert.deepEqual(result.signers, [h(K)]);
  });
});
