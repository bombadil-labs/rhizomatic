// Slice 3.17 (docs/alg2/3-17-evidence.md): receipt and observation bodies
// (spec/alg2/06-receipts.md §2 with chapters 01–03 and 05 §3).
//
// Expected octets come from vectors/alg2/receipts.md §§2 and 5, proofs.md and the withdrawal
// file of handoff.md §4, or are assembled here by a small hand encoder written from 02 §1 and
// 06 §§1–2. That encoder shares no code with the witness. Every published length and Ref is
// checked against the hand bytes first; only then is the witness compared with them. Work counts
// are derived by hand from the layouts in the comments.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/assertion.ts";
import {
  decodeEvidence,
  EvidenceWork,
  makeObservation,
  makeReceipt,
  MAX_EVIDENCE_OCTETS,
  MAX_MEMBERS,
  type DecodeEvidenceResult,
  type ObservationInput,
  type ReceiptInput,
} from "../src/evidence.ts";
import { readFile } from "../src/file.ts";
import { signAssertion, verifyProof } from "../src/proof.ts";
import {
  decodeRequest,
  encodeRequest,
  inspectRequest,
  makeRequest,
  Request,
  RequestWork,
  responseType,
  sameRequest,
} from "../src/request.ts";
import { FRACTION_BUDGET, itemEnd, Work } from "../src/restricted.ts";
import { encodeValue, makeValue, ValueWork } from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// A hand encoder (02 §1). Hex strings in, hex strings out.

const clean = (s: string) => s.replace(/\s+/g, "");
const unhex = (s: string): Uint8Array => {
  const c = clean(s);
  assert.ok(/^([0-9a-f]{2})*$/.test(c), `bad hex: ${c.slice(0, 40)}`);
  return Uint8Array.from(Buffer.from(c, "hex"));
};
const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

function hd(major: number, n: number | bigint): string {
  const v = BigInt(n);
  const top = major << 5;
  const w = v < 24n ? 0 : v < 0x100n ? 1 : v < 0x10000n ? 2 : v < 0x100000000n ? 4 : 8;
  const first = (top | (w === 0 ? Number(v) : 24 + Math.log2(w))).toString(16).padStart(2, "0");
  return w === 0 ? first : first + v.toString(16).padStart(2 * w, "0");
}
const tx = (s: string) => {
  const b = Buffer.from(s, "utf8");
  return hd(3, b.length) + b.toString("hex");
};
const bs = (h: string) => hd(2, clean(h).length / 2) + clean(h);
const ar = (...items: string[]) => hd(4, items.length) + items.map(clean).join("");
function int(z: bigint): string {
  const a = z < 0n ? -1n - z : z;
  if (a < 1n << 64n) return hd(z < 0n ? 1 : 0, a);
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  return (z < 0n ? "c3" : "c2") + bs(m);
}
const NULL = "f6";
const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const COVERAGE = "rhizomatic.coverage";
const OBSERVATION = "rhizomatic.observation";
const CBOR = "application/cbor";

interface Outer {
  media?: string;
  authored?: string;
  lower?: string;
  upper?: string;
  /** Extra pointers after the first, as hex items. */
  extra?: string[];
  context?: string;
  profile?: string;
}

/** The 02 assertion around one Bytes pointer, as bytes, with optional edits to the outer body. */
function wrap(author: string, role: string, inner: Uint8Array, o: Outer = {}): Uint8Array {
  const pointers = 1 + (o.extra?.length ?? 0);
  const before = unhex(
    hd(4, 8) + tx("rhizomatic.assertion") + "02" + tx(o.profile ?? "preview.1") + bs(author) +
      (o.authored ?? NULL) + (o.lower ?? NULL) + (o.upper ?? NULL) +
      hd(4, pointers) + "83" + tx(role) + "83" + "03" + tx(o.media ?? CBOR) + hd(2, inner.length),
  );
  const after = unhex((o.context === undefined ? NULL : tx(o.context)) + (o.extra ?? []).join(""));
  return concat(before, inner, after);
}
const receiptInner = (q: string, qual: string, answer: string | null) => unhex(ar(q, qual, answer === null ? NULL : bs(answer)));
const observationInner = (q: string, k: string, token: string, members: string[]) =>
  unhex(ar(q, bs(k), bs(token), ar(...members.map(bs))));

// ---------------------------------------------------------------------------------------------
// Fixtures

/** The RFC 8032 §7.1 test seeds: test 1 is K, test 2 is J. Published test identities only. */
const SEED_K = unhex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const SEED_J = unhex("4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb");
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const N_REF = "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a";

// receipts §1: the 89-octet q about body at A.
const Q1 = clean(`8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
  4153 4101 4150 80 f6 64 626f6479
  82 82 0e 81 82 63 726566 06 81 5820 ${A_REF}`);
/** typed-bytes §3: the digest of response H. */
const H_DIGEST = "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d";

// receipts §4: A's question about incoming negates at n, and M's with source 4d and revision 02.
const QA = clean(`8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
  4141 4101 4101 80 f6 68 696e636f6d696e67
  82 82 0e 82 82 64 726f6c65 02 82 66 746172676574 0a
  82 67 6e656761746573 82 06 5820 ${N_REF}`);
const QM = QA.replace("41414101", "414d4102");
const D = "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768";

// receipts §2, published hex.
const C_PUB = `88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
315820d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f7
07511af6f6f68183737268697a6f6d617469632e636f76657261676583037061
70706c69636174696f6e2f63626f72587d838a727268697a6f6d617469632e72
6571756573740269707265766965772e3141534101415080f664626f64798282
0e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18
a2f5e8f42c897c365026550258200582d3b9e6092bc8e7bb1fc696af8e6170e3
367b36306db54fc4722bafbd7c7df6`;
const O_PUB = `88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
3158203d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12a
f4660cf6f6f68183767268697a6f6d617469632e6f62736572766174696f6e83
03706170706c69636174696f6e2f63626f7258a1848a727268697a6f6d617469
632e726571756573740269707265766965772e3141534101415080f664626f64
7982820e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0
b5ca18a2f5e8f42c897c365026555820d75a980182b10ab7d54bfed3c964073a
0ee172f3daa62325af021a68f707511a4107815820cf2e0f4546a22b0768e015
f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2f6`;
const S_PUB = `88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
3158203d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12a
f4660cf6f6f68183767268697a6f6d617469632e6f62736572766174696f6e83
03706170706c69636174696f6e2f63626f72587f848a727268697a6f6d617469
632e726571756573740269707265766965772e3141534101415080f664626f64
7982820e81826372656606815820e37208280cc02adb1b4aa5bb87ed817ea8e0
b5ca18a2f5e8f42c897c365026555820d75a980182b10ab7d54bfed3c964073a
0ee172f3daa62325af021a68f707511a410880f6`;

