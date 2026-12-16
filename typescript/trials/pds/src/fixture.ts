// Step 1 of docs/alg2/2-5-local-pds.md: check the exact claim file, the member identities, the
// proof and both prepared records against spec/alg2/17-at-records.md §1 and
// vectors/alg2/at-records.md §1 before anything is written. Nothing is signed or regenerated.
// The expected values are transcribed from the brief and the vector table, never computed by the
// witness and then trusted.

import { createHash } from "node:crypto";
import { COLLECTION, inspectMember, prepareJsonRecord, readFile, verifyProof, vector } from "./witness.ts";

export const CLAIM_SHA256 = "29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa";
export const CLAIM_OCTETS = 278;
/** The claimed author K. */
export const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";

export interface Member {
  /** The fixture name, for the report and the request log. */
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly key: string;
  readonly cid: string;
  /** The canonical binary record and the prepared AT JSON record value. */
  readonly record: Uint8Array;
  readonly json: Uint8Array;
}

/** A member carried as a blob: its raw CID in Text, from the key. */
export interface BlobMember extends Member {
  readonly rawCid: string;
}

export interface Fixture {
  readonly claim: Uint8Array;
  readonly A: Member;
  readonly P: Member;
}

const EXPECTED = {
  A: {
    octets: 78,
    recordOctets: 118,
    key: "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655",
    cid: "bafyreibkvuqtzrbzg2ekuq55vh6c2qj2tbw76vm2x37bwybwqcxec6icuy",
    file: "at/assertion.cbor",
  },
  P: {
    octets: 167,
    recordOctets: 207,
    key: "a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff",
    cid: "bafyreidojqf3wujja6lzgylce6jewavrlbk5vwxphqeb5mvyopsfdv7zku",
    file: "at/proof.cbor",
  },
} as const;

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const digest = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

function fail(what: string): never {
  throw new Error(`fixture check failed: ${what}`);
}

/** Reads and checks the fixture. Throws on any difference. */
export function checkFixture(): Fixture {
  const claim = vector("files/claim.cbor");
  if (claim.length !== CLAIM_OCTETS) fail("claim.cbor length");
  if (digest(claim) !== CLAIM_SHA256) fail("claim.cbor SHA-256");
  const file = readFile(claim);
  if (!file.ok || file.members.length !== 2) fail("claim.cbor is not a two-member file");
  // File order sorts by octets: P (86…) before A (88…).
  const [p, a] = file.members as [Uint8Array, Uint8Array];
  const members = { A: a, P: p };
  const out: Partial<Record<"A" | "P", Member>> = {};
  for (const name of ["A", "P"] as const) {
    const bytes = members[name];
    const expected = EXPECTED[name];
    if (bytes.length !== expected.octets) fail(`${name} octets`);
    if (digest(bytes) !== expected.key) fail(`${name} record key`);
    const prepared = prepareJsonRecord(bytes);
    if (!prepared.ok || prepared.blob !== null) fail(`${name} is not an inline record`);
    if (prepared.collection !== COLLECTION) fail(`${name} collection`);
    if (prepared.key !== expected.key) fail(`${name} prepared key`);
    if (prepared.cid !== expected.cid) fail(`${name} prepared record CID`);
    if (prepared.record.length !== expected.recordOctets) fail(`${name} record octets`);
    if (hex(prepared.record) !== hex(vector(expected.file))) fail(`${name} record differs from ${expected.file}`);
    // The literal layout of at-records.md §1: data with a byte string head, then $type.
    const head = name === "A" ? "a26464617461584e" : "a2646461746158a7";
    if (!hex(prepared.record).startsWith(head)) fail(`${name} record layout`);
    out[name] = { name, bytes, key: expected.key, cid: expected.cid, record: prepared.record, json: prepared.json };
  }
  // The proof is P over A by K, and K is the claimed author.
  const verified = verifyProof(out.A!.bytes, out.P!.bytes);
  if (!verified.ok || hex(verified.signer) !== K || !verified.supportsAuthor) fail("P does not verify A under K");
  if (hex(verified.ref) !== EXPECTED.A.key) fail("P names another Ref");
  if (out.A!.record.length + out.P!.record.length !== 325) fail("record total");
  return { claim, A: out.A!, P: out.P! };
}

