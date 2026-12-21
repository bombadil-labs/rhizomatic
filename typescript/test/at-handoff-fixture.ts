// Independent inputs and expectations for slice 4.26 (docs/alg2/4-26-at-handoff.md): One at Withdraw
// carried over AT records from two stipulated locations, recovered by a reader that chose its own
// keys, then checked (4.22 checkOne) and forked (4.23 forkCheck). Nothing here reads
// withdrawal.cbor, runs a witness operation at module load or takes a value from witness output:
// ./at-handoff-generate.ts imports this module with withdrawal.cbor blocked.
//
// Derivations, written from the vectors before any witness run and kept for the later Rust export.
// A hand script using only SHA-256, a hand CBOR walk and a hand base32 reproduced every number of
// at-records §8 from withdrawal.cbor and withdraw-keys.bin before this slice ran the witness
// (scratch derive.mjs; the same recipes are the hand helpers below).
//
// D1 Members (files §5): 54, file order 0 Replay, 1 policy, 2 One, 3–50 bodies, 51 evaluation
//    (11,856 octets, the largest), 52 Basis, 53 root. 41,674 member octets, 173 framing, 41,847.
// D2 Keys (at-records §8): withdraw-keys.bin holds 1,728 octets, the 54 member digests in file order,
//    one per 32 octets; its SHA-256 is files §6's withdrawal string 17d16635…. The reader's keys are
//    the lowercase hex of each. The order has no force: reversing it must change nothing recovered.
// D3 Records (17 §§1–2): every member is at most 32,768 octets, so every record is data, despite the
//    41,847-octet file. Record = a2 64 "data" Bstr(M) 65 "$type" 78 18 COLLECTION: 38 octets plus the
//    Bstr head, 58 nn for 19 members under 256 octets, 59 nnnn for the other 35. 41,674 + 54 × 38 +
//    19 × 2 + 35 × 3 = 43,869. JSON spells {"$type":"…","data":{"$bytes":"<padded base64>"}}: 57 octets
//    plus the base64. Record CID = 01 71 12 20 ‖ SHA-256(binary record), even for a JSON delivery.
//    The concatenations: binary 43,869 at 4320136c…, the 36-octet CIDs 1,944 at 7c742399…, JSON
//    58,698 at 44107379…. Members 21 and 24 are 302 octets each: binary 343, JSON 461, CIDs
//    bafyreidvyvxi… and bafyreighwr4t….
// D4 The stream (at-records §8, "Two locations"): arrivals count from zero. X sends positions 53 down
//    to 0 except 21 (arrivals 0–52: position p arrives at 53 − p above 21 and 52 − p below), then Y
//    sends 24 (53) and 21 (54), then X sends 21 (55). Even arrivals binary, odd JSON. So 21 arrives at
//    54 (Y, binary) and 55 (X, JSON); 24 at 29 (X, JSON) and 53 (Y, JSON); O1 (50) at 3; receipt 44
//    at 9; receipt 47 at 6. Prefixes: 53 arrivals 50,233 record octets, 41,372 member octets with
//    copies, 53 distinct, 21 missing; 54: 50,694, 41,674, 53, 21 missing; 55: 51,037, 41,976, 54,
//    none; 56: 51,498, 42,278, 54, none. Whole stream 51,498 at 59a01974…; the file position per
//    arrival (56 octets) at 5a7fc028…; per member in file order the count then its arrivals
//    ascending (110 octets: 54 counts and 56 positions) at 1279fc33…, with 02 36 37 at 21 and
//    02 1d 35 at 24.
// D5 Recovery: at 53 and 54 the selection lacks 21; the available 53 members give the 41,542-octet
//    subset at 16f1de7e… (handoff §6), which is never the complete selection. At 55 and 56 the exact
//    file, 41,847 at fe562ead…. Requiring X alone: missing 21 until 56. Removing 21 from the keys:
//    53 keys complete, the same 41,542-octet subset, which fails the exact file check.
// D6 Work at each prefix n (one attempt, one inspection and one insertion per arrival, one bucket per
//    distinct key, one lookup per selected key, one visit per candidate found, one position returned
//    per permitted location): equal copies compare the whole 302 octets once each (24 at 53; 21 at
//    55). n = 53: 53 attempts, 53 buckets, 0 copies; 54 lookups, 53 visits, 53 positions.
//    n = 54: 1 copy (302 octets); 53 visits, 54 positions. n = 55: 54 buckets, 1 copy; 54 visits, 55
//    positions. n = 56: 2 copies (604 octets); 54 visits, 56 positions.
// D7 The checks (handoff §§6–7, replay §11, 4.22–4.23 fixtures): on the subset One is unverified; a
//    separately granted fresh run refuses incomplete at instructions[24] with the 66-octet refusal at
//    2f651451…; the fork with Two granted gives One unverified, Two refused with that same refusal,
//    no comparison, status 1. On the exact file One verifies (Answer 248 at cbfc9fc9…, Candidates 506
//    at 87e298d2…) and Two succeeds (Answer 141 at cc72f6f5…, Candidates 258 at b3c9a9d2…); One → Two
//    is 506 octets at ceabf842…, only removedVerdicts. 22 uses over 21 entries in the order of
//    program-bytes §13 (4.23 fixture): 18 20 19 6 13 14 7 8 15 16 10 2 9 1 17 5 7 0 11 3 12 4. Both
//    keep a with count 1 through instruction 25; the first different result is at 28.
// D8 Tracing (replay §11, files §6): entry 4 (A) has observation 21 under evaluation proof 14 and
//    receipt 44 under proof 40; entry 12 (M) observation 24 under 13 and receipt 47 under 22. Proof
//    14 names member 21 and is J's; 40 names 44 and is K's. Entries 18–20 (R body, pointers, proof of
//    O1) have observations 11, 18, 16, receipts 34, 41, 39 and row bodies [50], [50, 50], [50].
//    Evaluation authentications: 42, 21 by J (observations) and 21 by K (receipts) (handoff §4).
// D9 B (at-records §2): the 30-octet Text prefix, 79 7fe0 and 32,736 x: 32,769 octets, key ee03bcf7…,
//    a 138-octet blob record at bafyreidl5pbo…, raw CID bafkreihoao6p…; the descriptor link is
//    d8 2a 58 25 00 01 55 12 20 ‖ digest, size 19 8001. Added to the 54: 55 members, B first, 74,619
//    octets at 20a58247… (B's array head 98 37, its Bstr head 59 8001).
// D10 Generation 3 of 21 (at-records §8 row 6): 21 is an assertion, so its octet 22 (after the array
//    head and the 21-octet Text "rhizomatic.assertion") is the generation 02; writing 03 gives a member
//    refused unsupported with its own key and CID.

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
export const vector = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(path, VECTORS)));
const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(b).digest());
export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
export const digestOf = (b: Uint8Array): string => hexOf(sha256(b));
export const unhexOf = (h: string): Uint8Array => new Uint8Array(Buffer.from(h, "hex"));
export const concat = (parts: readonly Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(parts));

