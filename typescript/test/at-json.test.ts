// Slice 2.3 (docs/alg2/2-3-at-json.md): one member per AT JSON record value, spec/alg2/17-at-records.md.
//
// JSON values are written here by hand from 17 §2 and vectors/alg2/at-records.md §§3 and 6, with
// node's Buffer for base64 and this file's own base32. Keys, record CIDs, raw CIDs, octet counts
// and file digests are transcribed from the vectors. Where a vector gives a recipe instead of an
// identifier, this file derives it with node:crypto from hand-assembled binary records, never
// with the witness. The JSON is never hashed: every CID below is of a binary record.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/assertion.ts";
import { boundedView, checkCarrier, COLLECTION, inspectDelivery, prepareRecord, type Delivery } from "../src/at.ts";
import { checkJsonCarrier, inspectJsonDelivery, MAX_JSON, prepareJsonRecord } from "../src/at-json.ts";
import { encodeFile, readFile, receiveClaim, Work } from "../src/file.ts";
import { verifyProof } from "../src/proof.ts";

const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
const hx = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));
const xs = (n: number): Uint8Array => new Uint8Array(n).fill(0x78);
const digest = (bytes: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(bytes).digest());
const key = (bytes: Uint8Array): string => hx(digest(bytes));
const vector = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${path}`, import.meta.url)));
const utf8 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, "utf8"));
const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

/** Base32 lowercase, no padding, by one big integer: an independent spelling from the witness. */
function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = cat(prefix, digest(bytes));
  let n = BigInt(`0x${hx(octets)}`) << 2n;
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}
const recordCid = (record: Uint8Array): string => cidOf("01711220", record);
const rawCid = (member: Uint8Array): string => cidOf("01551220", member);

// 17 §2 binary layouts, from the literal hex of at-records.md §§1–2.
const TYPE = "65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031";
const DATA = "a2 64 64617461";
const bstrHead = (n: number): string =>
  n < 24 ? (0x40 + n).toString(16) : n < 0x100 ? `58 ${n.toString(16).padStart(2, "0")}` : `59 ${n.toString(16).padStart(4, "0")}`;
const inline = (member: Uint8Array): Uint8Array => cat(DATA, bstrHead(member.length), member, TYPE);
const DESCRIPTOR_TAIL = "65 2474797065 64 626c6f62 68 6d696d6554797065 78 18 6170706c69636174696f6e2f6f637465742d73747265616d";
const blobRecord = (digestHex: string, size: string, link = "d8 2a 58 25 00 01 55 12 20"): Uint8Array =>
  cat(`a2 64 626c6f62 a4 63 726566 ${link}`, digestHex, "64 73697a65", size, DESCRIPTOR_TAIL, TYPE);

// JSON assembled from name and value texts, so fields can be dropped, repeated or reordered.
type Pairs = [string, string][];
const q = (text: string): string => `"${text}"`;
const obj = (pairs: Pairs): string => `{${pairs.map(([name, value]) => `${name}:${value}`).join(",")}}`;
const MIME = "application/octet-stream";
const dataPairs = (member: Uint8Array): Pairs => [
  [q("$type"), q(COLLECTION)],
  [q("data"), obj([[q("$bytes"), q(b64(member))]])],
];
const descriptorPairs = (raw: string, size: string): Pairs => [
  [q("$type"), q("blob")],
  [q("ref"), obj([[q("$link"), q(raw)]])],
  [q("mimeType"), q(MIME)],
  [q("size"), size],
];
const blobPairs = (raw: string, size: string): Pairs => [
  [q("$type"), q(COLLECTION)],
  [q("blob"), obj(descriptorPairs(raw, size))],
];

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
const json = (text: string, k: string, cid: string, more: Partial<Delivery> = {}): string =>
  reason(checkJsonCarrier(deliver(utf8(text), k, cid, more)));

// The claim of at-records.md §1.
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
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
const A_JSON = vector("at/assertion.json");
const P_JSON = vector("at/proof.json");
const B_JSON = vector("at/blob.json");
const CLAIM = vector("files/claim.cbor");

// The boundary values of at-records.md §2.
const VALUE = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 02";
const I = cat(VALUE, "79 7fdf", xs(32_735));
const B = cat(VALUE, "79 7fe0", xs(32_736));
const I_KEY = "eebbadcee75b558d18928809d15e87966b5baf3167acef7d0c853ff01abaa492";
const B_KEY = "ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434";
const B_CID = "bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju";
const B_RAW = "bafkreihoao6pod72oygx6ljbdjln4bpiqc75bbntnuqgwcesm3boo6pegq";
const M_RAW = "bafkreid7lfqdlsbhr3r5jxwy4kfnp5tkg3auwk2z7cerdr74l5nebzapu4";
const A_TEXT = obj(dataPairs(A));
const P_TEXT = obj(dataPairs(P));
const B_TEXT = obj(blobPairs(B_RAW, "32769"));

describe("the JSON fixtures (at-records.md §§1–2)", () => {
  test("each fixture is one JSON value of the binary fixture's record", () => {
    assert.deepEqual(JSON.parse(Buffer.from(A_JSON).toString()), JSON.parse(A_TEXT));
    assert.deepEqual(JSON.parse(Buffer.from(P_JSON).toString()), JSON.parse(P_TEXT));
    assert.deepEqual(JSON.parse(Buffer.from(B_JSON).toString()), JSON.parse(B_TEXT));
    assert.ok(Buffer.from(P_JSON).toString().includes('wgY="'));
  });

  for (const [name, fixture, member, k, cid] of [
    ["A", A_JSON, A, A_KEY, A_CID],
    ["P", P_JSON, P, P_KEY, P_CID],
  ] as const) {
    test(`${name}: the JSON fixture gives the binary fixture's CID and the exact member`, () => {
      assert.equal(recordCid(inline(member)), cid);
      const checked = checkJsonCarrier(deliver(fixture, k, cid, { revision: "3lrev" }));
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
      assert.deepEqual(checked, checkCarrier(deliver(inline(member), k, cid, { revision: "3lrev" })));
      const inspected = inspectJsonDelivery(deliver(fixture, k, cid));
      assert.ok(inspected.ok);
      assert.equal(inspected.outcome.kind, name === "A" ? "body" : "proof");
      assert.deepEqual(inspected, inspectDelivery(deliver(inline(member), k, cid)));
    });

    test(`${name}: JSON preparation emits the fixture's value with padded base64 and the binary facts`, () => {
      const prepared = prepareJsonRecord(member);
      assert.ok(prepared.ok);
      const { json: emitted, ...facts } = prepared;
      assert.deepEqual(facts, prepareRecord(member));
      assert.deepEqual(prepared.record, vector(name === "A" ? "at/assertion.cbor" : "at/proof.cbor"));
      assert.equal(prepared.key, k);
      assert.equal(prepared.cid, cid);
      assert.ok(emitted instanceof Uint8Array);
      const text = Buffer.from(emitted).toString("utf8");
      assert.deepEqual(JSON.parse(text), JSON.parse(Buffer.from(fixture).toString()));
      assert.equal(JSON.parse(text).data.$bytes.length % 4, 0);
      if (name === "P") assert.ok(text.includes('wgY="'), "padded");
      assert.ok(checkJsonCarrier(deliver(emitted, k, cid)).ok);
    });
  }

  // Superseded by slice 4.21 (docs/alg2/4-21-file-members.md): B is a standalone Text value and
  // its inspection now accepts it.
  test("B: the descriptor passes the carrier and needs its blob; inspection accepts a Text value", () => {
    assert.equal(recordCid(blobRecord(B_KEY, "19 8001")), B_CID);
    assert.equal(rawCid(B), B_RAW);
    assert.deepEqual(checkJsonCarrier(deliver(B_JSON, B_KEY, B_CID)), { ok: false, reason: "blob-unavailable" });
    const checked = checkJsonCarrier(deliver(B_JSON, B_KEY, B_CID, { blob: B }));
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, B);
    assert.equal(checked.carrier.carriage, "blob");
    assert.equal(checked.carrier.blobCid, B_RAW);
    const inspected = inspectJsonDelivery(deliver(B_JSON, B_KEY, B_CID, { blob: B }));
    assert.ok(inspected.ok && inspected.outcome.kind === "value");
    assert.equal(hx(inspected.outcome.digest), B_KEY);
    const prepared = prepareJsonRecord(B);
    assert.ok(prepared.ok && prepared.outcome.kind === "value");
  });

  test("I: 32,768 octets inline is 43,692 padded base64 characters and passes the carrier", () => {
    const text = obj(dataPairs(I));
    assert.equal(b64(I).length, 43_692);
    const checked = checkJsonCarrier(deliver(utf8(text), I_KEY, recordCid(cat(DATA, "59 8000", I, TYPE))));
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, I);
  });

  test("never guess the format: each operation refuses the other representation", () => {
    assert.equal(reason(checkJsonCarrier(deliver(inline(A), A_KEY, A_CID))), "invalid-record");
    assert.equal(reason(checkCarrier(deliver(A_JSON, A_KEY, A_CID))), "invalid-record");
  });
});