// ---------------------------------------------------------------------------------------------
// Slice 2.6 (docs/alg2/2-6-signed-blob.md, "One selection"): Large, its detached Proof and the
// expected 32,970-octet file, from vectors/alg2/at-records.md §5. Large is constructed from A by
// the stated replacement. Proof is taken from its inline record fixture. Nothing is signed. The
// expected values are the literals of the vector tables and the brief.

export const LARGE_FILE_OCTETS = 32_970;
export const LARGE_FILE_SHA256 = "efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583";
/** 17 §1 with size 32,770 in place of 32,769: a self-consistent record CID at Large's key. */
export const SIZE_32770_CID = "bafyreicgnudr2fsdwxnwowhhopyp5xs5gqjdy3vzk743rqkzq3y5m4hgee";

const EXPECTED_BLOB = {
  Large: {
    octets: 32_769,
    recordOctets: 138,
    key: "a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6",
    cid: "bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali",
    raw: "bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy",
  },
  Marked: {
    octets: 32_769,
    recordOctets: 138,
    key: "a67a0a8866bca5789e2f93888539dd3ce03bcbb5ed3cd4d079cc07496aa49003",
    cid: "bafyreif34hekg6o3dfaukti3mplshmnrww52zcjhfxl4fhrmsmsgtkcruq",
    raw: "bafkreifgpifiqzv4uv4j4l4trccttxj44a54xnpnhtkna6oma5ewvjeqam",
  },
  Proof: {
    octets: 167,
    recordOctets: 207,
    key: "a2b57497d4d3daff9bb1e125decc6d9ce17ba0ee9e308ab1028b6f1f0c2eb688",
    cid: "bafyreihhpcz65fmfjlzuld6yriazyza4zevvlrxi6h45wdd5eip5flaufi",
  },
} as const;

/** Lowercase RFC 4648 base32 without padding. */
function base32(bytes: Uint8Array): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const octet of bytes) {
    buffer = ((buffer << 8) | octet) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  return out;
}

/** 17 §2: the raw CID in Text for the member whose SHA-256 is the record key. */
export function rawCid(key: string): string {
  if (!/^[0-9a-f]{64}$/.test(key)) throw new TypeError("a record key is 64 lowercase hex digits");
  return `b${base32(Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), Buffer.from(key, "hex")]))}`;
}

export interface BlobFixture {
  readonly Large: BlobMember;
  readonly Marked: BlobMember;
  readonly Proof: Member;
  /** Proof followed by Large in one chapter 16 file, built from the literal headers. */
  readonly file: Uint8Array;
}

function replaceOnce(bytes: Uint8Array, from: number[], to: Uint8Array): Uint8Array {
  const buffer = Buffer.from(bytes);
  const at = buffer.indexOf(Buffer.from(from));
  if (at < 0 || buffer.indexOf(Buffer.from(from), at + 1) >= 0) fail("A's Bool target is not present exactly once");
  return new Uint8Array(Buffer.concat([buffer.subarray(0, at), to, buffer.subarray(at + from.length)]));
}