// ---------------------------------------------------------------------------------------------
// Stipulated locations and the reader's inputs

export const COLLECTION = "pub.rhizomatic.object2p1";
/** Two distinct stipulated repository DIDs: labels for a local policy, never authenticated. */
export const X = "did:example:x";
export const Y = "did:example:y";
export const REVISION: Readonly<Record<string, string>> = Object.freeze({ [X]: "3lxrev0000001", [Y]: "3lyrev0000001" });

/** D2: the 1,728-octet key aid, read independently of every delivery. */
export const KEYS_BIN = vector("at/withdraw-keys.bin");
export const keysOf = (bin: Uint8Array): string[] => Array.from({ length: bin.length / 32 }, (_, i) => hexOf(bin.subarray(32 * i, 32 * i + 32)));
export const KEYS = keysOf(KEYS_BIN);
export const KEYS_DIGEST = "17d1663542a1f4e584296f7fea4fb59f02ba02cba10530617c65aedf4f470719";
/** handoff §4: the exact file the reader expects. */
export const EXPECTED = { octets: 41_847, digest: "fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97", members: 54, memberOctets: 41_674 } as const;
export const SUBSET = { octets: 41_542, digest: "16f1de7eba750a85f214a4ccfb139abe292c6cce58b7ec644dd4b1ca81f93c6e", members: 53 } as const;
export const ENLARGED = { octets: 74_619, digest: "20a58247229b4590be1e82aafcc46e6164d5aebabf9e3182a7ea571b7499136c", members: 55 } as const;