describe("signed assertions at the size boundaries through JSON (at-records.md §5)", () => {
  const assertion = (header: string, count: number): Uint8Array => cat(`${HEAD("02")} 82 02 ${header}`, xs(count), "f6");
  const Zero = assertion("78 27", 39);
  const Inline = assertion("79 7fb0", 32_688);
  const Large = assertion("79 7fb1", 32_689);
  const Maximum = assertion("7a 007fffae", 8_388_526);
  const Over = assertion("7a 007fffaf", 8_388_527);
  const Marked = cat(Large.subarray(0, 128), Buffer.from("DICM", "ascii"), Large.subarray(132));
  const LARGE_KEY = "a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6";
  const LARGE_CID = "bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali";
  const LARGE_RAW = "bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy";
  const PROOF_KEY = "a2b57497d4d3daff9bb1e125decc6d9ce17ba0ee9e308ab1028b6f1f0c2eb688";
  const PROOF_CID = "bafyreihhpcz65fmfjlzuld6yriazyza4zevvlrxi6h45wdd5eip5flaufi";
  const PROOF = vector("at/large-proof-record.cbor").subarray(8, 8 + 167);
  const MARKED_KEY = "a67a0a8866bca5789e2f93888539dd3ce03bcbb5ed3cd4d079cc07496aa49003";
  const MARKED_CID = "bafyreif34hekg6o3dfaukti3mplshmnrww52zcjhfxl4fhrmsmsgtkcruq";
  const MARKED_RAW = "bafkreifgpifiqzv4uv4j4l4trccttxj44a54xnpnhtkna6oma5ewvjeqam";
  const LARGE_TEXT = obj(blobPairs(LARGE_RAW, "32769"));
  const PROOF_TEXT = obj(dataPairs(PROOF));

  const table: [string, Uint8Array, string, string, string | null, string | null][] = [
    ["Zero", Zero, "007093ea43952db7afdeea72c2a8aede9a2409284e2fcf4a2a043ad37636e913", "bafyreidcqbn5gotq62fi2jvngu7m4ojvrkbqzx3kybigizqywj7mo5x3jq", null, null],
    ["Inline", Inline, "df11f6a4f5d9f5b0400148517fafd630e019cb53f8b248e41090110223813504", "bafyreih2oyli73p324kwcerqteezflabqyjwrvk5avyyuee6qvznkfhgmy", null, null],
    ["Large", Large, LARGE_KEY, LARGE_CID, LARGE_RAW, "32769"],
    ["Marked", Marked, MARKED_KEY, MARKED_CID, MARKED_RAW, "32769"],
    ["Maximum", Maximum, "91cd7ed046c9450c1051bb63a087d64f36bdde2bab51c796721a953eb1ce7b6d", "bafyreiemklo3bpndz6bn52fqgaouzx6h5wxnqq55vtr6kr2qygz2prgen4", "bafkreierzv7narwjiugbaun3moqipvspg2654k5lkhdzm4q2su7ldtt3nu", "8388608"],
  ];
  for (const [name, member, k, cid, raw, size] of table) {
    test(`${name}: emitted JSON and a hand-written JSON value give the same key, CID and member`, () => {
      const prepared = prepareJsonRecord(member);
      assert.ok(prepared.ok);
      assert.equal(prepared.key, k);
      assert.equal(prepared.cid, cid);
      assert.equal(prepared.blob?.cid ?? null, raw);
      const emitted = JSON.parse(Buffer.from(prepared.json).toString("utf8"));
      const written = raw === null ? obj(dataPairs(member)) : obj(blobPairs(raw, size!));
      assert.deepEqual(emitted, JSON.parse(written));
      const blob = raw === null ? {} : { blob: member };
      for (const record of [prepared.json, utf8(written)]) {
        const result = inspectJsonDelivery(deliver(record, k, cid, blob));
        assert.ok(result.ok, name);
        assert.deepEqual(result.member, member);
        assert.equal(result.carrier.blobCid, raw);
      }
    });
  }

  test("Large's exact descriptor: four fields, size as the integer token 32769", () => {
    const prepared = prepareJsonRecord(Large);
    assert.ok(prepared.ok && prepared.blob !== null);
    const text = Buffer.from(prepared.json).toString("utf8");
    assert.deepEqual(JSON.parse(text), {
      $type: COLLECTION,
      blob: { $type: "blob", ref: { $link: LARGE_RAW }, mimeType: MIME, size: 32_769 },
    });
    assert.match(text, /"size":\s*32769\s*[,}]/);
    assert.ok(!text.includes("$bytes"), "the blob stays separate from the descriptor");
    assert.deepEqual(prepared.blob.bytes, Large);
  });

  test("Over: preparation refuses with no record in either representation", () => {
    assert.equal(Over.length, 8_388_609);
    assert.deepEqual(prepareJsonRecord(Over), { ok: false, reason: "unavailable" });
    assert.deepEqual(prepareJsonRecord(new Uint8Array(0)), { ok: false, reason: "unavailable" });
  });

  test("Proof first via JSON; a withheld or substituted blob settles nothing; the exact blob verifies K", () => {
    const proofDelivery = inspectJsonDelivery(deliver(utf8(PROOF_TEXT), PROOF_KEY, PROOF_CID));
    assert.ok(proofDelivery.ok && proofDelivery.outcome.kind === "proof");
    const pending = receiveClaim([encodeFile([proofDelivery.member]).bytes], h(LARGE_KEY));
    assert.ok(pending.ok);
    assert.deepEqual(pending.pending, [PROOF]);
    const large = utf8(LARGE_TEXT);
    assert.deepEqual(inspectJsonDelivery(deliver(large, LARGE_KEY, LARGE_CID)), {
      ok: false,
      stage: "carrier",
      reason: "blob-unavailable",
    });
    assert.deepEqual(inspectJsonDelivery(deliver(large, LARGE_KEY, LARGE_CID, { blob: Marked })), {
      ok: false,
      stage: "carrier",
      reason: "blob-mismatch",
    });
    const body = inspectJsonDelivery(deliver(large, LARGE_KEY, LARGE_CID, { blob: Large }));
    assert.ok(body.ok);
    const repost = inspectDelivery(deliver(vector("at/large-record.cbor"), LARGE_KEY, LARGE_CID, { did: DID2, blob: Large }));
    assert.ok(repost.ok);
    assert.equal(repost.carrier.cid, body.carrier.cid);
    for (const order of [
      [proofDelivery.member, body.member],
      [repost.member, proofDelivery.member],
      [body.member, proofDelivery.member, proofDelivery.member, repost.member],
    ]) {
      const file = encodeFile(order).bytes;
      assert.equal(file.length, 32_970);
      assert.equal(key(file), "efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583");
      const verified = receiveClaim([file], h(LARGE_KEY));
      assert.ok(verified.ok);
      assert.deepEqual(verified.signers, [h(K)]);
      assert.equal(verified.author, true);
    }
  });

  test("Marked under its own key and JSON descriptor passes; Proof cannot verify against it", () => {
    const result = inspectJsonDelivery(deliver(utf8(obj(blobPairs(MARKED_RAW, "32769"))), MARKED_KEY, MARKED_CID, { blob: Marked }));
    assert.ok(result.ok);
    assert.equal(verifyProof(Marked, PROOF).ok, false);
  });
});