/** Checks Large, Marked, Proof and the expected file against §5 and the brief. Throws on any difference. */
export function checkBlobFixture(fx: Fixture): BlobFixture {
  // Large: A with `82 00 f5` replaced by `82 02`, `79 7fb1` and 32,689 ASCII x.
  const text = Buffer.concat([Buffer.from([0x82, 0x02, 0x79, 0x7f, 0xb1]), Buffer.alloc(32_689, 0x78)]);
  const large = replaceOnce(fx.A.bytes, [0x82, 0x00, 0xf5], text);
  // Marked: octets 128 through 131 of Large replaced by ASCII DICM.
  const marked = new Uint8Array(large);
  marked.set(Buffer.from("DICM", "ascii"), 128);
  // Proof: the exact 167 octets inside its inline record fixture, `a2 64 data 58 a7` then $type.
  const proofRecord = vector("at/large-proof-record.cbor");
  if (hex(proofRecord.subarray(0, 8)) !== "a2646461746158a7") fail("Proof record layout");
  const proof = proofRecord.slice(8, 8 + EXPECTED_BLOB.Proof.octets);

  const out: Partial<Record<"Large" | "Marked" | "Proof", Member & { rawCid?: string }>> = {};
  for (const [name, bytes] of [["Large", large], ["Marked", marked], ["Proof", proof]] as const) {
    const expected = EXPECTED_BLOB[name];
    if (bytes.length !== expected.octets) fail(`${name} octets`);
    if (digest(bytes) !== expected.key) fail(`${name} record key`);
    const prepared = prepareJsonRecord(bytes);
    if (!prepared.ok || prepared.collection !== COLLECTION || prepared.key !== expected.key) fail(`${name} prepared key`);
    if (prepared.cid !== expected.cid) fail(`${name} prepared record CID`);
    if (prepared.record.length !== expected.recordOctets) fail(`${name} record octets`);
    if ("raw" in expected) {
      if (prepared.blob === null || prepared.blob.cid !== expected.raw || rawCid(expected.key) !== expected.raw) {
        fail(`${name} raw CID`);
      }
      if (!Buffer.from(prepared.blob.bytes).equals(bytes)) fail(`${name} blob bytes`);
      // The literal blob layout of 17 §2: blob, ref, tag 42 on 00 and the raw CID, size 19 8001.
      const head = `a264626c6f62a463726566d82a582500${Buffer.from(rawCidBytes(expected.key)).toString("hex")}6473697a65198001`;
      if (!hex(prepared.record).startsWith(head)) fail(`${name} record layout`);
      out[name] = { name, bytes, key: expected.key, cid: expected.cid, record: prepared.record, json: prepared.json, rawCid: expected.raw };
    } else {
      if (prepared.blob !== null) fail(`${name} is not an inline record`);
      if (!Buffer.from(prepared.record).equals(proofRecord)) fail(`${name} record differs from at/large-proof-record.cbor`);
      out[name] = { name, bytes, key: expected.key, cid: expected.cid, record: prepared.record, json: prepared.json };
    }
  }
  if (!Buffer.from(out.Large!.record).equals(vector("at/large-record.cbor"))) fail("Large record differs from at/large-record.cbor");
  // Proof verifies against Large under K and names Large's Ref. It cannot verify against Marked.
  const verified = verifyProof(large, proof);
  if (!verified.ok || hex(verified.signer) !== K || !verified.supportsAuthor) fail("Proof does not verify Large under K");
  if (hex(verified.ref) !== EXPECTED_BLOB.Large.key) fail("Proof names another Ref");
  if (verifyProof(marked, proof).ok) fail("Proof verifies against Marked");
  // Chapter 16 §1: 84, Text rhizomatic.file, 2, Text preview.1, two items: 58 a7 Proof, 59 8001 Large.
  const file = new Uint8Array(
    Buffer.concat([
      Buffer.from([0x84, 0x6f]),
      Buffer.from("rhizomatic.file", "ascii"),
      Buffer.from([0x02, 0x69]),
      Buffer.from("preview.1", "ascii"),
      Buffer.from([0x82, 0x58, 0xa7]),
      proof,
      Buffer.from([0x59, 0x80, 0x01]),
      large,
    ]),
  );
  if (file.length !== LARGE_FILE_OCTETS || digest(file) !== LARGE_FILE_SHA256) fail("the expected Large file");
  return { Large: out.Large as BlobMember, Marked: out.Marked as BlobMember, Proof: out.Proof!, file };
}

function rawCidBytes(key: string): Uint8Array {
  return Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), Buffer.from(key, "hex")]);
}

// ---------------------------------------------------------------------------------------------
// Slice 2.7 (docs/alg2/2-7-server-size.md, "Change one setting"): Inline, Maximum and Over from
// vectors/alg2/at-records.md §5. Each is A with its Bool target `82 00 f5` replaced by `82 02`, a
// Text header and that many ASCII x. They are bodies without proofs. The expected identifiers are
// the literals of the §5 tables, which Astra derived by hand. Generated locally and compared
// before any write.