// receipts §5, by hand.
const Z = wrap(K, COVERAGE, receiptInner(QA, "01", D));
const z = sha(Z);
const W = wrap(K, COVERAGE, receiptInner(QA, "01", null));
const w = sha(W);
const P = wrap(J, OBSERVATION, observationInner(QA, K, "01", [z]));
const T = wrap(J, OBSERVATION, observationInner(QA, K, "02", [w]));
const S2 = wrap(J, OBSERVATION, observationInner(QA, K, "03", []));
const BOTH = wrap(J, OBSERVATION, observationInner(QA, K, "04", [w, z]));
const SELF = wrap(K, OBSERVATION, observationInner(QA, K, "05", [z]));
const ZM = wrap(K, COVERAGE, receiptInner(QM, "01", D));
const P_M = wrap(J, OBSERVATION, observationInner(QA, K, "01", [sha(ZM)]));

const qa = decodeOk(unhex(QA));
const qm = decodeOk(unhex(QM));
const q1 = decodeOk(unhex(Q1));

function decodeOk(bytes: Uint8Array): Request {
  const r = decodeRequest(bytes);
  assert.ok(r.ok, "fixture request");
  return r.request;
}

const receiptInput = (over: Partial<Record<keyof ReceiptInput, unknown>> = {}): ReceiptInput =>
  ({ request: qa, author: unhex(K), qualification: 1, answer: unhex(D), ...over }) as ReceiptInput;
const observationInput = (over: Partial<Record<keyof ObservationInput, unknown>> = {}): ObservationInput =>
  ({ request: qa, author: unhex(J), issuer: unhex(K), token: unhex("01"), members: [unhex(z)], ...over }) as ObservationInput;

function built(r: ReturnType<typeof makeReceipt>): Uint8Array {
  assert.ok(r.ok, `construction refused: ${r.ok ? "" : r.reason}`);
  assert.equal(hex(r.ref), sha(r.bytes));
  return r.bytes;
}

type Kind = "receipt" | "observation" | "assertion";
function decoded(bytes: Uint8Array, kind: Kind, meter?: EvidenceWork, pin?: Uint8Array): DecodeEvidenceResult & { ok: true } {
  const r = decodeEvidence(bytes, pin, meter);
  assert.ok(r.ok, `decode refused: ${r.ok ? "" : r.reason}`);
  assert.equal(r.kind, kind);
  assert.equal(hex(r.bytes), hex(bytes));
  assert.equal(hex(r.ref), sha(bytes));
  return r;
}
const refused = (bytes: Uint8Array, reason: string, pin?: Uint8Array) =>
  assert.deepEqual(decodeEvidence(bytes, pin), { ok: false, reason });