describe("recovering the claim through JSON (at-records.md §1)", () => {
  const take = (record: Uint8Array, k: string, cid: string, did = DID): Uint8Array => {
    const result = inspectJsonDelivery(deliver(record, k, cid, { did }));
    assert.ok(result.ok);
    return result.member;
  };

  test("P first is pending; A then verifies K; reversal and a repost give the 278-octet file", () => {
    const p = take(P_JSON, P_KEY, P_CID);
    const pending = receiveClaim([encodeFile([p]).bytes], h(A_KEY));
    assert.ok(pending.ok);
    assert.deepEqual(pending.pending, [P]);
    assert.deepEqual(pending.signers, []);
    const a = take(A_JSON, A_KEY, A_CID);
    const repost = checkJsonCarrier(deliver(utf8(A_TEXT), A_KEY, A_CID, { did: DID2 }));
    assert.ok(repost.ok);
    assert.equal(repost.carrier.did, DID2);
    assert.equal(repost.carrier.cid, A_CID);
    for (const order of [[a, p], [p, a], [p, repost.candidate, p, a]]) {
      const file = encodeFile(order).bytes;
      assert.equal(file.length, 278);
      assert.deepEqual(file, CLAIM);
      const verified = receiveClaim([file], h(A_KEY));
      assert.ok(verified.ok);
      assert.deepEqual(verified.signers, [h(K)]);
      assert.equal(verified.author, true);
    }
  });

  test("a mixed delivery: A as JSON and P as binary, and the reverse, recover the same file", () => {
    const aJson = take(A_JSON, A_KEY, A_CID);
    const pJson = take(P_JSON, P_KEY, P_CID, DID2);
    const aBin = inspectDelivery(deliver(vector("at/assertion.cbor"), A_KEY, A_CID, { did: DID2 }));
    const pBin = inspectDelivery(deliver(vector("at/proof.cbor"), P_KEY, P_CID));
    assert.ok(aBin.ok && pBin.ok);
    assert.deepEqual(encodeFile([pBin.member, aJson]).bytes, CLAIM);
    assert.deepEqual(encodeFile([aBin.member, pJson]).bytes, CLAIM);
    const result = receiveClaim([encodeFile([aJson, pBin.member]).bytes], h(A_KEY));
    assert.ok(result.ok);
    assert.deepEqual(result.signers, [h(K)]);
  });

  test("filter and read: every member as hand-written JSON, in reverse, recovers each file", () => {
    for (const name of ["filter", "read"]) {
      const original = vector(`files/${name}.cbor`);
      const read = readFile(original);
      assert.ok(read.ok);
      const recovered = [...read.members].reverse().map((member) => {
        const checked = checkJsonCarrier(deliver(utf8(obj(dataPairs(member))), key(member), recordCid(inline(member))));
        assert.ok(checked.ok);
        return checked.candidate;
      });
      assert.deepEqual(encodeFile(recovered).bytes, original);
    }
  });
});