/** The service's default upload limit in @atproto/pds 0.7.1 (config.js: 5 * 1024 * 1024). */
export const DEFAULT_UPLOAD_LIMIT = 5_242_880;
/** The raised setting of this slice: blobUploadLimit in the settings given to envToCfg. */
export const RAISED_UPLOAD_LIMIT = 8_388_608;

const EXPECTED_SIZE = {
  Inline: {
    header: [0x79, 0x7f, 0xb0],
    count: 32_688,
    octets: 32_768,
    recordOctets: 32_809,
    key: "df11f6a4f5d9f5b0400148517fafd630e019cb53f8b248e41090110223813504",
    cid: "bafyreih2oyli73p324kwcerqteezflabqyjwrvk5avyyuee6qvznkfhgmy",
  },
  Maximum: {
    header: [0x7a, 0x00, 0x7f, 0xff, 0xae],
    count: 8_388_526,
    octets: 8_388_608,
    recordOctets: 140,
    key: "91cd7ed046c9450c1051bb63a087d64f36bdde2bab51c796721a953eb1ce7b6d",
    cid: "bafyreiemklo3bpndz6bn52fqgaouzx6h5wxnqq55vtr6kr2qygz2prgen4",
    raw: "bafkreierzv7narwjiugbaun3moqipvspg2654k5lkhdzm4q2su7ldtt3nu",
  },
  Over: {
    header: [0x7a, 0x00, 0x7f, 0xff, 0xaf],
    count: 8_388_527,
    octets: 8_388_609,
    key: "e0a2f275f8b2e0ec3e3c9652657297f2596850b3bd22b6cc2e5a6a1572f9dbac",
  },
} as const;

export interface SizeFixture {
  readonly Inline: Member;
  readonly Maximum: BlobMember;
  /** A valid assertion the carrier cannot prepare: its octets and Ref only. */
  readonly Over: { readonly name: "Over"; readonly bytes: Uint8Array; readonly ref: string };
}

function sized(fx: Fixture, header: readonly number[], count: number): Uint8Array {
  return replaceOnce(fx.A.bytes, [0x82, 0x00, 0xf5], Buffer.concat([Buffer.from([0x82, 0x02, ...header]), Buffer.alloc(count, 0x78)]));
}

/** Checks Inline, Maximum and Over against §5. Throws on any difference. */
export function checkSizeFixture(fx: Fixture): SizeFixture {
  const inline = sized(fx, EXPECTED_SIZE.Inline.header, EXPECTED_SIZE.Inline.count);
  const maximum = sized(fx, EXPECTED_SIZE.Maximum.header, EXPECTED_SIZE.Maximum.count);
  const over = sized(fx, EXPECTED_SIZE.Over.header, EXPECTED_SIZE.Over.count);

  const e = EXPECTED_SIZE.Inline;
  if (inline.length !== e.octets || digest(inline) !== e.key) fail("Inline octets or key");
  const pi = prepareJsonRecord(inline);
  if (!pi.ok || pi.blob !== null || pi.key !== e.key || pi.cid !== e.cid || pi.record.length !== e.recordOctets) fail("Inline record");
  if (pi.outcome.kind !== "body") fail("Inline is not a body");

  const m = EXPECTED_SIZE.Maximum;
  if (maximum.length !== m.octets || digest(maximum) !== m.key) fail("Maximum octets or key");
  const pm = prepareJsonRecord(maximum);
  if (!pm.ok || pm.key !== m.key || pm.cid !== m.cid || pm.record.length !== m.recordOctets) fail("Maximum record");
  if (pm.blob === null || pm.blob.cid !== m.raw || rawCid(m.key) !== m.raw || !Buffer.from(pm.blob.bytes).equals(maximum)) fail("Maximum raw CID");
  if (pm.outcome.kind !== "body") fail("Maximum is not a body");
  // 17 §2 with the four-octet size head 1a 00800000.
  const head = `a264626c6f62a463726566d82a582500${Buffer.from(rawCidBytes(m.key)).toString("hex")}6473697a651a00800000`;
  if (!hex(pm.record).startsWith(head)) fail("Maximum record layout");

  const o = EXPECTED_SIZE.Over;
  if (over.length !== o.octets || digest(over) !== o.key) fail("Over octets or Ref");
  // A valid assertion: inspection accepts the body at its Ref. The carrier cannot prepare it.
  const inspected = inspectMember(over);
  if (inspected.kind !== "body" || hex(inspected.ref) !== o.key) fail("Over is not a valid assertion at its Ref");
  const po = prepareJsonRecord(over);
  if (po.ok || po.reason !== "unavailable") fail("the carrier prepares Over");

  return {
    Inline: { name: "Inline", bytes: inline, key: e.key, cid: e.cid, record: pi.record, json: pi.json },
    Maximum: { name: "Maximum", bytes: maximum, key: m.key, cid: m.cid, record: pm.record, json: pm.json, rawCid: m.raw },
    Over: { name: "Over", bytes: over, ref: o.key },
  };
}