/** File positions by name (files §5–6, handoff §6, replay §11). */
export const AT = { replay: 0, policy: 1, one: 2, n: 3, E: 4, publication: 5, archiveObservation: 21, mObservation: 24, archiveReceipt: 44, mReceipt: 47, O1: 50, evaluation: 51, basis: 52, root: 53 } as const;

// ---------------------------------------------------------------------------------------------
// Hand records (D3), independent of the witness

const TYPE_ENTRY = concat([Uint8Array.of(0x65), new TextEncoder().encode("$type"), Uint8Array.of(0x78, 24), new TextEncoder().encode(COLLECTION)]);
const bstrHead = (n: number): Uint8Array => (n < 24 ? Uint8Array.of(0x40 + n) : n < 256 ? Uint8Array.of(0x58, n) : Uint8Array.of(0x59, n >> 8, n & 255));
export const handRecord = (m: Uint8Array): Uint8Array => concat([Uint8Array.of(0xa2, 0x64), new TextEncoder().encode("data"), bstrHead(m.length), m, TYPE_ENTRY]);
export const handJson = (m: Uint8Array): Uint8Array => new TextEncoder().encode(`{"$type":"${COLLECTION}","data":{"$bytes":"${Buffer.from(m).toString("base64")}"}}`);
/** at-records §8 row 4: the fields reversed, the same values. */
export const reversedJson = (m: Uint8Array): Uint8Array => new TextEncoder().encode(`{"data":{"$bytes":"${Buffer.from(m).toString("base64")}"},"$type":"${COLLECTION}"}`);
/** at-records §8 row 5: a second data field. */
export const doubledJson = (m: Uint8Array): Uint8Array => {
  const b = Buffer.from(m).toString("base64");
  return new TextEncoder().encode(`{"$type":"${COLLECTION}","data":{"$bytes":"${b}"},"data":{"$bytes":"${b}"}}`);
};
/** The 36 binary CID octets of a binary record. */
export const cidBytes = (record: Uint8Array): Uint8Array => concat([Uint8Array.of(0x01, 0x71, 0x12, 0x20), sha256(record)]);
const base32 = (bytes: Uint8Array): string => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const octet of bytes) {
    buffer = (buffer << 8) | octet;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  return out;
};
export const handCid = (record: Uint8Array): string => `b${base32(cidBytes(record))}`;
export const handRawCid = (m: Uint8Array): string => `b${base32(concat([Uint8Array.of(0x01, 0x55, 0x12, 0x20), sha256(m)]))}`;