describe("candidate decisions through JSON (at-records.md §3)", () => {
  const pairsA = dataPairs(A);
  const pairsB = blobPairs(B_RAW, "32769");
  const p64 = b64(P);
  assert.ok(p64.endsWith("wgY="));
  const withP64 = (base64: string): string => obj([[q("$type"), q(COLLECTION)], [q("data"), obj([[q("$bytes"), q(base64)]])]]);
  /** A JSON value for a changed A: A's key, the CID of the binary record it would denote. */
  const changedA = (text: string, record = inline(A)) => json(text, A_KEY, recordCid(record));

  const cases: [string, () => string, string][] = [
    ["collection pub.rhizomatic.claim, data omitted", () => reason(checkJsonCarrier({ ...deliver(utf8(obj([pairsA[0]!])), A_KEY, A_CID), collection: "pub.rhizomatic.claim" })), "invalid-location"],
    ["uppercase first digit of A's key", () => json(A_TEXT, `E${A_KEY.slice(1)}`, A_CID), "invalid-location"],
    ["P's key at A's record and CID", () => json(A_TEXT, P_KEY, A_CID), "member-mismatch"],
    ["P's advertised CID for A", () => json(A_TEXT, A_KEY, P_CID), "record-mismatch"],
    ["$type omitted", () => changedA(obj([pairsA[1]!])), "invalid-record"],
    ["#main appended to $type", () => changedA(obj([[q("$type"), q(`${COLLECTION}#main`)], pairsA[1]!])), "invalid-record"],
    ["createdAt added", () => changedA(obj([...pairsA, [q("createdAt"), q("0")]])), "invalid-record"],
    ["both data and blob", () => changedA(obj([...pairsA, pairsB[1]!])), "invalid-record"],
    ["neither data nor blob", () => changedA(obj([pairsA[0]!])), "invalid-record"],
    ["data of zero length", () => changedA(withP64("")), "invalid-record"],
    ["B inline", () => json(obj(dataPairs(B)), B_KEY, recordCid(cat(DATA, "59 8001", B, TYPE)), { blob: B }), "invalid-record"],
    ["I via blob at size 32768", () => json(obj(blobPairs(rawCid(I), "32768")), I_KEY, recordCid(blobRecord(I_KEY, "19 8000")), { blob: I }), "invalid-record"],
    ["fields reversed and whitespace changed", () => json(` {\n\t"data" :\r{ "$bytes" : ${q(b64(A))} } ,\n "$type":${q(COLLECTION)}\t}\r\n`, A_KEY, A_CID), "ok"],
    ["P's final padding removed", () => json(withP64(p64.slice(0, -1)), P_KEY, P_CID), "ok"],
    ["P's final wgY= replaced by wgZ=, a pad bit set", () => json(withP64(`${p64.slice(0, -4)}wgZ=`), P_KEY, P_CID), "invalid-record"],
    ["a bare string in place of the $bytes object", () => changedA(obj([pairsA[0]!, [q("data"), q(b64(A))]])), "invalid-record"],
    ["the data key duplicated", () => changedA(obj([...pairsA, pairsA[1]!])), "invalid-record"],
    ["a record CID codec inside B's raw link", () => json(obj(blobPairs(cidOf("01711220", B), "32769")), B_KEY, recordCid(blobRecord(B_KEY, "19 8001", "d8 2a 58 25 00 01 71 12 20")), { blob: B }), "invalid-record"],
    ["B's size 32768", () => json(obj(blobPairs(B_RAW, "32768")), B_KEY, recordCid(blobRecord(B_KEY, "19 8000")), { blob: B }), "invalid-record"],
    ["I's key for B, blob omitted", () => json(B_TEXT, I_KEY, B_CID), "member-mismatch"],
    ["B with a wrong advertised CID, blob omitted", () => json(B_TEXT, B_KEY, A_CID), "record-mismatch"],
    ["B's blob withheld", () => json(B_TEXT, B_KEY, B_CID), "blob-unavailable"],
    ["B's blob truncated", () => json(B_TEXT, B_KEY, B_CID, { blob: B.subarray(0, -1) }), "blob-mismatch"],
    [
      "one octet of B's blob flipped at the same length",
      () => {
        const flipped = new Uint8Array(B);
        flipped[40] = flipped[40]! ^ 1;
        return json(B_TEXT, B_KEY, B_CID, { blob: flipped });
      },
      "blob-mismatch",
    ],
  ];
  for (const [name, run, expected] of cases) test(`${name}: ${expected}`, () => assert.equal(run(), expected));

  test("A at generation 3 with updated identifiers: the candidate is kept with unsupported", () => {
    const gen3 = h(`${HEAD("03")} 82 00 f5 f6`);
    const result = inspectJsonDelivery(deliver(utf8(obj(dataPairs(gen3))), key(gen3), recordCid(inline(gen3))));
    assert.ok(!result.ok && result.stage === "member");
    assert.equal(result.reason, "unsupported");
    assert.deepEqual(result.candidate, gen3);
    assert.deepEqual(prepareJsonRecord(gen3), { ok: false, reason: "unsupported" });
  });

  test("the file envelope inline at its own digest: invalid-encoding from member inspection", () => {
    const result = inspectJsonDelivery(deliver(utf8(obj(dataPairs(CLAIM))), key(CLAIM), recordCid(inline(CLAIM))));
    assert.ok(!result.ok && result.stage === "member");
    assert.equal(result.reason, "invalid-encoding");
    assert.deepEqual(result.candidate, CLAIM);
  });

  test("a flipped signature bit: the shape is accepted, the proof fails against A", () => {
    const bad = cat(P.subarray(0, P.length - 1), "07");
    const result = inspectJsonDelivery(deliver(utf8(obj(dataPairs(bad))), key(bad), recordCid(inline(bad))));
    assert.ok(result.ok && result.outcome.kind === "proof");
    const received = receiveClaim([encodeFile([A, result.member]).bytes], h(A_KEY));
    assert.ok(received.ok);
    assert.deepEqual(received.failed, [bad]);
    assert.equal(received.author, false);
  });
});

