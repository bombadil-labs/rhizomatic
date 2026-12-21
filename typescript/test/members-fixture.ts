// Hand-assembled members for slice 4.21 (docs/alg2/4-21-file-members.md): the twelve members of
// vectors/alg2/files.md §4, their edits and the fraction cases of the brief's evidence item 4.
//
// Every member below is transcribed from the hex of its own vector or read from a distributed
// fixture file, and every file is assembled here by its literal headers (files.md §§1–4). No
// witness call produces an input or an expectation. The derivations are written next to each
// constant for transfer to the independent Rust export.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const h = (text: string): Uint8Array => new Uint8Array(Buffer.from(text.replace(/\s+/g, ""), "hex"));
export const hx = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("hex");
export const sha = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
export const cat = (...parts: (Uint8Array | string)[]): Uint8Array =>
  new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === "string" ? h(part) : part))));
export const vector = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${path}`, import.meta.url)));
const text = (s: string): string => hx(new Uint8Array(Buffer.from(s, "utf8")));
/** One shortest CBOR head (02 §1). */
export function head(major: number, n: number): string {
  if (n < 24) return hx(Uint8Array.of((major << 5) | n));
  if (n < 0x100) return hx(Uint8Array.of((major << 5) | 24, n));
  if (n < 0x10000) return hx(Uint8Array.of((major << 5) | 25, n >> 8, n & 0xff));
  return hx(Uint8Array.of((major << 5) | 26, n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff));
}
export const tx = (s: string): string => head(3, Buffer.byteLength(s, "utf8")) + text(s);
/** Replace exactly one occurrence of `from`, so an edit can never land twice or nowhere. */
export function once(bytes: Uint8Array, from: string, to: string): Uint8Array {
  const all = hx(bytes);
  const f = from.replace(/\s+/g, "");
  const at = all.indexOf(f);
  if (at < 0 || at % 2 !== 0 || all.indexOf(f, at + 1) >= 0) throw new Error(`edit ${f.slice(0, 24)} is not unique`);
  return h(all.slice(0, at) + to.replace(/\s+/g, "") + all.slice(at + f.length));
}

// ---------------------------------------------------------------------------------------------
// Files (files.md §§1–4): the 28-octet prefix, then the items array, each member in a Bstr.

export const PREFIX = "84 6f 7268697a6f6d617469632e66696c65 02 69 707265766965772e31";
/** A file of these members in exactly the order given. Nothing is sorted. */
export const fileOf = (...members: Uint8Array[]): Uint8Array =>
  cat(PREFIX, head(4, members.length), ...members.flatMap((m) => [head(2, m.length), m]));
/** The members sorted by unsigned octets, proper prefix first (16 §1), with Buffer.compare. */
export const sorted = (members: readonly Uint8Array[]): Uint8Array[] =>
  [...members].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));

/**
 * The members of a well-formed file, split by its literal Bstr heads: an independent reader of
 * the envelope for the tests. Each returned member is a copy.
 */
export function splitFile(file: Uint8Array): Uint8Array[] {
  const prefix = h(PREFIX);
  if (Buffer.compare(Buffer.from(file.subarray(0, prefix.length)), Buffer.from(prefix)) !== 0) throw new Error("no file prefix");
  let at = prefix.length;
  const arg = (): number => {
    const info = file[at]! & 0x1f;
    at += 1;
    if (info < 24) return info;
    const width = 1 << (info - 24);
    let n = 0;
    for (let i = 0; i < width; i += 1) n = n * 256 + file[at++]!;
    return n;
  };
  if (file[at]! >> 5 !== 4) throw new Error("no items array");
  const count = arg();
  const out: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    if (file[at]! >> 5 !== 2) throw new Error("a member is not a Bstr");
    const n = arg();
    out.push(new Uint8Array(file.subarray(at, at + n)));
    at += n;
  }
  if (at !== file.length) throw new Error("trailing octets");
  return out;
}

// ---------------------------------------------------------------------------------------------
// The twelve members of files.md §4

const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
export const KEY_K = K;
export const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
/** Assertion A, assertion-bytes.md: 78 octets. */
export const A = h(`88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 ${K} f6 f6 f6 81 83 6178 82 00 f5 f6`);
/** Proof P of A under K, proofs.md: 167 octets. */
export const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 69 707265766965772e31 5820 ${K} 5820 ${A_REF} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);

/** Program P (filter), program-bytes.md §1: 110 octets, pin f8c0de94…. */
export const PROGRAM = h(`88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
  8361726872656c6174696f6e820d820e8182626f6b0080808182616683657768
  65726581617283656669656c648163726f77626f6b8183646b656570820d820e
  8182626f6b0082616664726f7773`);
export const PROGRAM_PIN = "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd";
/** Parent of P, program-bytes.md §2: 195 octets, pin 5432a29d…, imports P at the 32 pin octets. */
export const PARENT = h(`88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
  8361726872656c6174696f6e820d820e8182626f6b0080818361705820f8c0de
  9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd838183
  61726872656c6174696f6e820d820e8182626f6b00808182646b656570820d82
  0e8182626f6b0081826163856463616c6c6170818361726872656c6174696f6e
  8161728081646b6565708183646b656570820d820e8182626f6b00826163646b
  656570`);
/** Direct P with both rows at level replay, replay.md §1: 100 octets. */
export const ROOT = h(`8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
  2e315820f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229
  082050cd808182820d820e8182626f6b008281f481f581008066 7265706c6179
  f6f48080`);
export const ROOT_DIGEST = "4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d";
/** The evaluation of replay.md §1: 76 octets. */
export const EVALUATION = h(`88757268697a6f6d617469632e6576616c756174696f6e026970726576696577
  2e3158204ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06
  110b9b2d8082820e80808080`);
export const EVALUATION_DIGEST = "e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3";
/** The Basis of direct P, basis.md §1: 116 octets. */
export const BASIS = h(`8c707268697a6f6d617469632e62617369730269707265766965772e315820f8
  c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd80
  f681820082820d820e8182626f6b008281f481f580808082820e8182646b6565
  70820d820e8182626f6b00818181f582820e8080`);
export const BASIS_DIGEST = "f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef";
/** The Replay of replay.md §1: 98 octets, naming the evaluation then the Basis. */
export const REPLAY = h(`85717268697a6f6d617469632e7265706c61790269707265766965772e315820
  e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3
  5820f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad184
  06ef`);
export const REPLAY_DIGEST = "a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf";
/** The numeric set {−1, 1/2, 2}, typed-bytes.md §1: 42 octets. */
export const NUMBERS = h(`85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31
  82 0d 01 83 82 20 01 82 01 02 82 02 01`);
/** Request q, receipts.md §1: 89 octets. */
export const REQUEST = h(`8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
  4153 4101 4150 80 f6 64 626f6479
  82 82 0e 81 82 63 726566 06 81 5820 ${A_REF}`);
/** Call D, invocations.md §1: enter P from C at instruction 0. 80 octets. */
export const CALL = h(`866f7268697a6f6d617469632e63616c6c0269707265766965772e3158206474
  fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec8030081
  82820d820e8182626f6b008281f481f5`);
/** C's digest, D's parent (invocations.md §1). C is not in mixed.cbor. */
export const C_DIGEST = "6474fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec803";
/** Start candidates and the loss report of handoff.md §3, read from the distributed files. */
export const START = vector("handoff/start.cbor");
export const LOSS = vector("handoff/loss.cbor");

export const FILTER = vector("files/filter.cbor");
export const FILTER_SHA = "1e36d0836e0956e90d4aa102f06da5c9f466830852180a79b654381f476af9d3";
export const CLAIM = vector("files/claim.cbor");
export const CLAIM_SHA = "29ee20fc955845ec79daa16e763112c6e1f21817d24d532c4a37f0f4d32a2bfa";
export const MIXED = vector("files/mixed.cbor");
export const MIXED_SHA = "23beed0eb3c97b777df0463dde61e669b2ea13415bfe30bb7ce72ee622d0de28";

/** files.md §4 in position order: domain kind, Bstr header, octets and member SHA-256. */
export const TABLE: readonly (readonly [kind: string, header: string, octets: number, digest: string, member: Uint8Array])[] = [
  ["value", "582a", 42, "b8007a3f79cc6addde85f0b7b769cb482152355df605d9b0d092ad7ca4b75e2a", NUMBERS],
  ["replay", "5862", 98, "a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf", REPLAY],
  ["call", "5850", 80, "1ff0b00160c825c52f21daba291b051b30a6540805a3399884f9860d43d50752", CALL],
  ["result", "590287", 647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3", START],
  ["support", "59021c", 540, "b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f", LOSS],
  ["proof", "58a7", 167, "a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff", P],
  ["program", "586e", 110, "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd", PROGRAM],
  ["body", "584e", 78, "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655", A],
  ["evaluation", "584c", 76, "e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3", EVALUATION],
  ["request", "5859", 89, "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b", REQUEST],
  ["basis", "5874", 116, "f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef", BASIS],
  ["invocation", "5864", 100, "4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d", ROOT],
];
/** The twelve original members in position order. */
export const TWELVE = TABLE.map((row) => row[4]);
/** mixed.cbor by hand: the prefix, 8c, then each row's header and member. */
export const MIXED_BY_HAND = cat(PREFIX, "8c", ...TABLE.flatMap(([, header, , , member]) => [header, member]));

// ---------------------------------------------------------------------------------------------
// Three independent faults together (files.md §4). Lengths and positions stay fixed.

/** Position 0: the middle Number 82 01 02 becomes 82 02 04, an unreduced 2/4. */
export const NUMBERS_BAD = once(NUMBERS, "82 01 02 82 02 01", "82 02 04 82 02 01");
/** Position 6: where becomes WHERE (program-bytes.md, Publication or program). */
export const PROGRAM_BAD = once(PROGRAM, tx("where"), tx("WHERE"));
/** Position 9: index body becomes Body. */
export const REQUEST_BAD = once(REQUEST, tx("body"), tx("Body"));
export const EDITED = cat(PREFIX, "8c", ...TABLE.flatMap(([, header, , , member], i) =>
  [header, i === 0 ? NUMBERS_BAD : i === 6 ? PROGRAM_BAD : i === 9 ? REQUEST_BAD : member]));
export const EDITED_SHA = "502611ea7c6de09526c31710ac179d9d74c7a424714bacda3bc9efc1c283df58";
/** Only the WHERE edit, for the instruction site at every entry (brief, evidence item 3). */
export const WHERE_ONLY = cat(PREFIX, "8c", ...TABLE.flatMap(([, header, , , member], i) => [header, i === 6 ? PROGRAM_BAD : member]));
/** instructions[0], the site of WHERE in P (files.md §§3–4). */
export const WHERE_SITE = [["instructions", 0]];

// ---------------------------------------------------------------------------------------------
// Short items, bindings and domains (files.md §4, "Check order")

export const PROFILE = "69 707265766965772e31";
/** [domain, generation, "preview.1"] as one restricted array. */
export const shortItem = (domain: string, generation = "02"): Uint8Array => h(`83 ${tx(domain)} ${generation} ${PROFILE}`);
/** Table order of files.md §4 and the expected refusal of each short item. */
export const SHORT: readonly (readonly [domain: string, refusal: string])[] = [
  ["rhizomatic.value", "invalid-value"],
  ["rhizomatic.replay", "invalid-replay"],
  ["rhizomatic.call", "invalid-invocation"],
  ["rhizomatic.result", "invalid-result"],
  ["rhizomatic.support", "invalid-comparison"],
  ["rhizomatic.signature", "invalid-proof"],
  ["rhizomatic.program", "invalid-program"],
  ["rhizomatic.assertion", "invalid-body"],
  ["rhizomatic.evaluation", "invalid-evaluation"],
  ["rhizomatic.request", "invalid-request"],
  ["rhizomatic.basis", "invalid-basis"],
  ["rhizomatic.invocation", "invalid-invocation"],
];

/**
 * One deeper fault per new reader, each from that reader's own vectors, on a member of
 * mixed.cbor unless stated. Each is a complete restricted item with a valid binding.
 */
export const DEEPER: readonly (readonly [name: string, member: Uint8Array, refusal: string])[] = [
  // typed-bytes / files.md §4: an unreduced Number inside the set.
  ["value", NUMBERS_BAD, "invalid-value"],
  // receipts.md §1: index "Body".
  ["request", REQUEST_BAD, "invalid-request"],
  // program-bytes.md: the uppercase operation, at instructions[0].
  ["program", PROGRAM_BAD, "invalid-program"],
  // result-bytes.md §5: an answer with the empty record [[14,[]],[]] instead of outputs, on §1's
  // first Answer (59 octets): the outputs pair of 21 octets becomes 5, 43 octets in all.
  ["result", once(h(`85717268697a6f6d617469632e726573756c740269707265766965772e316661
    6e7377657282820e8182646b656570820d820e8182626f6b008180`), "82820e8182646b656570820d820e8182626f6b008180", "82820e8080"), "invalid-result"],
  // result-bytes.md §5: omit the sixth set in changes. The loss report's changes array 8a loses
  // its final empty set 80: 539 octets.
  ["support", cat(once(LOSS, "8a676368616e676573", "89676368616e676573").subarray(0, LOSS.length - 1)), "invalid-comparison"],
  // invocations.md §1: set candidates to [0] in A; here in the replay-level root, one octet more.
  ["invocation", once(ROOT, "8100 80 66 7265706c6179", "8100 8100 66 7265706c6179"), "invalid-invocation"],
  // invocations.md §1: set instruction to −1 in D (00 becomes 20).
  ["call", once(CALL, "0ec803 00 81", "0ec803 20 81"), "invalid-invocation"],
  // basis.md §4: duplicate parameter ordinal 0, here in the Basis of direct P.
  ["basis", once(BASIS, "81 820082820d820e8182626f6b008281f481f5", "82 820082820d820e8182626f6b008281f481f5 820082820d820e8182626f6b008281f481f5"), "invalid-basis"],
  // replay.md §4: replace context by the typed empty set of empty records [[13,[14,[]]],[]].
  ["evaluation", once(EVALUATION, "82820e8080", "82 820d820e80 80"), "invalid-evaluation"],
  // replay.md §4: give Replay a 31-octet Basis digest.
  ["replay", once(REPLAY, `5820 ${BASIS_DIGEST}`, `581f ${BASIS_DIGEST.slice(0, 62)}`), "invalid-replay"],
];

// ---------------------------------------------------------------------------------------------
// The shared fraction budget (brief, evidence item 4)

/** x = 2^8184: 1,024 magnitude octets, 01 then 1,023 zero octets. */
const X = "01" + "00".repeat(1023);
const X1 = "01" + "00".repeat(1022) + "01";
const X2 = "01" + "00".repeat(1022) + "02";
/** A positive bignum in the 2.1 spelling: c2 59, two length octets, the magnitude. */
const big = (magnitude: string) => `c2 59 0400 ${magnitude}`;
/**
 * The embedded pair [1,[x,x+1]]: 82 01 82 and two 1,028-octet bignums, 3 + 2 × 1,028 = 2,059
 * octets. Its reduction check costs width(x) × width(x+1) = 1,024 × 1,024 = 1,048,576 units,
 * exactly the whole allowance. With x+2 the pair is unreduced (gcd 2) at the same cost.
 */
export const HEAVY_PAIR = h(`82 01 82 ${big(X)} ${big(X1)}`);
export const UNREDUCED_PAIR = h(`82 01 82 ${big(X)} ${big(X2)}`);
/**
 * The record pair for one Number field x holding x/(x+1): 82, the type [14,[["x",1]]]
 * (82 0e 81 82 61 78 01, 7 octets) and the payload [[x,x+1]] (81 82 and the two bignums,
 * 2 + 2,056 = 2,058 octets). 1 + 7 + 2,058 = 2,066 octets.
 */
const record = (numerator: string, denominator: string) => h(`82 820e81826178 01 81 82 ${big(numerator)} ${big(denominator)}`);
export const HEAVY_RECORD = record(X, X1);
export const UNREDUCED_RECORD = record(X, X2);
/** The 16-octet relation pair [T,[[false],[true]]] of invocations.md §1. */
export const RELATION_PAIR = "82 820d820e8182626f6b00 8281f481f5";
/** The five-octet context pair [[14,[]],[]] of the source-free evaluation. */
export const CONTEXT_PAIR = "82820e8080";
/**
 * Mixed members 2, 10 and 11 with the sole argument's relation pair replaced, and member 8 with
 * its context pair replaced: 80 − 16 + 2,059 = 2,123; 116 − 16 + 2,059 = 2,159; 100 − 16 +
 * 2,059 = 2,143; 76 − 5 + 2,066 = 2,137 octets. The Basis keeps its parameter ordinal 0.
 */
export function heavy(unreduced = false): readonly (readonly [kind: string, member: Uint8Array, octets: number, refusal: string])[] {
  const pair = hx(unreduced ? UNREDUCED_PAIR : HEAVY_PAIR);
  const rec = hx(unreduced ? UNREDUCED_RECORD : HEAVY_RECORD);
  return [
    ["call", once(CALL, RELATION_PAIR, pair), 2_123, "invalid-invocation"],
    ["basis", once(BASIS, RELATION_PAIR, pair), 2_159, "invalid-basis"],
    ["invocation", once(ROOT, RELATION_PAIR, pair), 2_143, "invalid-invocation"],
    ["evaluation", once(EVALUATION, CONTEXT_PAIR, rec), 2_137, "invalid-evaluation"],
  ];
}
/** The standalone Number 1/1: type 1, payload [1,1], array head 85. One unit. */
export const NUMBER_ONE = h(`85 70 7268697a6f6d617469632e76616c7565 02 ${PROFILE} 01 82 01 01`);
/** The standalone Number x/(x+1): one heavy pair, the whole allowance. */
export const NUMBER_HEAVY = h(`85 70 7268697a6f6d617469632e76616c7565 02 ${PROFILE} 01 82 ${big(X)} ${big(X1)}`);
/** 2.1's one-unit assertion: A with its Bool target replaced by Number 1/1 ([1,1,1]). */
export const ONE_UNIT_BODY = once(A, "82 00 f5", "83 01 01 01");

/**
 * Program P with one batch slot ["s","batch"] in place of its empty slot section 80: the ten
 * octets 81 82 6173 65 6261746368, 110 + 9 = 119 octets. A batch slot is valid in preview.1 (11 §1).
 * It stopped this witness locally with Unimplemented until slice 3.65 (docs/alg2/3-65-census.md),
 * which checks batch slots: it is now an accepted program member, and no program form is deferred.
 */
export const BATCH_PROGRAM = once(PROGRAM, "8182626f6b00 80 80 81", "8182626f6b00 81826173656261746368 80 81");
/**
 * Program P with 65 indexed slots z0 … z64 in place of its empty slot section: valid in preview.1
 * (11 §1) but beyond this witness's 64 slots of a program, so its check stops locally with
 * ExecutionLimit. Slice 3.65 replaces the batch slot with this as the genuine local stop of a
 * program member. The slot section is 98 41 followed by 65 entries [name, "indexed"].
 */
const SLOTS_65 = Array.from({ length: 65 }, (_, i) => `82 ${head(3, `z${i}`.length)}${text(`z${i}`)} 67 ${text("indexed")}`).join(" ");
export const LIMIT_PROGRAM = once(PROGRAM, "8182626f6b00 80 80 81", `8182626f6b00 9841 ${SLOTS_65} 80 81`);

/** One restricted array of hex items. */
const ar = (...items: string[]): string => head(4, items.length) + items.map((i) => i.replace(/\s+/g, "")).join("");
/**
 * Result bytes §15, "Number witnesses, before": a Candidates item with verdict label v
 * (Set({question Text, verdict Bool}), one row ("a", true)) and candidate label s
 * (Set({question Text, verdict Bool, witness Number}), one row ("a", true, x/(x+1))). One fraction
 * with 1,024-octet numerator and denominator: the whole allowance. 2,186 octets, SHA-256 edcbd0be….
 */
export const HEAVY_RESULT = h(
  head(4, 6) + tx("rhizomatic.result") + "02" + tx("preview.1") + tx("candidates") +
  ar(ar("0e", ar(ar(tx("v"), ar("0d", ar("0e", ar(ar(tx("question"), "02"), ar(tx("verdict"), "00"))))))), ar(ar(ar(tx("a"), "f5")))) +
  ar(ar("0e", ar(ar(tx("s"), ar("0d", ar("0e", ar(ar(tx("question"), "02"), ar(tx("verdict"), "00"), ar(tx("witness"), "01"))))))),
    ar(ar(ar(tx("a"), "f5", `82 ${big(X)} ${big(X1)}`)))),
);
export const HEAVY_RESULT_SHA = "edcbd0be7ca6f85bb088f461aac8b16fc6cd2b13c8ee6ec67f57fdfd6071c836";