/** Reconstruct from the decoded fields, on the same meter if given, and require the same bytes. */
function rebuild(r: DecodeEvidenceResult, meter?: EvidenceWork): Uint8Array {
  assert.ok(r.ok);
  if (r.kind === "receipt") return built(makeReceipt(r.receipt, meter));
  if (r.kind === "observation") return built(makeObservation(r.observation, meter));
  assert.fail("an ordinary assertion has no evidence fields");
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: the published bodies

describe("receipts §2 evidence bodies", () => {
  const C = wrap(K, COVERAGE, receiptInner(Q1, "02", H_DIGEST));
  const O = wrap(J, OBSERVATION, observationInner(Q1, K, "07", [sha(C)]));
  const S = wrap(J, OBSERVATION, observationInner(Q1, K, "08", []));

  test("C, O and S: hand bytes, lengths and Refs as published", () => {
    assert.equal(hex(C), clean(C_PUB));
    assert.equal(hex(O), clean(O_PUB));
    assert.equal(hex(S), clean(S_PUB));
    assert.deepEqual([C.length, O.length, S.length], [239, 278, 244]);
    assert.equal(receiptInner(Q1, "02", H_DIGEST).length, 125);
    assert.equal(sha(C), "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2");
    assert.equal(sha(O), "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d");
    assert.equal(sha(S), "0f9756d6f53c186c68067890b42e87569acf34925855ee8b41500072cb346cc1");
  });

  test("construction, classification, fields and exact reconstruction", () => {
    assert.equal(hex(built(makeReceipt({ request: q1, author: unhex(K), qualification: 2, answer: unhex(H_DIGEST) }))), hex(C));
    const c = decoded(C, "receipt");
    assert.ok(c.kind === "receipt");
    assert.ok(sameRequest(c.receipt.request, q1));
    assert.deepEqual([hex(c.receipt.author), c.receipt.qualification, hex(c.receipt.answer!)], [K, 2, H_DIGEST]);
    assert.equal(hex(rebuild(c)), hex(C));

    const o = decoded(O, "observation");
    assert.ok(o.kind === "observation");
    assert.deepEqual(
      [hex(o.observation.author), hex(o.observation.issuer), hex(o.observation.token), o.observation.members.map(hex)],
      [J, K, "07", [sha(C)]],
    );
    assert.equal(hex(rebuild(o)), hex(O));
    const s = decoded(S, "observation");
    assert.ok(s.kind === "observation");
    assert.deepEqual(s.observation.members, []);
    assert.equal(hex(rebuild(s)), hex(S));
  });
});

describe("receipts §5 did the archive report zero rows", () => {
  test("q is A's 113-octet question and D is the digest of its typed empty response", () => {
    assert.equal(unhex(QA).length, 113);
    assert.equal(sha(unhex(QA)), "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052");
    const empty = makeValue(responseType(qa), []);
    assert.ok(empty.ok);
    const encoded = encodeValue(empty.value);
    assert.equal(encoded.bytes.length, 114);
    assert.equal(hex(encoded.digest), D);
  });

  const table: [string, Uint8Array, number, string][] = [
    ["Z", Z, 263, "f6b38162f16131bab3d44b5cf77a2a2805e5070e434cb47e1f493dc67aaba96f"],
    ["P", P, 302, "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5"],
    ["W", W, 230, "c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f"],
    ["T", T, 302, "1569668c3e05e58e733850ab1ac03835991a0ae56ffad43e08c8e668f9a09f6d"],
    ["S2", S2, 268, "30fc3e350e000f7fd2ed03feb409477dd440463df197d4bfe2f778a212739ae8"],
    ["Both", BOTH, 336, "7570c7691d6ccf863e32c594701aca5e5351d11d8445dab98c354f53f005251c"],
    ["Self", SELF, 302, "d2d5509a3f08cad9def7c01a978e05fdd846919aa4331a3e93dbabdd6dda36f9"],
  ];

  test("the seven bodies: hand lengths and Refs as published, inner lengths 149 and 185", () => {
    for (const [name, bytes, length, ref] of table) {
      assert.equal(bytes.length, length, name);
      assert.equal(sha(bytes), ref, name);
    }
    assert.equal(receiptInner(QA, "01", D).length, 149);
    assert.equal(observationInner(QA, K, "01", [z]).length, 185);
  });

  test("each body is built from its fields, decoded to them and rebuilt exactly", () => {
    const receipts: [Uint8Array, string | null][] = [[Z, D], [W, null]];
    for (const [bytes, answer] of receipts) {
      assert.equal(hex(built(makeReceipt(receiptInput({ answer: answer === null ? null : unhex(answer) })))), hex(bytes));
      const r = decoded(bytes, "receipt");
      assert.ok(r.kind === "receipt");
      assert.ok(sameRequest(r.receipt.request, qa));
      assert.equal(hex(r.receipt.author), K);
      assert.equal(r.receipt.qualification, 1);
      assert.equal(r.receipt.answer === null ? null : hex(r.receipt.answer), answer);
      assert.equal(hex(rebuild(r)), hex(bytes));
    }
    const observations: [Uint8Array, string, string, string[]][] = [
      [P, J, "01", [z]],
      [T, J, "02", [w]],
      [S2, J, "03", []],
      [BOTH, J, "04", [w, z]],
      [SELF, K, "05", [z]],
    ];
    for (const [bytes, author, token, members] of observations) {
      const input = observationInput({ author: unhex(author), token: unhex(token), members: members.map(unhex) });
      assert.equal(hex(built(makeObservation(input))), hex(bytes));
      const o = decoded(bytes, "observation");
      assert.ok(o.kind === "observation");
      assert.ok(sameRequest(o.observation.request, qa));
      assert.deepEqual(
        [hex(o.observation.author), hex(o.observation.issuer), hex(o.observation.token), o.observation.members.map(hex)],
        [author, K, token, members],
      );
      assert.equal(hex(rebuild(o)), hex(bytes));
    }
  });

  test("qualifications 0 and 2 and an all-zero answer are distinct complete receipts", () => {
    const rows: [number, string, string][] = [
      [0, D, "c1c0dac12ca7a873854d80da6ccdb2b44752029b78fbd99d5d79fde78a9246d2"],
      [2, D, "0d5f60c0e6b7a5fb967ce3012ce3ccb70da2c345375ac83c739a988868af2bb6"],
      [1, "00".repeat(32), "49df1da641fafd6d8a6519a589841209187e9a67e4eaffc5b3786dfecc9035f5"],
    ];
    for (const [qual, answer, ref] of rows) {
      const hand = wrap(K, COVERAGE, receiptInner(QA, hd(0, qual), answer));
      assert.deepEqual([hand.length, sha(hand)], [263, ref]);
      assert.equal(hex(built(makeReceipt(receiptInput({ qualification: qual, answer: unhex(answer) })))), hex(hand));
      const r = decoded(hand, "receipt");
      assert.ok(r.kind === "receipt");
      assert.equal(r.receipt.qualification, qual);
      assert.equal(hex(r.receipt.answer!), answer);
    }
  });

  test("host qualification −0 and 0 give identical bytes and both inspect as 0", () => {
    const zero = built(makeReceipt(receiptInput({ qualification: 0 })));
    const negative = built(makeReceipt(receiptInput({ qualification: -0 })));
    assert.equal(hex(negative), hex(zero));
    for (const bytes of [zero, negative]) {
      const r = decoded(bytes, "receipt");
      assert.ok(r.kind === "receipt");
      assert.ok(Object.is(r.receipt.qualification, 0));
    }
  });

  test("M's question about n: a receipt for another q; the edited observation still has the form", () => {
    assert.deepEqual([ZM.length, sha(ZM)], [263, "0b8ba14f955cc1a5b3aa4d3da4f4c9cacbdf2a3c30aa1c8c563f8f71886ad563"]);
    assert.deepEqual([P_M.length, sha(P_M)], [302, "718528d16f0b4d826e7c1d9b6cab7dbfa66629cb5f120e4c76c32e3dad94edd6"]);
    assert.equal(hex(built(makeReceipt(receiptInput({ request: qm })))), hex(ZM));
    assert.notEqual(sha(ZM), z, "the same K, qualification and D still give a different receipt");
    const m = decoded(ZM, "receipt");
    assert.ok(m.kind === "receipt");
    // Compare the two checked requests on their own: same key, different source and revision.
    assert.ok(!sameRequest(m.receipt.request, qa));
    assert.ok(sameRequest(m.receipt.request, qm));
    const [fm, fa] = [inspectRequest(m.receipt.request), inspectRequest(qa)];
    assert.deepEqual([hex(fm.source), hex(fm.revision)], ["4d", "02"]);
    assert.deepEqual([hex(fa.source), hex(fa.revision)], ["41", "01"]);
    assert.equal(hex(encodeValue(fm.key).bytes), hex(encodeValue(fa.key).bytes));
    assert.equal(hex(m.receipt.answer!), D);
    // Recognition resolves no member: the observation lists ZM's Ref for A's question.
    assert.equal(hex(built(makeObservation(observationInput({ members: [unhex(sha(ZM))] })))), hex(P_M));
    const o = decoded(P_M, "observation");
    assert.ok(o.kind === "observation");
    assert.ok(sameRequest(o.observation.request, qa));
    assert.deepEqual(o.observation.members.map(hex), [sha(ZM)]);
  });

  test("Withdraw carries 21 receipts and 21 observations with their exact proofs inside the evaluation", () => {
    // handoff §4. Pin the evaluation bytes. Its last field (15 §2) is an ordered array
    // of 42 byte strings, each a 167-octet proof. No evaluation decoder is needed here.
    const file = readFile(readFileSync(new URL("../../vectors/alg2/handoff/withdrawal.cbor", import.meta.url)));
    assert.ok(file.ok);
    const evaluation = file.members.find(b => sha(b) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492");
    assert.ok(evaluation);
    assert.equal(evaluation.length, 11_856);
    const receipts = new Map<string, string>();
    const observations = new Map<string, string>();
    const proofs: string[] = [];
    for (const bytes of file.members) {
      const result = decodeEvidence(bytes);
      if (!result.ok || result.kind === "assertion") continue;
      assert.deepEqual(rebuild(result), bytes);
      if (result.kind === "receipt") {
        const r = result.receipt;
        assert.equal(r.qualification, 1);
        assert.ok(r.answer);
        receipts.set(hex(encodeRequest(r.request)), hex(result.ref));
      } else {
        const o = result.observation;
        assert.equal(hex(o.issuer), K);
        assert.equal(hex(o.token), "01");
        assert.equal(o.members.length, 1);
        observations.set(hex(encodeRequest(o.request)), hex(o.members[0]!));
      }
      const signed = signAssertion(bytes, "author", result.kind === "receipt" ? SEED_K : SEED_J);
      assert.ok(signed.ok);
      proofs.push(hex(signed.proof));
    }
    assert.equal(receipts.size, 21);
    assert.deepEqual(observations, receipts);
    assert.equal(proofs.length, 42);
    const field = unhex(ar(...proofs.sort().map(bs)));
    assert.deepEqual(evaluation.subarray(-field.length), field);
  });

  test("Z and P signed by K and J: proof lengths and hashes, authorship and the withdrawal file", () => {
    const zp = signAssertion(Z, "author", SEED_K);
    const pp = signAssertion(P, "author", SEED_J);
    assert.ok(zp.ok && pp.ok);
    assert.deepEqual([zp.proof.length, pp.proof.length], [167, 167]);
    assert.equal(sha(zp.proof), "dbe0ded37b788da9882ca037df2fdea02c48fc17449eaa5e33115e4ca07db2b1");
    assert.equal(sha(pp.proof), "1baefb6309ac322199b13285daa57ad95de737e67a0e3d77f5151eef75933224");
    for (const [body, proof, author] of [[Z, zp.proof, K], [P, pp.proof, J]] as const) {
      const v = verifyProof(body, proof);
      assert.ok(v.ok && v.supportsAuthor);
      assert.equal(hex(v.signer), author);
    }
    // Each exact item occurs once in the withdrawal file. The bodies are members of their own;
    // the two proofs travel inside the evaluation member.
    const raw = readFileSync(new URL("../../vectors/alg2/handoff/withdrawal.cbor", import.meta.url));
    const occurrences = (item: Uint8Array) => {
      let n = 0;
      for (let at = raw.indexOf(item); at >= 0; at = raw.indexOf(item, at + 1)) n++;
      return n;
    };
    for (const item of [Z, P, zp.proof, pp.proof, ZM]) assert.equal(occurrences(item), 1);
    const file = readFile(raw);
    assert.ok(file.ok);
    const members = new Set(file.members.map(hex));
    for (const item of [Z, P, ZM]) assert.ok(members.has(hex(item)));

    // J's co-signature on Z keeps Z's Ref and cannot establish K's authorship.
    const co = signAssertion(Z, "co-sign", SEED_J);
    assert.ok(co.ok);
    const cv = verifyProof(Z, co.proof);
    assert.ok(cv.ok && !cv.supportsAuthor);
    assert.deepEqual([hex(cv.ref), hex(cv.signer)], [z, J]);
    const r = decoded(Z, "receipt");
    assert.ok(r.kind === "receipt");
    assert.equal(hex(r.receipt.author), K);
    // Z's proof offered against a changed body.
    const changed = wrap(K, COVERAGE, receiptInner(QA, "00", D));
    assert.deepEqual(verifyProof(changed, zp.proof), { ok: false, reason: "address-mismatch" });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: when only the assertion survives, and 02 refusals

describe("ordinary assertions and refusals", () => {
  const ZWRAP = wrap(K, COVERAGE, unhex(ar(bs(QA), "01", bs(D))));
  const ZZ = wrap(J, OBSERVATION, observationInner(QA, K, "06", [z, z]));
  const ZW = wrap(J, OBSERVATION, observationInner(QA, K, "06", [z, w]));

  test("the three published edits are ordinary assertions with their Refs", () => {
    const rows: [Uint8Array, number, string][] = [
      [ZWRAP, 265, "d220cb7f13afcf4bfd01c9a6fa4d7f895ad0b3015f4ca11be1febaa437b02a67"],
      [ZZ, 336, "fd3adb65498a98c225ed41692d806cc13b837b876dbd3c60435b4233a11f1226"],
      [ZW, 336, "97ce894b9cbf71dc4950bc588ebd1e9b181817ce1e508bff81492eece13338e8"],
    ];
    for (const [bytes, length, ref] of rows) {
      assert.deepEqual([bytes.length, sha(bytes)], [length, ref]);
      const r = decoded(bytes, "assertion");
      assert.deepEqual(Object.keys(r).sort(), ["bytes", "kind", "ok", "ref"]);
    }
    for (const members of [[z, z], [z, w]]) {
      assert.deepEqual(makeObservation(observationInput({ token: unhex("06"), members: members.map(unhex) })), {
        ok: false,
        reason: "invalid-fields",
      });
    }
  });

  test("an author proof verifies on the wrapped-q body, which stays ordinary", () => {
    const signed = signAssertion(ZWRAP, "author", SEED_K);
    assert.ok(signed.ok);
    const v = verifyProof(ZWRAP, signed.proof);
    assert.ok(v.ok && v.supportsAuthor);
    decoded(ZWRAP, "assertion");
  });

  const zInner = receiptInner(QA, "01", D);
  const pInner = observationInner(QA, K, "01", [z]);
  const ordinary: [string, Uint8Array][] = [
    ["a second pointer", wrap(K, COVERAGE, zInner, { extra: [ar(tx("x"), ar("02", tx("y")), NULL)] })],
    ["a present authored time", wrap(K, COVERAGE, zInner, { authored: "00" })],
    ["a present lower time", wrap(K, COVERAGE, zInner, { lower: "00" })],
    ["a present upper time", wrap(K, COVERAGE, zInner, { upper: "00" })],
    ["media application/octet-stream", wrap(K, COVERAGE, zInner, { media: "application/octet-stream" })],
    ["an unknown role", wrap(K, "rhizomatic.receipt", zInner)],
    ["the observation role on a receipt", wrap(K, OBSERVATION, zInner)],
    ["the coverage role on an observation", wrap(J, COVERAGE, pInner)],
    ["a Text target", unhex(clean(hex(wrap(K, COVERAGE, zInner))).replace(clean(`83 03 ${tx(CBOR)} ${hd(2, zInner.length)} ${hex(zInner)}`), ar("02", tx("x"))))],
    ["an incomplete receipt array", wrap(K, COVERAGE, unhex(ar(QA, "01")))],
    ["a receipt array with an extra item", wrap(K, COVERAGE, unhex(ar(QA, "01", bs(D), NULL)))],
    ["an incomplete observation array", wrap(J, OBSERVATION, unhex(ar(QA, bs(K), bs("01"))))],
    ["trailing data inside the contents", wrap(K, COVERAGE, concat(zInner, unhex(NULL)))],
    ["a nonminimal qualification", wrap(K, COVERAGE, unhex(ar(QA, "1801", bs(D))))],
    ["qualification 3", wrap(K, COVERAGE, receiptInner(QA, "03", D))],
    ["a negative qualification", wrap(K, COVERAGE, receiptInner(QA, "20", D))],
    ["an unsupported q", wrap(K, COVERAGE, receiptInner(QA.replace("72657175657374" + "02", "72657175657374" + "03"), "01", D))],
    ["a malformed q", wrap(K, COVERAGE, receiptInner(QA.replace("68696e636f6d696e67", "68496e636f6d696e67"), "01", D))],
    ["a q digest in place of q", wrap(K, COVERAGE, unhex(ar(bs(sha(unhex(QA))), "01", bs(D))))],
    ["an empty digest", wrap(K, COVERAGE, unhex(ar(QA, "01", bs(""))))],
    ["a 31-octet digest", wrap(K, COVERAGE, unhex(ar(QA, "01", bs(D.slice(2)))))],
    ["a short issuer", wrap(J, OBSERVATION, unhex(ar(QA, bs(K.slice(2)), bs("01"), ar(bs(z)))))],
    ["an empty token", wrap(J, OBSERVATION, observationInner(QA, K, "", [z]))],
    ["a 31-octet member", wrap(J, OBSERVATION, observationInner(QA, K, "01", [z.slice(2)]))],
    ["a long member", wrap(J, OBSERVATION, observationInner(QA, K, "01", [`${z}00`]))],
    ["a member list that is not an array", wrap(J, OBSERVATION, unhex(ar(QA, bs(K), bs("01"), bs(z))))],
  ];
  for (const [name, bytes] of ordinary) {
    test(`ordinary: ${name}`, () => {
      decoded(bytes, "assertion");
    });
  }

  test("construction refuses each malformed field with invalid-fields and no body", () => {
    const bad = { ok: false, reason: "invalid-fields" };
    for (const author of [unhex(K.slice(2)), unhex(`${K}00`), K, null, [...unhex(K)]]) {
      assert.deepEqual(makeReceipt(receiptInput({ author })), bad);
      assert.deepEqual(makeObservation(observationInput({ author })), bad);
    }
    for (const qualification of [3, -1, 1.5, 1n, "1", null, NaN]) assert.deepEqual(makeReceipt(receiptInput({ qualification })), bad);
    for (const answer of [new Uint8Array(0), unhex(D.slice(2)), undefined, D]) assert.deepEqual(makeReceipt(receiptInput({ answer })), bad);
    for (const issuer of [unhex(K.slice(2)), null]) assert.deepEqual(makeObservation(observationInput({ issuer })), bad);
    for (const token of [new Uint8Array(0), "01", null]) assert.deepEqual(makeObservation(observationInput({ token })), bad);
    for (const members of [null, unhex(z), [unhex(z.slice(2))], [unhex(`${z}00`)], [z]]) {
      assert.deepEqual(makeObservation(observationInput({ members })), bad);
    }
  });

  test("02 order: framing, profile, body rules, then the address", () => {
    refused(Z.subarray(0, Z.length - 1), "invalid-encoding", unhex(z)); // a truncated outer body
    refused(wrap(K, COVERAGE, zInner, { profile: "preview.2" }), "unsupported", unhex(z));
    // Context "c" on the Bytes pointer violates the assertion rules themselves.
    refused(wrap(K, COVERAGE, zInner, { context: "c" }), "invalid-body", unhex(z));
    refused(Z, "address-mismatch", unhex(w));
    decoded(Z, "receipt", undefined, unhex(z));
  });

  test("item boundaries are offsets into the view and charge only the scanned item", () => {
    const bytes = unhex("ff 82 01 62 6162 f6 ff").subarray(1, 7);
    const work = new Work();
    for (const at of [-1, 0.5, NaN, Infinity, bytes.length]) assert.equal(itemEnd(bytes, at, work), null);
    assert.deepEqual([work.framed, work.items], [0, 0]);
    assert.equal(itemEnd(bytes, 0, work), 5);
    assert.equal(itemEnd(bytes, 5, work), 6);
    assert.deepEqual([work.framed, work.items], [6, 4]);
  });

  test("32,768 nested one-item arrays around null as q: ordinary, with no deep recursion", () => {
    const nested = `${"81".repeat(32_768)}f6`;
    const bytes = wrap(K, COVERAGE, receiptInner(nested, "01", D));
    decoded(bytes, "assertion");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: ownership, single reads and snapshots

describe("ownership, shared storage, offsets and single reads", () => {
  test("mutating supplied fields after construction changes nothing", () => {
    const author = unhex(J);
    const issuer = unhex(K);
    const token = unhex("01");
    const member = unhex(z);
    const members = [member];
    const bytes = built(makeObservation({ request: qa, author, issuer, token, members }));
    for (const b of [author, issuer, token, member]) b.fill(0xee);
    members.push(unhex(w));
    assert.equal(hex(bytes), hex(P));
    const answer = unhex(D);
    const receipt = makeReceipt(receiptInput({ answer }));
    answer.fill(0);
    assert.equal(hex(built(receipt)), hex(Z));
  });

  test("decoded bytes and fields are independent of the input and of one another", () => {
    const input = new Uint8Array(P);
    const r = decoded(input, "observation");
    assert.ok(r.kind === "observation");
    input.fill(0);
    assert.equal(hex(r.bytes), hex(P));
    const { observation } = r;
    for (const b of [r.bytes, r.ref, observation.author, observation.issuer, observation.token, ...observation.members]) {
      const others: string[] = [r.bytes, r.ref, observation.author, observation.issuer, observation.token, ...observation.members]
        .filter((x) => x !== b).map(hex);
      b.fill(0xab);
      assert.deepEqual([r.bytes, r.ref, observation.author, observation.issuer, observation.token, ...observation.members]
        .filter((x) => x !== b).map(hex), others);
    }
    observation.members.push(unhex(w));
    assert.equal(hex(encodeRequest(observation.request)), QA);
    const again = decoded(P, "observation");
    assert.ok(again.kind === "observation");
    assert.deepEqual(again.observation.members.map(hex), [z]);
    const receipt = decoded(new Uint8Array(Z), "receipt");
    assert.ok(receipt.kind === "receipt");
    receipt.bytes.fill(1);
    assert.equal(hex(receipt.receipt.author), K);
    assert.equal(hex(receipt.receipt.answer!), D);
  });

  test("shared storage and offset views use one snapshot of the real extent", () => {
    const shared = new Uint8Array(new SharedArrayBuffer(Z.length + 7), 3, Z.length);
    shared.set(Z);
    const m = new EvidenceWork();
    decoded(shared, "receipt", m);
    assert.equal(m.supplied, Z.length);
    // An offset Buffer view with neighbouring octets in its pool, and offset field views.
    const pool = Buffer.alloc(P.length + 64, 0xcc);
    pool.set(P, 17);
    decoded(pool.subarray(17, 17 + P.length), "observation");
    const keys = Buffer.from(`${K}${J}${z}`, "hex");
    const pin = Buffer.concat([Buffer.alloc(5), Buffer.from(sha(P), "hex"), Buffer.alloc(5)]);
    decoded(P, "observation", undefined, pin.subarray(5, 37));
    const bytes = built(makeObservation(observationInput({
      issuer: keys.subarray(0, 32),
      author: keys.subarray(32, 64),
      members: [keys.subarray(64, 96)],
      token: Buffer.from([0x99, 0x01, 0x99]).subarray(1, 2),
    })));
    assert.equal(hex(bytes), hex(P));
    const sharedAuthor = new Uint8Array(new SharedArrayBuffer(40), 4, 32);
    sharedAuthor.set(unhex(K));
    assert.equal(hex(built(makeReceipt(receiptInput({ author: sharedAuthor })))), hex(Z));
  });

  test("shadowed length and buffer properties do not change the extent read", () => {
    const view = new Uint8Array(Z);
    Object.defineProperty(view, "length", { value: 3 });
    const r = decodeEvidence(view);
    assert.ok(r.ok && r.kind === "receipt");
    assert.equal(hex(r.bytes), hex(Z));
    const author = unhex(K);
    Object.defineProperty(author, "length", { value: 31 });
    assert.equal(hex(built(makeReceipt(receiptInput({ author })))), hex(Z));
  });

  test("each caller field is read once: handles, then the author and fields in wire order", () => {
    const log: string[] = [];
    const fields: Record<string, unknown> = { request: qa, author: unhex(J), issuer: unhex(K), token: unhex("01") };
    const members = new Proxy([unhex(w), unhex(z)], {
      get(t, p, r) {
        if (typeof p === "string") log.push(`members.${p}`);
        return Reflect.get(t, p, r);
      },
    });
    const input = new Proxy({ ...fields, members }, {
      get(t, p, r) {
        if (typeof p === "string") log.push(p);
        return Reflect.get(t, p, r);
      },
    });
    assert.equal(hex(built(makeObservation(input as unknown as ObservationInput))), hex(wrap(J, OBSERVATION, observationInner(QA, K, "01", [w, z]))));
    assert.deepEqual(log, ["request", "author", "issuer", "token", "members", "members.length", "members.0", "members.1"]);
    log.length = 0;
    const receipt = new Proxy({ request: qa, author: unhex(K), qualification: 1, answer: unhex(D) }, {
      get(t, p, r) {
        if (typeof p === "string") log.push(p);
        return Reflect.get(t, p, r);
      },
    });
    assert.equal(hex(built(makeReceipt(receipt))), hex(Z));
    assert.deepEqual(log, ["request", "author", "qualification", "answer"]);
  });

  test("a getter that changes earlier fields cannot reach the body: bytes are owned as read", () => {
    const author = unhex(J);
    const input = {
      request: qa,
      author,
      issuer: unhex(K),
      get token() {
        author.fill(0);
        return unhex("01");
      },
      members: [unhex(z)],
    };
    assert.equal(hex(built(makeObservation(input))), hex(P));
  });

  test("forged handles are TypeError before any field is read; host errors propagate", () => {
    const untouchable = new Proxy({}, { get() { throw new Error("unexpected input access"); } });
    assert.throws(() => makeReceipt(untouchable as ReceiptInput, Object.create(EvidenceWork.prototype)), TypeError);
    assert.throws(() => makeObservation(untouchable as ObservationInput, Object.create(EvidenceWork.prototype)), TypeError);
    assert.throws(() => decodeEvidence(Z, undefined, Object.create(EvidenceWork.prototype)), TypeError);
    assert.throws(() => new EvidenceWork(Object.create(RequestWork.prototype)), TypeError);
    const log: string[] = [];
    const forged = new Proxy(receiptInput({ request: Object.create(Request.prototype) }), {
      get(t, p, r) {
        if (typeof p === "string") log.push(p);
        return Reflect.get(t, p, r);
      },
    });
    assert.throws(() => makeReceipt(forged), TypeError);
    assert.deepEqual(log, ["request"]);
    assert.throws(() => makeObservation(observationInput({ request: unhex(QA) })), TypeError);
    assert.throws(() => makeReceipt(null as unknown as ReceiptInput), TypeError);
    assert.throws(() => decodeEvidence([...Z] as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeEvidence(Z, unhex(D.slice(2))), TypeError);
    const boom = new Error("host failure");
    const failing = { ...observationInput(), get token(): Uint8Array { throw boom; } };
    assert.throws(() => makeObservation(failing), (e) => e === boom);
  });

  // A prototype lookup during the key decoder's meter check can run caller code. Changing the
  // clock octet of q from null to 0 in the caller's copy would still give a valid request.
  test("a key meter prototype trap changing the caller's clock octet during decode", () => {
    const input = new Uint8Array(Z);
    const clock = hex(Z).indexOf(QA) / 2 + 38;
    assert.equal(input[clock], 0xf6);
    const values = new ValueWork();
    let fired = 0;
    Object.setPrototypeOf(values, new Proxy(ValueWork.prototype, {
      getPrototypeOf(target) {
        fired++;
        input[clock] = 0;
        return target;
      },
    }));
    const r = decodeEvidence(input, undefined, new EvidenceWork(new RequestWork(values)));
    assert.ok(fired > 0, "the trap ran during decoding");
    assert.ok(r.ok && r.kind === "receipt");
    assert.equal(input[clock], 0);
    assert.equal(hex(r.bytes), hex(Z));
    assert.equal(hex(r.ref), z);
    assert.equal(inspectRequest(r.receipt.request).at, null);
    assert.ok(sameRequest(r.receipt.request, qa));
    assert.equal(hex(rebuild(r)), hex(Z));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4 and 5: limits and work

describe("limits and work", () => {
  test("Z and P costs on each path, counted by hand", () => {
    // Decode Z: the 263-octet snapshot, then the chapter 02 decoder's copies of the author (32)
    // and contents (149), the request's snapshot of q (113) and its key's Ref (32), and the answer.
    const d = new EvidenceWork();
    decoded(Z, "receipt", d);
    assert.equal(d.supplied, 263);
    assert.equal(d.work.copied, 263 + 32 + 149 + 113 + 32 + 32);
    assert.equal(d.work.hashed, 263);
    // Framing: the body, the contents, q isolated, q again in the request decoder and its
    // 65-octet key pair.
    assert.equal(d.work.framed, 263 + 149 + 113 + 113 + 65);
    assert.deepEqual([d.emitted, d.members, d.comparisons, d.work.fractions], [0, 0, 0, 0]);
    assert.equal(d.request.supplied, 113);

    // Decode P: one member, no comparison.
    const p = new EvidenceWork();
    decoded(P, "observation", p);
    assert.deepEqual([p.members, p.comparisons], [1, 0]);
    assert.equal(p.work.copied, 302 + 32 + 185 + 113 + 32 + 32 + 1 + 32);
    assert.equal(p.work.hashed, 302);

    // Construct Z: author, q, answer copied in; the 149-octet inner array; then the chapter 02
    // writer copies author and contents and assembles 263 octets, hashed once.
    const c = new EvidenceWork();
    built(makeReceipt(receiptInput(), c));
    assert.equal(c.supplied, 32 + 32);
    assert.equal(c.emitted, 149 + 263);
    assert.equal(c.request.emitted, 113);
    assert.equal(c.work.copied, 32 + 113 + 32 + 32 + 149 + 263);
    assert.equal(c.work.hashed, 263);
    assert.equal(c.work.framed, 0);

    // Construct Both: two members, one comparison.
    const b = new EvidenceWork();
    built(makeObservation(observationInput({ token: unhex("04"), members: [unhex(w), unhex(z)] }), b));
    assert.deepEqual([b.members, b.comparisons], [2, 1]);
    assert.equal(b.emitted, 219 + 336);
  });

  test("refusal costs: nothing copied or emitted before an author refusal; framing charged on a decode refusal", () => {
    const c = new EvidenceWork();
    assert.deepEqual(makeReceipt(receiptInput({ author: new Uint8Array(31) }), c).ok, false);
    assert.deepEqual([c.supplied, c.work.copied, c.emitted, c.request.emitted], [0, 0, 0, 0]);
    const d = new EvidenceWork();
    assert.deepEqual(decodeEvidence(Z.subarray(0, 262), undefined, d), { ok: false, reason: "invalid-encoding" });
    assert.deepEqual([d.supplied, d.work.copied, d.work.hashed], [262, 262, 0]);
    assert.ok(d.work.framed > 0 && d.work.framed <= 262);
  });

  describe("65,536 members", () => {
    const member = (i: number) => {
      const b = new Uint8Array(32);
      new DataView(b.buffer).setUint32(28, i);
      return b;
    };
    const members = (n: number) => Array.from({ length: n }, (_, i) => member(i));
    /** By hand: [q, K, 01, members] with each member a 34-octet item. */
    const wire = (list: Uint8Array[], tail: Uint8Array = new Uint8Array(0)) => {
      const head = unhex(hd(4, 4) + QA + bs(K) + bs("01") + hd(4, list.length + (tail.length ? 1 : 0)));
      const items = new Uint8Array(34 * list.length);
      list.forEach((m, i) => {
        items.set([0x58, 0x20], 34 * i);
        items.set(m, 34 * i + 2);
      });
      return wrap(J, OBSERVATION, concat(head, items, tail));
    };

    test("2,228,499 body octets and 65,535 comparisons on each path", () => {
      assert.equal(MAX_MEMBERS, 65_536);
      const list = members(65_536);
      const bytes = wire(list);
      assert.equal(bytes.length, 2_228_499);
      const c = new EvidenceWork();
      assert.equal(hex(built(makeObservation(observationInput({ members: list }), c))), hex(bytes));
      assert.deepEqual([c.members, c.comparisons], [65_536, 65_535]);
      const d = new EvidenceWork();
      const r = decoded(bytes, "observation", d);
      assert.deepEqual([d.members, d.comparisons], [65_536, 65_535]);
      assert.ok(r.kind === "observation");
      assert.equal(r.observation.members.length, 65_536);
      assert.equal(hex(r.observation.members[65_535]!), hex(member(65_535)));
    });

    test("the first entry repeated at position 1 stops after one comparison", () => {
      const list = members(65_536);
      list[1] = list[0]!;
      const c = new EvidenceWork();
      assert.deepEqual(makeObservation(observationInput({ members: list }), c), { ok: false, reason: "invalid-fields" });
      assert.deepEqual([c.members, c.comparisons], [2, 1]);
      const d = new EvidenceWork();
      decoded(wire(list), "assertion", d);
      assert.deepEqual([d.members, d.comparisons], [2, 1]);
    });

    test("one extra ordered member stops with no entry visited; truncated it is ordinary data", () => {
      const list = members(65_537);
      let indexed = 0;
      const watched = new Proxy(list, {
        get(t, p, r) {
          if (typeof p === "string" && /^\d+$/.test(p)) indexed++;
          return Reflect.get(t, p, r);
        },
      });
      const c = new EvidenceWork();
      assert.throws(() => makeObservation(observationInput({ members: watched }), c), ExecutionLimit);
      assert.deepEqual([indexed, c.members, c.comparisons], [0, 0, 0]);
      const bytes = wire(list);
      const d = new EvidenceWork();
      assert.throws(() => decodeEvidence(bytes, undefined, d), ExecutionLimit);
      assert.deepEqual([d.members, d.comparisons], [0, 0]);
      // The same count with the last member cut to 31 octets under a 32-octet head.
      const truncated = wire(list.slice(0, 65_536), concat(unhex("5820"), member(65_536).subarray(0, 31)));
      decoded(truncated, "assertion");
    });
  });

  describe("a 16,776,942-octet token", () => {
    const N = 16_776_942;
    /** S2 by hand with the token replaced. */
    const wire = (n: number) => {
      const head = unhex(hd(4, 4) + QA + bs(K) + hd(2, n));
      return wrap(J, OBSERVATION, concat(head, new Uint8Array(n).fill(0x01), unhex("80")));
    };

    test("fits exactly on both paths; one more octet stops on both", () => {
      const bytes = wire(N);
      assert.equal(bytes.length, MAX_EVIDENCE_OCTETS);
      assert.equal(MAX_EVIDENCE_OCTETS, 16_777_216);
      const c = new EvidenceWork();
      const made = built(makeObservation(observationInput({ token: new Uint8Array(N).fill(1), members: [] }), c));
      assert.ok(Buffer.from(made).equals(Buffer.from(bytes)));
      const r = decoded(bytes, "observation");
      assert.ok(r.kind === "observation");
      assert.equal(r.observation.token.length, N);
      // Even an empty member list needs a head. One extra token octet must stop before
      // copying the token or reading the list.
      const o = new EvidenceWork();
      const tooLong = {
        ...observationInput(),
        token: new Uint8Array(N + 1).fill(1),
        get members(): Uint8Array[] { return assert.fail("the token already exceeds the limit"); },
      };
      assert.throws(() => makeObservation(tooLong, o), ExecutionLimit);
      assert.deepEqual([o.supplied, o.work.copied, o.emitted], [32 + 32, 32 + 113 + 32, 0]);
      // On decode the stop comes before any copy or framing.
      const over = wire(N + 1);
      assert.equal(over.length, MAX_EVIDENCE_OCTETS + 1);
      const d = new EvidenceWork();
      assert.throws(() => decodeEvidence(over, undefined, d), ExecutionLimit);
      assert.deepEqual([d.supplied, d.work.framed, d.work.copied], [0, 0, 0]);
    });
  });

  test("a q at its own size limit cannot be enclosed", () => {
    const wide = makeRequest({
      generation: 2,
      profile: "preview.1",
      source: unhex("53"),
      revision: new Uint8Array(16_777_124).fill(7),
      boundary: unhex("50"),
      cutoffs: [],
      at: null,
      index: "body",
      key: q1Key(),
    });
    assert.ok(wide.ok);
    const q = encodeRequest(wide.request);
    assert.equal(q.length, 16_777_216);
    const c = new EvidenceWork();
    assert.throws(() => makeReceipt(receiptInput({ request: wide.request }), c), ExecutionLimit);
    assert.equal(c.emitted, 0);
    const bytes = wrap(K, COVERAGE, concat(unhex("83"), q, unhex(`01 ${bs(D)}`)));
    const d = new EvidenceWork();
    assert.throws(() => decodeEvidence(bytes, undefined, d), ExecutionLimit);
    assert.deepEqual([d.supplied, d.work.framed, d.work.copied], [0, 0, 0]);
  });

  test("a q over its own cutoff limit is a host stop, not ordinary data", () => {
    const cuts = Array.from({ length: 65_537 }, (_, i) => ar("01", int(BigInt(i)), "f4")).join("");
    const q = hd(4, 10) + tx("rhizomatic.request") + "02" + tx("preview.1") + bs("53") + bs("01") + bs("50") +
      hd(4, 65_537) + cuts + NULL + tx("body") + clean(Q1).slice(-45 * 2);
    const bytes = wrap(K, COVERAGE, receiptInner(q, "01", D));
    const m = new EvidenceWork();
    assert.throws(() => decodeEvidence(bytes, undefined, m), ExecutionLimit);
    assert.equal(m.request.entries, 0);
  });

  describe("fraction accounting through the assertion and q", () => {
    const x = 1n << 8184n;
    // incoming with target alone carrying Number x/(x+1).
    const tREC = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
    const q = ar(
      tx("rhizomatic.request"), "02", tx("preview.1"), bs("53"), bs("01"), bs("50"), "80", NULL, tx("incoming"),
      ar(tREC(["target", "0a"]), ar(ar("01", int(x), int(x + 1n)))),
    );
    const receipt = wrap(K, COVERAGE, receiptInner(q, "01", D));

    test("a receipt decodes at exactly the budget, rebuilds with no more and a second decode stops", () => {
      assert.equal(FRACTION_BUDGET, 1024 * 1024);
      const m = new EvidenceWork();
      const r = decoded(receipt, "receipt", m);
      assert.equal(m.work.fractions, FRACTION_BUDGET);
      assert.equal(hex(rebuild(r, m)), hex(receipt));
      assert.equal(m.work.fractions, FRACTION_BUDGET);
      // Changing only the media type leaves ordinary data, read without touching q.
      decoded(wrap(K, COVERAGE, receiptInner(q, "01", D), { media: "application/octet-stream" }), "assertion", m);
      assert.equal(m.work.fractions, FRACTION_BUDGET);
      // A wrong expected Ref wins before any key checking.
      assert.deepEqual(decodeEvidence(receipt, unhex(z), m), { ok: false, reason: "address-mismatch" });
      assert.throws(() => decodeEvidence(receipt, undefined, m), ExecutionLimit);
    });
  });
});

function q1Key() {
  return inspectRequest(q1).key;
}

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test catches one named mutant and passes alone on the original.

describe("named faults", () => {
  test("fault: accepting wrapped q", () => {
    decoded(wrap(K, COVERAGE, unhex(ar(bs(QA), "01", bs(D)))), "assertion");
  });

  test("fault: conflating null with an all-zero digest", () => {
    const zero = built(makeReceipt(receiptInput({ answer: new Uint8Array(32) })));
    assert.equal(hex(built(makeReceipt(receiptInput({ answer: null })))), hex(W));
    assert.notEqual(hex(zero), hex(W));
    const a = decoded(zero, "receipt");
    const b = decoded(W, "receipt");
    assert.ok(a.kind === "receipt" && b.kind === "receipt");
    assert.equal(hex(a.receipt.answer!), "00".repeat(32));
    assert.equal(b.receipt.answer, null);
  });

  test("fault: losing an empty observation", () => {
    assert.equal(hex(built(makeObservation(observationInput({ token: unhex("03"), members: [] })))), hex(S2));
    const r = decoded(S2, "observation");
    assert.ok(r.kind === "observation");
    assert.deepEqual(r.observation.members, []);
  });

  test("fault: swapping observer and issuer", () => {
    assert.equal(hex(built(makeObservation(observationInput()))), hex(P));
    const r = decoded(P, "observation");
    assert.ok(r.kind === "observation");
    assert.deepEqual([hex(r.observation.author), hex(r.observation.issuer)], [J, K]);
  });

  test("fault: accepting duplicate members", () => {
    const zz = wrap(J, OBSERVATION, observationInner(QA, K, "06", [z, z]));
    decoded(zz, "assertion");
    assert.deepEqual(makeObservation(observationInput({ members: [unhex(z), unhex(z)] })), { ok: false, reason: "invalid-fields" });
  });

  test("fault: accepting descending members", () => {
    const zw = wrap(J, OBSERVATION, observationInner(QA, K, "06", [z, w]));
    decoded(zw, "assertion");
    assert.deepEqual(makeObservation(observationInput({ members: [unhex(z), unhex(w)] })), { ok: false, reason: "invalid-fields" });
  });

  test("fault: refusing an ordinary assertion for bad contents", () => {
    const r = decodeEvidence(wrap(K, COVERAGE, receiptInner(QA, "03", D)));
    assert.ok(r.ok);
    assert.equal(r.kind, "assertion");
  });

  test("fault: resetting the fraction allowance inside q", () => {
    // A q whose key holds Number 1/3: one unit of fraction work, on a meter with none left.
    const q = ar(
      tx("rhizomatic.request"), "02", tx("preview.1"), bs("53"), bs("01"), bs("50"), "80", NULL, tx("incoming"),
      ar(ar("0e", ar(ar(tx("target"), "0a"))), ar(ar("01", "01", "03"))),
    );
    const bytes = wrap(K, COVERAGE, receiptInner(q, "01", D));
    decoded(bytes, "receipt");
    const m = new EvidenceWork();
    Work.chargeFraction(m.work, 1024, 1024);
    assert.throws(() => decodeEvidence(bytes, undefined, m), ExecutionLimit);
  });
});