describe("JSON and binary representations (at-records.md §6)", () => {
  const a64 = b64(A);
  const p64 = b64(P);
  const withP64 = (base64: string): string => obj([[q("$type"), q(COLLECTION)], [q("data"), obj([[q("$bytes"), q(base64)]])]]);
  const descriptor = (pairs: Pairs): string => obj([[q("$type"), q(COLLECTION)], [q("blob"), obj(pairs)]]);
  const [bType, bRef, bMime, bSize] = descriptorPairs(B_RAW, "32769") as [Pairs[0], Pairs[0], Pairs[0], Pairs[0]];
  /** A step-2 fault in B's JSON: B's original key and CID, with its blob. */
  const faultB = (text: string): string => json(text, B_KEY, B_CID, { blob: B });
  const faultA = (text: string): string => json(text, A_KEY, A_CID);
  const faultP = (text: string): string => json(text, P_KEY, P_CID);
  const bytesOf = (text: string): Uint8Array => utf8(text);
  /** A's JSON with the first x of its base64 replaced by the overlong octets c0 af. */
  const overlong = (): Uint8Array => {
    const at = a64.indexOf("x");
    const head = `{"$type":${q(COLLECTION)},"data":{"$bytes":"${a64.slice(0, at)}`;
    return cat(bytesOf(head), "c0af", bytesOf(`${a64.slice(at + 1)}"}}`));
  };

  const cases: [string, () => string, string][] = [
    [
      "escaped names, an escaped slash and surrounding tab, LF, CR and space",
      () => {
        assert.ok(a64.includes("/"));
        const escaped = a64.replaceAll("/", "\\/");
        return faultA(`\t\n\r {"$type":${q(COLLECTION)},"d\\u0061ta":{"\\u0024bytes":"${escaped}"}}\t\n\r `);
      },
      "ok",
    ],
    ["data kept and also added as d\\u0061ta with an identical value", () => faultA(`{"$type":${q(COLLECTION)},"data":{"$bytes":${q(a64)}},"d\\u0061ta":{"$bytes":${q(a64)}}}`), "invalid-record"],
    ["$bytes duplicated in P, the second escaped", () => faultP(`{"$type":${q(COLLECTION)},"data":{"$bytes":${q(p64)},"\\u0024bytes":${q(p64)}}}`), "invalid-record"],
    ["size duplicated in B, the second escaped", () => faultB(descriptor([bType, bRef, bMime, bSize, [q("s\\u0069ze"), "32769"]])), "invalid-record"],
    ["$link duplicated in B, the second escaped", () => faultB(descriptor([bType, [q("ref"), `{"$link":${q(B_RAW)},"\\u0024link":${q(B_RAW)}}`], bMime, bSize])), "invalid-record"],
    ["B's fields reversed at every level, size spelled s\\u0069ze", () => faultB(`{"blob":{"s\\u0069ze":32769,"mimeType":${q(MIME)},"ref":{"$link":${q(B_RAW)}},"$type":"blob"},"$type":${q(COLLECTION)}}`), "ok"],
    ["mimeType image/png with the blob supplied", () => faultB(descriptor([bType, bRef, [q("mimeType"), q("image/png")], bSize])), "invalid-record"],
    ["the descriptor $type blub", () => faultB(descriptor([[q("$type"), q("blub")], bRef, bMime, bSize])), "invalid-record"],
    ["mimeType omitted", () => faultB(descriptor([bType, bRef, bSize])), "invalid-record"],
    ["the descriptor $type omitted", () => faultB(descriptor([bRef, bMime, bSize])), "invalid-record"],
    ...["32769.0", "32769e0", "32769.000000000001", "032769", '"32769"'].map(
      (token): [string, () => string, string] => [`size ${token}`, () => faultB(descriptor([bType, bRef, bMime, [q("size"), token]])), "invalid-record"],
    ),
    ["size 32770, B's original CID, no blob", () => json(descriptor([bType, bRef, bMime, [q("size"), "32770"]]), B_KEY, B_CID), "record-mismatch"],
    ["the final q of B's raw CID changed to r", () => faultB(descriptor([bType, [q("ref"), obj([[q("$link"), q(`${B_RAW.slice(0, -1)}r`)]])], bMime, bSize])), "invalid-record"],
    ["= appended to B's raw CID", () => faultB(descriptor([bType, [q("ref"), obj([[q("$link"), q(`${B_RAW}=`)]])], bMime, bSize])), "invalid-record"],
    ["P ending wgY\\u003d", () => faultP(withP64(`${p64.slice(0, -1)}\\u003d`)), "ok"],
    ["P ending wgY\\u003D", () => faultP(withP64(`${p64.slice(0, -1)}\\u003D`)), "ok"],
    ["P ending wgZ", () => faultP(withP64(`${p64.slice(0, -4)}wgZ`)), "invalid-record"],
    ["P ending wgY==", () => faultP(withP64(`${p64}=`)), "invalid-record"],
    ["P ending wgY and a space", () => faultP(withP64(`${p64.slice(0, -1)} `)), "invalid-record"],
    ["A prefixed by ef bb bf", () => reason(checkJsonCarrier(deliver(cat("efbbbf", bytesOf(A_TEXT)), A_KEY, A_CID))), "invalid-record"],
    ["A prefixed by 0b", () => reason(checkJsonCarrier(deliver(cat("0b", bytesOf(A_TEXT)), A_KEY, A_CID))), "invalid-record"],
    ["A prefixed by c2 a0", () => reason(checkJsonCarrier(deliver(cat("c2a0", bytesOf(A_TEXT)), A_KEY, A_CID))), "invalid-record"],
    ["a second object appended to A", () => faultA(`${A_TEXT}${A_TEXT}`), "invalid-record"],
    ["a NUL appended to A", () => reason(checkJsonCarrier(deliver(cat(bytesOf(A_TEXT), "00"), A_KEY, A_CID))), "invalid-record"],
    ["a comment appended to A", () => faultA(`${A_TEXT} // A`), "invalid-record"],
    [
      "one x in A's base64 replaced by octets c0 af",
      () => reason(checkJsonCarrier(deliver(overlong(), A_KEY, A_CID))),
      "invalid-record",
    ],
    [
      "one x in A's base64 replaced by \\ud800",
      () => {
        const at = a64.indexOf("x");
        return faultA(withP64(`${a64.slice(0, at)}\\ud800${a64.slice(at + 1)}`));
      },
      "invalid-record",
    ],
    ["the collection literal's last 1 changed to 2 in A's JSON", () => faultA(obj([[q("$type"), q("pub.rhizomatic.object2p2")], dataPairs(A)[1]!])), "invalid-record"],
    ["the collection literal's last 1 changed to 2 in B's JSON", () => faultB(obj([[q("$type"), q("pub.rhizomatic.object2p2")], [q("blob"), obj([bType, bRef, bMime, bSize])]])), "invalid-record"],
    ["the descriptor key size changed to sizf in B's JSON", () => faultB(descriptor([bType, bRef, bMime, [q("sizf"), "32769"]])), "invalid-record"],
  ];
  for (const [name, run, expected] of cases) test(`${name}: ${expected}`, () => assert.equal(run(), expected));

  test("the c0 af case carries those octets in place of one x inside the base64 string", () => {
    const bytes = overlong();
    const at = bytes.indexOf(0xc0);
    assert.equal(hx(bytes.subarray(at, at + 2)), "c0af");
    assert.equal(bytes.length, utf8(withP64(a64)).length + 1);
    assert.equal(Buffer.from(bytes).toString("latin1").replace("\xc0\xaf", "x"), withP64(a64));
  });

  test("the collection literal and size key changed in the binary representation: invalid-record", () => {
    const type2 = TYPE.replace(/31$/, "32");
    const a2 = cat(DATA, bstrHead(A.length), A, type2);
    assert.equal(reason(checkCarrier(deliver(a2, A_KEY, recordCid(a2)))), "invalid-record");
    assert.equal(reason(checkCarrier(deliver(a2, A_KEY, A_CID))), "invalid-record");
    const b2 = cat(`a2 64 626c6f62 a4 63 726566 d8 2a 58 25 00 01 55 12 20`, B_KEY, "64 73697a65 19 8001", DESCRIPTOR_TAIL, type2);
    assert.equal(reason(checkCarrier(deliver(b2, B_KEY, recordCid(b2), { blob: B }))), "invalid-record");
    const sizf = cat(`a2 64 626c6f62 a4 63 726566 d8 2a 58 25 00 01 55 12 20`, B_KEY, "64 73697a66 19 8001", DESCRIPTOR_TAIL, TYPE);
    assert.equal(reason(checkCarrier(deliver(sizf, B_KEY, recordCid(sizf), { blob: B }))), "invalid-record");
  });

  describe("one octet ff: two padding characters", () => {
    const FF_KEY = "a8100ae6aa1940d0b663bb31cd466142ebbdbd5187131b92d93818987832eb89";
    const FF_CID = "bafyreidnqmtky77rmtpabx4j75bxrdo2damanbbgxylsmdb26sylri6dvy";
    const literal = `{"$type":"pub.rhizomatic.object2p1","data":{"$bytes":"/w=="}}`;

    test("the binary record and identifiers are as stated", () => {
      const record = cat("a2 64 64617461 41 ff", TYPE);
      assert.equal(key(h("ff")), FF_KEY);
      assert.equal(recordCid(record), FF_CID);
      assert.equal(literal, withP64("/w=="));
    });

    for (const spelling of ["/w==", "/w"]) {
      test(`${spelling} gives the candidate ff; inspection keeps it with invalid-encoding`, () => {
        const delivery = deliver(utf8(withP64(spelling)), FF_KEY, FF_CID);
        const checked = checkJsonCarrier(delivery);
        assert.ok(checked.ok);
        assert.deepEqual(checked.candidate, h("ff"));
        const result = inspectJsonDelivery(delivery);
        assert.ok(!result.ok && result.stage === "member");
        assert.equal(result.reason, "invalid-encoding");
        assert.deepEqual(result.candidate, h("ff"));
      });
    }

    for (const spelling of ["/w=", "/x==", "/x", "_w=="]) {
      test(`${spelling}: invalid-record`, () => assert.equal(json(withP64(spelling), FF_KEY, FF_CID), "invalid-record"));
    }

    test("binary 58 01 ff with a recomputed CID: invalid-record", () => {
      const record = cat("a2 64 64617461 58 01 ff", TYPE);
      assert.equal(reason(checkCarrier(deliver(record, FF_KEY, recordCid(record)))), "invalid-record");
    });
  });
});