/** D3's three strings and the two observations of the empty responses. */
export const STRINGS = {
  binary: [43_869, "4320136c4f3b240b4c40739aa86b9d77bd5472232da341c122b6af7758026b9e"],
  cids: [1_944, "7c7423999805609f33db7d504e8503679d5e0b03fde381a1d5497b9421cd6fff"],
  json: [58_698, "441073796016d55a8e415d0587e3cc32cc5a169a04fb2d5654bf60a2238b8a3a"],
  delivered: [51_498, "59a0197402846ee26e4941c4ed51bf14f4a706c84a514ce4436a6e1d6b239354"],
  perArrival: [56, "5a7fc02814e84a37d15cc2c84226a7fa8ee2d5a15fe2657907911437d02fec3b"],
  perMember: [110, "1279fc339de11d75f81e09b858f210ae6cf3b3d0c338caacdfaa4b7451a96bb8"],
} as const;
export const OBSERVED = {
  21: { entry: 4, octets: 302, binary: 343, json: 461, cid: "bafyreidvyvxiup3ry5ux74iz23dfb7wulvezedwc4wwexq22sm5spvlypu" },
  24: { entry: 12, octets: 302, binary: 343, json: 461, cid: "bafyreighwr4tb6ac5zf63ir6cb7x3ycmkb6bqcb6tidvdlwg4m53jydgpm" },
} as const;
export const HEADS = { two: 19, three: 35, largest: { position: 51, octets: 11_856 } } as const;

// ---------------------------------------------------------------------------------------------
// The stream (D4)

export type Representation = "binary" | "json";
export interface Step {
  readonly did: string;
  readonly position: number;
  readonly representation: Representation;
}
/** at-records §8: X in reverse file order without 21, then Y 24 and 21, then X 21; binary at even arrivals. */
export const PLAN: readonly Step[] = (() => {
  const order: [string, number][] = [];
  for (let p = 53; p >= 0; p -= 1) if (p !== AT.archiveObservation) order.push([X, p]);
  order.push([Y, AT.mObservation], [Y, AT.archiveObservation], [X, AT.archiveObservation]);
  return Object.freeze(order.map(([did, position], i) => Object.freeze({ did, position, representation: i % 2 === 0 ? "binary" : "json" } as const)));
})();
/** The plan's arrivals reversed, each keeping its own representation. */
export const REVERSED: readonly Step[] = Object.freeze([...PLAN].reverse());

export interface Prefix {
  readonly records: number;
  readonly memberOctets: number;
  readonly distinct: number;
  readonly missing: readonly number[];
}
export const PREFIXES: Readonly<Record<53 | 54 | 55 | 56, Prefix>> = {
  53: { records: 50_233, memberOctets: 41_372, distinct: 53, missing: [21] },
  54: { records: 50_694, memberOctets: 41_674, distinct: 53, missing: [21] },
  55: { records: 51_037, memberOctets: 41_976, distinct: 54, missing: [] },
  56: { records: 51_498, memberOctets: 42_278, distinct: 54, missing: [] },
};

/** File position → its arrivals ascending, from a plan by hand. */
export const arrivalsOf = (plan: readonly Step[], n = plan.length, dids?: readonly string[]): number[][] => {
  const out: number[][] = Array.from({ length: 54 }, () => []);
  plan.slice(0, n).forEach((s, i) => {
    if (dids === undefined || dids.includes(s.did)) out[s.position]!.push(i);
  });
  return out;
};
/** The 110-octet stream of D4 for a plan. */
export const perMemberStream = (plan: readonly Step[]): number[] => arrivalsOf(plan).flatMap((a) => [a.length, ...a]);
/** D6. */
export const WORK: Readonly<Record<53 | 54 | 55 | 56, { attempts: number; buckets: number; copies: number; copiedOctets: number; lookups: number; visits: number; positions: number }>> = {
  53: { attempts: 53, buckets: 53, copies: 0, copiedOctets: 0, lookups: 54, visits: 53, positions: 53 },
  54: { attempts: 54, buckets: 53, copies: 1, copiedOctets: 302, lookups: 54, visits: 53, positions: 54 },
  55: { attempts: 55, buckets: 54, copies: 1, copiedOctets: 302, lookups: 54, visits: 54, positions: 55 },
  56: { attempts: 56, buckets: 54, copies: 2, copiedOctets: 604, lookups: 54, visits: 54, positions: 56 },
};

// ---------------------------------------------------------------------------------------------
// The checks (D7, D8)