// ---------------------------------------------------------------------------------------------
// Slice 2.8 (docs/alg2/2-8-media.md): B and B-marked from vectors/alg2/at-records.md §§2 and 7,
// beside Large and Marked of §5. All four have 32,769 octets. B is the literal §2 recipe: the 30
// octets of a standalone Text value, the header 79 7fe0 and 32,736 ASCII x. B-marked replaces its
// octets 128 through 131 with ASCII DICM. B and B-marked are upload probes only: this witness cannot
// inspect standalone typed values, so their identifiers are checked here without it, against the
// literals of §§2 and 7, and their records are never created. Their record bytes come from the
// fixture at/blob.cbor and, for B-marked, from replacing just the 32 digest octets in it.

/** The 30 octets that open B, from §2. */
const VALUE_HEAD = "85707268697a6f6d617469632e76616c75650269707265766965772e3102";

const EXPECTED_MEDIA = {
  B: {
    key: "ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434",
    raw: "bafkreihoao6pod72oygx6ljbdjln4bpiqc75bbntnuqgwcesm3boo6pegq",
    cid: "bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju",
  },
  "B-marked": {
    key: "d5eb71e67b9621d9490ef59475ca687c437fc69e239d3c76f33c3f15469c0033",
    raw: "bafkreigv5ny6m64wehmusdxvsr24u2d4in74nhrdtu6hn4z4h4kunhaagm",
    cid: "bafyreif2sf5scjot6tbcwcnyiikz36mnbnf52fhtmlkjizpvyhxn7orxw4",
  },
} as const;

/** An upload probe: exact octets and their identifiers. Never a record, never admitted evidence. */
export interface ProbeMember {
  readonly name: "B" | "B-marked";
  readonly bytes: Uint8Array;
  readonly key: string;
  readonly rawCid: string;
  /** The record CID the prepared record would have. No record is ever created. */
  readonly cid: string;
}

export interface MediaFixture {
  readonly B: ProbeMember;
  readonly BMarked: ProbeMember;
}

/** 17 §2: the record CID in Text of the exact record bytes. */
function recordCid(record: Uint8Array): string {
  const digestBytes = createHash("sha256").update(record).digest();
  return `b${base32(Buffer.concat([Buffer.from([0x01, 0x71, 0x12, 0x20]), digestBytes]))}`;
}

/**
 * Checks the four 32,769-octet inputs before any write: Large and Marked again by length, key, raw
 * CID and record CID, then B and B-marked against §§2 and 7. Throws on any difference.
 */