describe("every field at every level: omitted, repeated, extra (2-3-at-json.md)", () => {
  // Each level is a list of pairs; a path of indices names one level inside the record.
  type Level = { name: string; pairs: Pairs; wrap: (pairs: Pairs) => string; wrong: Record<string, string> };
  const blobPairsOf = (desc: Pairs, ref: Pairs): Pairs => [
    [q("$type"), q(COLLECTION)],
    [q("blob"), obj(desc.map(([n, v]) => (n === q("ref") ? [n, obj(ref)] : [n, v])))],
  ];
  const DESC = descriptorPairs(B_RAW, "32769");
  const REF: Pairs = [[q("$link"), q(B_RAW)]];
  const levels: (Level & { k: string; cid: string; blob?: Uint8Array })[] = [
    {
      name: "the inline record",
      pairs: dataPairs(A),
      wrap: obj,
      wrong: { [q("$type")]: q("pub.rhizomatic.claim"), [q("data")]: obj([[q("$bytes"), q(b64(P))]]) },
      k: A_KEY,
      cid: A_CID,
    },
    {
      name: "the data object",
      pairs: [[q("$bytes"), q(b64(A))]],
      wrap: (pairs) => obj([[q("$type"), q(COLLECTION)], [q("data"), obj(pairs)]]),
      wrong: { [q("$bytes")]: q(b64(P)) },
      k: A_KEY,
      cid: A_CID,
    },
    {
      name: "the blob record",
      pairs: blobPairsOf(DESC, REF),
      wrap: obj,
      wrong: { [q("$type")]: q("blob"), [q("blob")]: obj(descriptorPairs(M_RAW, "8388608")) },
      k: B_KEY,
      cid: B_CID,
      blob: B,
    },
    {
      name: "the descriptor",
      pairs: DESC,
      wrap: (pairs) => obj([[q("$type"), q(COLLECTION)], [q("blob"), obj(pairs)]]),
      wrong: { [q("$type")]: q("blub"), [q("ref")]: obj([[q("$link"), q(M_RAW)]]), [q("mimeType")]: q("image/png"), [q("size")]: "32770" },
      k: B_KEY,
      cid: B_CID,
      blob: B,
    },
    {
      name: "the ref object",
      pairs: REF,
      wrap: (pairs) => obj(blobPairsOf(DESC, pairs)),
      wrong: { [q("$link")]: q(M_RAW) },
      k: B_KEY,
      cid: B_CID,
      blob: B,
    },
  ];

  for (const level of levels) {
    const check = (text: string): string => json(text, level.k, level.cid, level.blob ? { blob: level.blob } : {});
    test(`${level.name}: the complete level passes`, () => assert.equal(check(level.wrap(level.pairs)), "ok"));
    level.pairs.forEach(([name], i) => {
      test(`${level.name}: ${name} omitted is invalid-record`, () => {
        assert.equal(check(level.wrap(level.pairs.filter((_, j) => j !== i))), "invalid-record");
      });
      test(`${level.name}: ${name} repeated with an identical value is invalid-record`, () => {
        const pairs = [...level.pairs];
        pairs.splice(i + 1, 0, level.pairs[i]!);
        assert.equal(check(level.wrap(pairs)), "invalid-record");
      });
      test(`${level.name}: ${name} repeated, a different value first and the correct value last, is invalid-record`, () => {
        const pairs = [...level.pairs];
        pairs.splice(i, 0, [name, level.wrong[name]!]);
        assert.equal(check(level.wrap(pairs)), "invalid-record");
      });
    });
    test(`${level.name}: an extra field is invalid-record`, () => {
      assert.equal(check(level.wrap([...level.pairs, [q("extra"), q("x")]])), "invalid-record");
      assert.equal(check(level.wrap([[q("$extra"), "{}"], ...level.pairs])), "invalid-record");
    });
  }
});