export const RESULTS = {
  oneAnswer: [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"],
  oneCandidates: [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"],
  twoAnswer: [141, "cc72f6f5791bdfa7d8727e0199a973a3b012fc335041ab306cb394949c79f9af"],
  twoCandidates: [258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4"],
  oneToTwo: [506, "ceabf842b023fe0dcfccfbdfdbe07495d3ab107347562505bdb2df3e42b747a3"],
  refusal: [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"],
} as const;
export const USES = [18, 20, 19, 6, 13, 14, 7, 8, 15, 16, 10, 2, 9, 1, 17, 5, 7, 0, 11, 3, 12, 4];
/** D8: each traced entry's observation and receipt positions, their evaluation proof positions, and row bodies. */
export const TRACE: Readonly<Record<number, { observation: number; observationProof: number | null; receipt: number; receiptProof: number | null; rows: readonly number[] }>> = {
  4: { observation: 21, observationProof: 14, receipt: 44, receiptProof: 40, rows: [] },
  12: { observation: 24, observationProof: 13, receipt: 47, receiptProof: 22, rows: [] },
  18: { observation: 11, observationProof: null, receipt: 34, receiptProof: null, rows: [50] },
  19: { observation: 18, observationProof: null, receipt: 41, receiptProof: null, rows: [50, 50] },
  20: { observation: 16, observationProof: null, receipt: 39, receiptProof: null, rows: [50] },
};
/** The public test keys (proofs.md, handoff §4): J observes, K issues coverage and signed O1. */
export const KEY_J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
export const KEY_K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";

// ---------------------------------------------------------------------------------------------
// B and generation 3 (D9, D10)

const VALUE_PREFIX = concat([Uint8Array.of(0x85, 0x70), new TextEncoder().encode("rhizomatic.value"), Uint8Array.of(0x02, 0x69), new TextEncoder().encode("preview.1"), Uint8Array.of(0x02)]);
export const B_MEMBER = concat([VALUE_PREFIX, Uint8Array.of(0x79, 0x7f, 0xe0), new Uint8Array(32_736).fill(0x78)]);
export const B = {
  octets: 32_769,
  key: "ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434",
  record: 138,
  cid: "bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju",
  raw: "bafkreihoao6pod72oygx6ljbdjln4bpiqc75bbntnuqgwcesm3boo6pegq",
  link: "d82a582500015512",
  size: "198001",
} as const;

/** D10: the member with its generation octet set to 3, after checking the assertion prefix. */
export function generation3(m: Uint8Array): Uint8Array {
  const domain = new TextEncoder().encode("rhizomatic.assertion");
  if ((m[0]! & 0xe0) !== 0x80 || m[1] !== 0x74 || hexOf(m.subarray(2, 22)) !== hexOf(domain) || m[22] !== 0x02) throw new Error("not a generation 2 assertion");
  const out = new Uint8Array(m);
  out[22] = 0x03;
  return out;
}

// ---------------------------------------------------------------------------------------------
// The changes at arrival 54 (at-records §8, "Change one delivery")

export type Change = "24 at 21's CID" | "24 at 24's CID" | "24 own" | "21 reversed JSON" | "21 doubled data" | "21 generation 3";
export const CHANGES: readonly { readonly change: Change; readonly representation: Representation; readonly outcome: { ok: boolean; stage: string | null; reason: string | null } }[] = [
  { change: "24 at 21's CID", representation: "binary", outcome: { ok: false, stage: "carrier", reason: "record-mismatch" } },
  { change: "24 at 24's CID", representation: "binary", outcome: { ok: false, stage: "carrier", reason: "member-mismatch" } },
  { change: "24 own", representation: "binary", outcome: { ok: true, stage: null, reason: null } },
  { change: "21 reversed JSON", representation: "json", outcome: { ok: true, stage: null, reason: null } },
  { change: "21 doubled data", representation: "json", outcome: { ok: false, stage: "carrier", reason: "invalid-record" } },
  { change: "21 generation 3", representation: "binary", outcome: { ok: false, stage: "member", reason: "unsupported" } },
];