export function checkMediaFixture(bx: BlobFixture): MediaFixture {
  for (const [name, member] of [["Large", bx.Large], ["Marked", bx.Marked]] as const) {
    const expected = EXPECTED_BLOB[name];
    if (member.bytes.length !== 32_769 || digest(member.bytes) !== expected.key || member.key !== expected.key) fail(`${name} key`);
    if (member.rawCid !== expected.raw || rawCid(member.key) !== expected.raw) fail(`${name} raw CID`);
    if (member.cid !== expected.cid || recordCid(member.record) !== expected.cid) fail(`${name} record CID`);
  }
  const b = new Uint8Array(Buffer.concat([Buffer.from(VALUE_HEAD, "hex"), Buffer.from([0x79, 0x7f, 0xe0]), Buffer.alloc(32_736, 0x78)]));
  const marked = new Uint8Array(b);
  if (hex(marked.subarray(128, 132)) !== "78787878") fail("B octets 128 through 131 are not x");
  marked.set(Buffer.from("DICM", "ascii"), 128);
  const record = vector("at/blob.cbor");
  if (record.length !== 138) fail("at/blob.cbor length");
  const out: Partial<Record<"B" | "B-marked", ProbeMember>> = {};
  for (const [name, bytes] of [["B", b], ["B-marked", marked]] as const) {
    const expected = EXPECTED_MEDIA[name];
    if (bytes.length !== 32_769) fail(`${name} octets`);
    if (digest(bytes) !== expected.key) fail(`${name} record key`);
    if (rawCid(expected.key) !== expected.raw) fail(`${name} raw CID`);
    // B's record is the fixture. B-marked's differs only in the 32 digest octets of its link.
    const own = new Uint8Array(record);
    own.set(Buffer.from(expected.key, "hex"), 20);
    const head = `a264626c6f62a463726566d82a582500${hex(rawCidBytes(expected.key))}6473697a65198001`;
    if (!hex(own).startsWith(head)) fail(`${name} record layout`);
    if (name === "B" && !Buffer.from(own).equals(record)) fail("B record differs from at/blob.cbor");
    if (recordCid(own) !== expected.cid) fail(`${name} record CID`);
    out[name] = { name, bytes, key: expected.key, rawCid: expected.raw, cid: expected.cid };
  }
  return { B: out.B!, BMarked: out["B-marked"]! };
}

// ---------------------------------------------------------------------------------------------
// Slice 2.9 (docs/alg2/2-9-inline-retry.md): the descriptor case of vectors/alg2/at-records.md §4,
// "An uncertain create at A's key". B's 138-octet record of §2 (at/blob.cbor) with size 32,769 kept
// and only the 32 digest octets of its raw link replaced by A's key. The expected raw CID and record
// CID are the literals of §4. Used by the controls only: it never reaches the service.

export const DESCRIPTOR_RAW_CID = "bafkreihdoiecqdgaflnrwsvfxod63al6vdqllsqyul26r5bmrf6dmubgku";
export const DESCRIPTOR_RECORD_CID = "bafyreienwjtrng4ullf5deubzehxpsv7qprsy6vo54ej24ha7qoua4joee";

export interface DescriptorFixture {
  /** The binary record. */
  readonly record: Uint8Array;
  /** The AT JSON record value of the same record, as a getRecord reply carries it. */
  readonly json: string;
  readonly rawCid: string;
  readonly cid: string;
}

/** Builds and checks the descriptor at A's key. Throws on any difference. */
export function checkDescriptorFixture(fx: Fixture): DescriptorFixture {
  const record = new Uint8Array(vector("at/blob.cbor"));
  if (record.length !== 138) fail("at/blob.cbor length");
  const head = `a264626c6f62a463726566d82a582500${hex(rawCidBytes(EXPECTED_MEDIA.B.key))}6473697a65198001`;
  if (!hex(record).startsWith(head)) fail("at/blob.cbor layout");
  record.set(Buffer.from(fx.A.key, "hex"), 20);
  const expectedHead = `a264626c6f62a463726566d82a582500${hex(rawCidBytes(fx.A.key))}6473697a65198001`;
  if (!hex(record).startsWith(expectedHead)) fail("descriptor layout");
  if (rawCid(fx.A.key) !== DESCRIPTOR_RAW_CID) fail("descriptor raw CID");
  if (recordCid(record) !== DESCRIPTOR_RECORD_CID) fail("descriptor record CID");
  const json = `{"blob":{"$type":"blob","ref":{"$link":"${DESCRIPTOR_RAW_CID}"},"mimeType":"application/octet-stream","size":32769},"$type":"${COLLECTION}"}`;
  return { record, json, rawCid: DESCRIPTOR_RAW_CID, cid: DESCRIPTOR_RECORD_CID };
}