describe("further JSON faults and precedence (2-3-at-json.md)", () => {
  const a64 = b64(A);
  const withA = (base64: string) => obj([[q("$type"), q(COLLECTION)], [q("data"), obj([[q("$bytes"), q(base64)]])]]);
  const faults: [string, string, string][] = [
    ["an invalid escape \\x", `{"$type":"pub.rhizomatic.object2p1","d\\x61ta":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["a short \\u escape", `{"$type":"pub.rhizomatic.object2p\\u31","data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["an uppercase \\U escape", `{"$type":"pub.rhizomatic.object2p\\U0031","data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["a lone low surrogate escape", `{"$type":"pub.rhizomatic.object2p1\\udc00","data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["a trailing comma in the record", `{"$type":"pub.rhizomatic.object2p1","data":{"$bytes":${q(a64)}},}`, "invalid-record"],
    ["a trailing comma in the data object", `{"$type":"pub.rhizomatic.object2p1","data":{"$bytes":${q(a64)},}}`, "invalid-record"],
    ["a raw control character in a string", `{"$type":"pub.rhizomatic.object2p1\t","data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["a missing colon", `{"$type" "pub.rhizomatic.object2p1","data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["an unterminated string", `{"$type":"pub.rhizomatic.object2p1,"data":{"$bytes":${q(a64)}}}`, "invalid-record"],
    ["an array in place of the record", `[{"$type":"pub.rhizomatic.object2p1","data":{"$bytes":${q(a64)}}}]`, "invalid-record"],
    ["null in place of data", `{"$type":"pub.rhizomatic.object2p1","data":null}`, "invalid-record"],
    ["an empty input", ``, "invalid-record"],
    ["whitespace only", ` \n`, "invalid-record"],
    ["form feed as whitespace", `\f${withA(a64)}`, "invalid-record"],
    ["base64url characters", withA(a64.replaceAll("/", "_")), "invalid-record"],
    ["base64 with an inner space", withA(`${a64.slice(0, 8)} ${a64.slice(8)}`), "invalid-record"],
    ["base64 with an escaped newline", withA(`${a64.slice(0, 8)}\\n${a64.slice(8)}`), "invalid-record"],
    ["base64 with padding in the middle", withA(`${a64.slice(0, 2)}==${a64.slice(4)}`), "invalid-record"],
  ];
  for (const [name, text, expected] of faults) test(`${name}: ${expected}`, () => assert.equal(json(text, A_KEY, A_CID), expected));

  test("a wrong raw link codec (dag-cbor 71) and a wrong hash code in the link: invalid-record", () => {
    for (const prefix of ["01711220", "01551320", "01551221"]) {
      const text = obj(blobPairs(cidOf(prefix, B), "32769"));
      assert.equal(json(text, B_KEY, B_CID, { blob: B }), "invalid-record", prefix);
      assert.equal(json(text, B_KEY, B_CID), "invalid-record", `${prefix}, the blob missing`);
    }
    assert.equal(json(obj(blobPairs(B_RAW.toUpperCase(), "32769")), B_KEY, B_CID), "invalid-record");
    assert.equal(json(obj(blobPairs(B_RAW.slice(0, -1), "32769")), B_KEY, B_CID), "invalid-record");
  });

  test("an oversized inline payload: 32,769 octets in 43,692 characters, and one more group", () => {
    const over = cat(A, xs(32_769 - A.length));
    const exact = b64(over);
    assert.equal(exact.length, 43_692);
    const record = cat(DATA, "59 8001", over, TYPE);
    assert.equal(json(withA(exact), key(over), recordCid(record)), "invalid-record");
    assert.equal(json(withA(b64(cat(over, xs(3)))), key(over), recordCid(record)), "invalid-record");
  });

  const blobB = { blob: B };
  const precedence: [string, () => string, string][] = [
    ["a bad location and malformed JSON", () => json("{", `${B_KEY}\n`, B_CID, blobB), "invalid-location"],
    ["malformed JSON and a wrong CID", () => json(`${B_TEXT},`, B_KEY, A_CID, blobB), "invalid-record"],
    ["a wrong CID and a wrong key", () => json(B_TEXT, I_KEY, A_CID, blobB), "record-mismatch"],
    ["a wrong key and an absent blob", () => json(B_TEXT, I_KEY, B_CID), "member-mismatch"],
    ["a wrong key and a substituted blob", () => json(B_TEXT, I_KEY, B_CID, { blob: I }), "member-mismatch"],
    ["a correct B with no blob", () => json(B_TEXT, B_KEY, B_CID), "blob-unavailable"],
    ["a correct B with a substituted blob of the right length", () => json(B_TEXT, B_KEY, B_CID, { blob: cat(B.subarray(0, -1), "79") }), "blob-mismatch"],
    ["a correct B with a supplied empty blob", () => json(B_TEXT, B_KEY, B_CID, { blob: new Uint8Array(0) }), "blob-mismatch"],
    ["inline A: a wrong key with an unrelated blob", () => json(A_TEXT, P_KEY, A_CID, blobB), "member-mismatch"],
    ["inline A ignores an unrelated blob", () => json(A_TEXT, A_KEY, A_CID, blobB), "ok"],
  ];
  for (const [name, run, expected] of precedence) test(`precedence, ${name}: ${expected}`, () => assert.equal(run(), expected));

  test("precedence ends at the inner refusal: a correct carrier keeps the candidate", () => {
    const gen3 = h(`${HEAD("03")} 82 00 f5 f6`);
    const delivery = deliver(utf8(obj(dataPairs(gen3))), key(gen3), recordCid(inline(gen3)));
    assert.ok(checkJsonCarrier(delivery).ok);
    const result = inspectJsonDelivery(delivery);
    assert.ok(!result.ok && result.stage === "member" && result.reason === "unsupported");
    const broken = inspectJsonDelivery({ ...delivery, cid: A_CID });
    assert.deepEqual(broken, { ok: false, stage: "carrier", reason: "record-mismatch" });
  });

  test("wrong argument kinds throw TypeError", () => {
    const good = deliver(A_JSON, A_KEY, A_CID);
    const bad: unknown[] = [
      null,
      "record",
      { ...good, did: undefined },
      { ...good, collection: 1 },
      { ...good, key: h(A_KEY) },
      { ...good, record: A_TEXT },
      { ...good, record: [...A_JSON] },
      { ...good, cid: undefined },
      { ...good, blob: null },
      { ...good, revision: 7 },
    ];
    for (const input of bad) {
      assert.throws(() => checkJsonCarrier(input as Delivery), TypeError);
      assert.throws(() => inspectJsonDelivery(input as Delivery), TypeError);
    }
    assert.throws(() => prepareJsonRecord("A" as unknown as Uint8Array), TypeError);
  });
});

describe("bounds, budgets and retained bytes (2-3-at-json.md)", () => {
  test("A padded with spaces to exactly the local ceiling passes; one more space throws ExecutionLimit", () => {
    assert.equal(MAX_JSON, 524_288);
    const padded = new Uint8Array(MAX_JSON).fill(0x20);
    padded.set(A_JSON, 1000);
    assert.ok(checkJsonCarrier(deliver(padded, A_KEY, A_CID)).ok);
    const over = new Uint8Array(MAX_JSON + 1).fill(0x20);
    over.set(A_JSON, 1000);
    assert.throws(() => checkJsonCarrier(deliver(over, A_KEY, A_CID)), ExecutionLimit);
    assert.throws(() => inspectJsonDelivery(deliver(over, A_KEY, A_CID)), ExecutionLimit);
    assert.equal(reason(checkJsonCarrier(deliver(over, A_KEY.toUpperCase(), A_CID))), "invalid-location");
    assert.equal(reason(checkJsonCarrier({ ...deliver(over, A_KEY, A_CID), collection: "pub.rhizomatic.claim" })), "invalid-location");
  });

  test("an oversized shared record throws before any snapshot or read of its storage", () => {
    const record = new Uint8Array(new SharedArrayBuffer(MAX_JSON + 1));
    Object.defineProperty(record, "buffer", { get() { assert.fail("accessed the oversized backing store"); } });
    assert.throws(() => checkJsonCarrier(deliver(record, A_KEY, A_CID)), ExecutionLimit);
  });

  test("growth after the size check cannot change the JSON extent", () => {
    const buffer = new SharedArrayBuffer(MAX_JSON, { maxByteLength: MAX_JSON + 1 });
    const record = new Uint8Array(buffer).fill(0x20);
    record.set(A_JSON);
    // Grow the original length-tracking view after the adapter fixes its extent.
    const view = boundedView(record, 0, MAX_JSON);
    assert.ok(view);
    buffer.grow(MAX_JSON + 1);
    assert.equal(view.length, MAX_JSON);
    assert.equal(boundedView(record, 0, MAX_JSON), null);
    const checked = checkJsonCarrier(deliver(view, A_KEY, A_CID));
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);
    assert.equal(buffer.byteLength, MAX_JSON + 1);
  });

  test("an unrelated decoder failure escapes without a record refusal", (t) => {
    const limit = new RangeError("simulated host limit");
    t.mock.method(TextDecoder.prototype, "decode", () => { throw limit; });
    assert.throws(() => inspectJsonDelivery(deliver(A_JSON, A_KEY, A_CID)), (error) => error === limit);
  });

  test("deeply nested invalid input below the ceiling is invalid-record without recursion", () => {
    const depth = 200_000;
    for (const text of [
      `{"data":${"[".repeat(depth)}`,
      `${"{".repeat(depth)}`,
      `{"$type":"${COLLECTION}","data":${'{"$bytes":'.repeat(depth / 10)}`,
      `{"blob":{"ref":${'{"$link":'.repeat(depth / 10)}`,
    ]) {
      assert.ok(text.length < MAX_JSON);
      assert.equal(json(text, A_KEY, A_CID), "invalid-record");
    }
  });

  test("shared storage: JSON in a SharedArrayBuffer gives owned results that survive later writes", () => {
    const shared = (bytes: Uint8Array): Uint8Array => {
      const view = new Uint8Array(new SharedArrayBuffer(bytes.length));
      view.set(bytes);
      return view;
    };
    const record = shared(B_JSON);
    const blob = shared(B);
    const checked = checkJsonCarrier(deliver(record, B_KEY, B_CID, { blob }));
    assert.ok(checked.ok);
    record.fill(0);
    blob.fill(0);
    assert.ok(!(checked.candidate.buffer instanceof SharedArrayBuffer));
    assert.deepEqual(checked.candidate, B);
    const inlineRecord = shared(A_JSON);
    const inlineChecked = inspectJsonDelivery(deliver(inlineRecord, A_KEY, A_CID));
    inlineRecord.fill(0x20);
    assert.ok(inlineChecked.ok);
    assert.deepEqual(inlineChecked.member, A);
    const prepared = prepareJsonRecord(shared(P));
    assert.ok(prepared.ok);
    assert.deepEqual(JSON.parse(Buffer.from(prepared.json).toString()), JSON.parse(P_TEXT));
  });

  test("caller bytes changed after return leave the retained evidence unchanged", () => {
    const record = new Uint8Array(P_JSON);
    const checked = checkJsonCarrier(deliver(record, P_KEY, P_CID));
    record.fill(0x20);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, P);
    const member = new Uint8Array(A);
    const prepared = prepareJsonRecord(member);
    member.fill(0);
    assert.ok(prepared.ok);
    assert.deepEqual(JSON.parse(Buffer.from(prepared.json).toString()), JSON.parse(A_TEXT));
    assert.deepEqual(prepared.record, vector("at/assertion.cbor"));
    prepared.json.fill(0);
    assert.deepEqual(prepared.record, vector("at/assertion.cbor"));
  });

  test("a caller subarray method cannot substitute the bytes read", () => {
    const record = cat("20", A_JSON, "20").subarray(1, 1 + A_JSON.length);
    Object.defineProperty(record, "subarray", { value: () => P_JSON });
    const checked = checkJsonCarrier(deliver(record, A_KEY, A_CID));
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);
  });

  test("each field is read once, before any check", () => {
    let reads = 0;
    const counted = {
      ...deliver(A_JSON, A_KEY, A_CID),
      get record() {
        reads += 1;
        return reads === 1 ? A_JSON : new Uint8Array(0);
      },
    };
    assert.ok(checkJsonCarrier(counted).ok);
    assert.equal(reads, 1);
  });

  test("route costs: the binary record and member are hashed, never the JSON", () => {
    const inlineWork = new Work();
    assert.ok(checkJsonCarrier(deliver(A_JSON, A_KEY, A_CID), inlineWork).ok);
    // Copies: the decoded text, the rebuilt 118-octet record and the 78-octet member. Framing:
    // the JSON text and the 40 octets of the record layout around the payload.
    assert.deepEqual(
      [inlineWork.hashed, inlineWork.copied, inlineWork.retained, inlineWork.framed],
      [118 + 78, A_JSON.length + 118 + 78, 78, A_JSON.length + 40],
    );
    const blobWork = new Work();
    assert.ok(checkJsonCarrier(deliver(B_JSON, B_KEY, B_CID, { blob: B }), blobWork).ok);
    assert.deepEqual([blobWork.hashed, blobWork.copied], [138 + 32_769, B_JSON.length + 138 + 32_769]);
    const refused = new Work();
    checkJsonCarrier(deliver(B_JSON, B_KEY, B_CID, { blob: B.subarray(1) }), refused);
    assert.deepEqual([refused.hashed, refused.copied], [138, B_JSON.length + 138], "a wrong blob length is refused before any blob copy");
    const prepared = new Work();
    const result = prepareJsonRecord(A, prepared);
    assert.ok(result.ok);
    assert.deepEqual([prepared.copied, prepared.hashed], [78 + 118 + result.json.length, 78 + 78 + 118]);
  });

  describe("the fraction budget per JSON record (2-1-fractions.md)", () => {
    const big = (magnitude: string): string => `c2 59 ${(magnitude.length / 2).toString(16).padStart(4, "0")} ${magnitude}`;
    const body = (role: string, n: string, d: string): Uint8Array => h(`${HEAD("02").replace(/83 6178$/, `83 ${role}`)} 83 01 ${n} ${d} f6`);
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
    const recordOf = (member: Uint8Array): Delivery => deliver(utf8(obj(dataPairs(member))), key(member), recordCid(inline(member)));

    test("the Fibonacci body: a wrong CID fails first; the carrier passes; inspection stops", () => {
      assert.equal(FIB.length, 2_169);
      assert.deepEqual(inspectJsonDelivery({ ...recordOf(FIB), cid: A_CID }), { ok: false, stage: "carrier", reason: "record-mismatch" });
      const checked = checkJsonCarrier(recordOf(FIB));
      assert.ok(checked.ok);
      assert.deepEqual(checked.candidate, FIB);
      assert.throws(() => inspectJsonDelivery(recordOf(FIB)), ExecutionLimit);
      assert.throws(() => prepareJsonRecord(FIB), ExecutionLimit);
    });

    test("two JSON records each using the exact budget both pass with fresh budgets", () => {
      assert.equal(key(EXACT_X), "3db4442c20a42522f6e06481229bfe1052a502ddd19344c1abba155c1ecf28c8");
      for (const member of [EXACT_X, EXACT_Y]) {
        const work = new Work();
        assert.ok(inspectJsonDelivery(recordOf(member), work).ok);
        assert.equal(work.fractions, 1_048_576);
        const prepared = prepareJsonRecord(member);
        assert.ok(prepared.ok);
      }
    });

    test("an earlier valid claim still verifies after a JSON record stops", () => {
      const a = inspectJsonDelivery(deliver(A_JSON, A_KEY, A_CID));
      const p = inspectJsonDelivery(deliver(P_JSON, P_KEY, P_CID));
      assert.ok(a.ok && p.ok);
      assert.throws(() => inspectJsonDelivery(recordOf(FIB)), ExecutionLimit);
      const result = receiveClaim([encodeFile([a.member, p.member]).bytes], h(A_KEY));
      assert.ok(result.ok);
      assert.deepEqual(result.signers, [h(K)]);
    });
  });
});
