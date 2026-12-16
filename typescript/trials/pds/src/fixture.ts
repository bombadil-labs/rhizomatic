// Step 1 of docs/alg2/2-5-local-pds.md: check the exact claim file, the member identities, the
// proof and both prepared records against spec/alg2/17-at-records.md §1 and
// vectors/alg2/at-records.md §1 before anything is written. Nothing is signed or regenerated.
// The expected values are transcribed from the brief and the vector table, never computed by the
// witness and then trusted.

import { createHash } from "node:crypto";
import { COLLECTION, prepareJsonRecord, readFile, verifyProof, vector } from "./witness.ts";

export const CLAIM_SHA256 = "29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa";
export const CLAIM_OCTETS = 278;
/** The claimed author K. */
export const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";

export interface Member {
  readonly name: "A" | "P";
  readonly bytes: Uint8Array;
  readonly key: string;
  readonly cid: string;
  /** The canonical binary record and the prepared AT JSON record value. */
  readonly record: Uint8Array;
  readonly json: Uint8Array;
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
