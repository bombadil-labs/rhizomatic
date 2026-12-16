// Slice 2.4 (docs/alg2/2-4-at-reply.md): one bounded getRecord reply before the AT JSON checks of
// slice 2.3, and the per-body pointer ceiling of the assertion codec.
//
// Every reply is written here by hand as `{"uri":"U","cid":"C","value":V}` and its variants, with V
// the shared JSON fixture stripped only of surrounding whitespace. Offsets, octet counts, keys,
// CIDs and digests are transcribed from the brief and vectors/alg2/at-records.md. Where a value is
// a recipe, this file derives it with node:crypto from hand-assembled bytes, never with the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { decodeAssertion, encodeAssertion, ExecutionLimit, MAX_POINTERS, type AssertionBody } from "../src/assertion.ts";
import { boundedView, checkCarrier, COLLECTION, type Delivery } from "../src/at.ts";
import { checkJsonCarrier, inspectJsonDelivery, MAX_JSON } from "../src/at-json.ts";
import { MAX_REPLY, readRecordReply, type ReplyResult } from "../src/at-reply.ts";
import { encodeFile, receiveClaim, Work } from "../src/file.ts";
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
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");
const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");
/** Only the JSON whitespace of 17 §2 around the fixture. */
const strip = (bytes: Uint8Array): string => text(bytes).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, "");

/** Base32 lowercase, no padding, by one big integer: independent of the witness. */
function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = cat(prefix, digest(bytes));
  let n = BigInt(`0x${hx(octets)}`) << 2n;
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}
const recordCid = (record: Uint8Array): string => cidOf("01711220", record);
const rawCid = (member: Uint8Array): string => cidOf("01551220", member);

// 17 §2 binary layout of a blob record, from the literal hex of at-records.md §§1–2.
const TYPE = "65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031";
const DESCRIPTOR_TAIL = "65 2474797065 64 626c6f62 68 6d696d6554797065 78 18 6170706c69636174696f6e2f6f637465742d73747265616d";
const blobRecord = (digestHex: string, size: string): Uint8Array =>
  cat("a2 64 626c6f62 a4 63 726566 d8 2a 58 25 00 01 55 12 20", digestHex, "64 73697a65", size, DESCRIPTOR_TAIL, TYPE);
const MIME = "application/octet-stream";
const blobValue = (raw: string, size: number): string =>
  `{"$type":"${COLLECTION}","blob":{"$type":"blob","ref":{"$link":"${raw}"},"mimeType":"${MIME}","size":${size}}}`;
const dataValue = (member: Uint8Array): string => `{"$type":"${COLLECTION}","data":{"$bytes":"${b64(member)}"}}`;

// The requested location of the brief.
const DID = "did:web:lab.example";
const uriOf = (k: string): string => `at://${DID}/${COLLECTION}/${k}`;
const wrap = (k: string, cid: string, value: string): string => `{"uri":"${uriOf(k)}","cid":"${cid}","value":${value}}`;

const read = (k: string, reply: Uint8Array | string, work?: Work): ReplyResult =>
  readRecordReply(DID, k, typeof reply === "string" ? utf8(reply) : reply, work);
const outcome = (k: string, reply: Uint8Array | string): string => {
  const result = read(k, reply);
  return result.ok ? "ok" : result.reason;
};
/** The delivery of a reply that must pass. */
const delivered = (k: string, reply: Uint8Array | string): Delivery => {
  const result = read(k, reply);
  assert.ok(result.ok, "the reply passes");
  return result.delivery;
};
const reason = (result: { ok: boolean; reason?: string }): string => (result.ok ? "ok" : result.reason!);

// The claim of at-records.md §1 and the boundary value B of §2.
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const PROFILE = "69 707265766965772e31";
const HEAD = (generation: string): string =>
  `88 74 7268697a6f6d617469632e617373657274696f6e ${generation} ${PROFILE} 5820 ${K} f6 f6 f6`;
const A = h(`${HEAD("02")} 81 83 6178 82 00 f5 f6`);
const A_KEY = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const A_CID = "bafyreibkvuqtzrbzg2ekuq55vh6c2qj2tbw76vm2x37bwybwqcxec6icuy";
const P = h(`86 74 7268697a6f6d617469632e7369676e6174757265 02 ${PROFILE} 5820 ${K} 5820 ${A_KEY} 5840
  7b64af536257beea0c20c1382d49bf6dd4201562d04e8fba8e7968c9ccd9f8a4
  bc8029eb5174c2d417777f82cdfdbaf134e3602e933c2e4e28eb3c68e959c206`);
const P_KEY = "a7a26f6c2598ada039677ab7a46f0a36f0f844d47a18fefc08f229c4d27592ff";
const P_CID = "bafyreidojqf3wujja6lzgylce6jewavrlbk5vwxphqeb5mvyopsfdv7zku";
const VALUE = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31 02";
const B = cat(VALUE, "79 7fe0", xs(32_736));
const B_KEY = "ee03bcf70ffa760d7f2d211a56de05e880bfd085b36d206b089266c2e779e434";
const B_CID = "bafyreidl5pboha3eusq5xfg3zxhw5umairor7ifthn2uqsjyjnjsoqimju";
const CLAIM = vector("files/claim.cbor");

// V for each fixture: the shared JSON stripped only of surrounding whitespace.
const A_V = strip(vector("at/assertion.json"));
const P_V = strip(vector("at/proof.json"));
const B_V = strip(vector("at/blob.json"));
const A_REPLY = wrap(A_KEY, A_CID, A_V);
const P_REPLY = wrap(P_KEY, P_CID, P_V);
const B_REPLY = wrap(B_KEY, B_CID, B_V);

describe("extracting one value token (2-4-at-reply.md, evidence 1)", () => {
  for (const [name, reply, value, k, cid, total] of [
    ["A", A_REPLY, A_V, A_KEY, A_CID, 380],
    ["P", P_REPLY, P_V, P_KEY, P_CID, 500],
    ["B", B_REPLY, B_V, B_KEY, B_CID, 439],
  ] as const) {
    test(`${name}: the value starts at octet 200 of ${total}; the delivery is the caller's location and the exact token`, () => {
      const bytes = utf8(reply);
      assert.equal(bytes.length, total);
      assert.equal(text(bytes.subarray(200, 200 + utf8(value).length)), value);
      assert.equal(bytes.length, 200 + utf8(value).length + 1);
      const delivery = delivered(k, bytes);
      assert.deepEqual(Object.keys(delivery).sort(), ["cid", "collection", "did", "key", "record"]);
      assert.deepEqual(delivery, { did: DID, collection: COLLECTION, key: k, record: bytes.subarray(200, total - 1), cid });
      assert.ok(delivery.record.buffer !== bytes.buffer, "the token is an owned copy");
      assert.ok(text(delivery.record).includes("\n"), "whitespace inside the token is kept");
    });
  }

  test("the extracted tokens pass the AT JSON carrier: A and P at once, B after its blob is supplied", () => {
    const a = checkJsonCarrier(delivered(A_KEY, A_REPLY));
    assert.ok(a.ok);
    assert.deepEqual(a.candidate, A);
    assert.deepEqual(a.carrier.revision, null);
    const p = checkJsonCarrier(delivered(P_KEY, P_REPLY));
    assert.ok(p.ok);
    assert.deepEqual(p.candidate, P);
    const b = delivered(B_KEY, B_REPLY);
    assert.equal(reason(checkJsonCarrier(b)), "blob-unavailable");
    const withBlob = checkJsonCarrier({ ...b, blob: B });
    assert.ok(withBlob.ok);
    assert.deepEqual(withBlob.candidate, B);
  });

  const variants: [string, (k: string, cid: string, v: string) => string][] = [
    ["value first", (k, cid, v) => `{"value":${v},"uri":"${uriOf(k)}","cid":"${cid}"}`],
    ["cid, value, uri", (k, cid, v) => `{"cid":"${cid}","value":${v},"uri":"${uriOf(k)}"}`],
    ["escaped wrapper names", (k, cid, v) => `{"\\u0075ri":"${uriOf(k)}","c\\u0069d":"${cid}","v\\u0061lu\\u0065":${v}}`],
    ["escaped slashes in uri", (k, cid, v) => `{"uri":"${uriOf(k).replaceAll("/", "\\/")}","cid":"${cid}","value":${v}}`],
    ["whitespace around every token", (k, cid, v) => `\r\n\t { "uri" :\t"${uriOf(k)}" ,\n"cid"\r:  "${cid}"\n,  "value"\t:\n \r${v} \t\n\r}\n `],
  ];
  for (const [name, form] of variants) {
    for (const [member, v, k, cid] of [["A", A_V, A_KEY, A_CID], ["P", P_V, P_KEY, P_CID], ["B", B_V, B_KEY, B_CID]] as const) {
      test(`${name}, ${member}: the same exact token and CID`, () => {
        const delivery = delivered(k, form(k, cid, v));
        assert.equal(text(delivery.record), v);
        assert.equal(delivery.cid, cid);
      });
    }
  }

  test("a nested string with braces, a quoted field name and non-ASCII text survives exactly", () => {
    const value = `{ "note" : "} { \\"uri\\": \\"x\\" ] [ \\"value\\":", "ünï ✓ 𝄞" : [ 1 , { "}" : "{" } ] , "$type":"${COLLECTION}" }`;
    const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, value));
    assert.deepEqual(delivery.record, utf8(value));
    assert.equal(reason(checkJsonCarrier(delivery)), "invalid-record");
  });

  test("a deeply nested valid value below the ceiling is extracted without recursion", () => {
    const depth = 200_000;
    for (const value of [`${"[".repeat(depth)}${"]".repeat(depth)}`, `${'{"a":'.repeat(depth / 4)}0${"}".repeat(depth / 4)}`]) {
      const reply = wrap(A_KEY, A_CID, value);
      assert.ok(reply.length < MAX_REPLY);
      const delivery = delivered(A_KEY, reply);
      assert.equal(text(delivery.record), value);
      assert.equal(reason(checkJsonCarrier(delivery)), "invalid-record");
    }
  });
});

describe("recovering the claim from replies (2-4-at-reply.md, evidence 1)", () => {
  test("P first is pending; A then verifies K; the 278-octet file is the claim", () => {
    const p = inspectJsonDelivery(delivered(P_KEY, P_REPLY));
    assert.ok(p.ok && p.outcome.kind === "proof");
    const pending = receiveClaim([encodeFile([p.member]).bytes], h(A_KEY));
    assert.ok(pending.ok);
    assert.deepEqual(pending.pending, [P]);
    assert.deepEqual(pending.signers, []);
    const a = inspectJsonDelivery(delivered(A_KEY, `{"value":${A_V},"cid":"${A_CID}","uri":"${uriOf(A_KEY)}"}`));
    assert.ok(a.ok && a.outcome.kind === "body");
    for (const order of [[p.member, a.member], [a.member, p.member]]) {
      const file = encodeFile(order).bytes;
      assert.equal(file.length, 278);
      assert.deepEqual(file, CLAIM);
      const verified = receiveClaim([file], h(A_KEY));
      assert.ok(verified.ok);
      assert.deepEqual(verified.signers, [h(K)]);
      assert.equal(verified.author, true);
    }
  });

  test("Large and Proof of at-records.md §5 with a separate blob: the missing blob first", () => {
    const Large = h(`${HEAD("02")} 81 83 6178 82 02 79 7fb1 ${"78".repeat(32_689)} f6`);
    const LARGE_KEY = "a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6";
    const LARGE_CID = "bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali";
    const LARGE_RAW = "bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy";
    const PROOF_KEY = "a2b57497d4d3daff9bb1e125decc6d9ce17ba0ee9e308ab1028b6f1f0c2eb688";
    const PROOF_CID = "bafyreihhpcz65fmfjlzuld6yriazyza4zevvlrxi6h45wdd5eip5flaufi";
    const PROOF = vector("at/large-proof-record.cbor").subarray(8, 8 + 167);
    assert.equal(Large.length, 32_769);
    const proof = inspectJsonDelivery(delivered(PROOF_KEY, wrap(PROOF_KEY, PROOF_CID, dataValue(PROOF))));
    assert.ok(proof.ok && proof.outcome.kind === "proof");
    const large = delivered(LARGE_KEY, wrap(LARGE_KEY, LARGE_CID, blobValue(LARGE_RAW, 32_769)));
    assert.deepEqual(inspectJsonDelivery(large), { ok: false, stage: "carrier", reason: "blob-unavailable" });
    const body = inspectJsonDelivery({ ...large, blob: Large });
    assert.ok(body.ok);
    assert.deepEqual(body.member, Large);
    assert.equal(body.carrier.blobCid, LARGE_RAW);
    assert.ok(verifyProof(Large, proof.member).ok);
    const file = encodeFile([proof.member, body.member]).bytes;
    assert.equal(file.length, 32_970);
    assert.equal(key(file), "efefd01f95eea03ad881faac4d77c0425f3ab9228ff65e4f1beb4c867ff2d583");
  });
});

describe("wrapper faults are unavailable (2-4-at-reply.md, evidence 2)", () => {
  const U = `"${uriOf(A_KEY)}"`;
  const C = `"${A_CID}"`;
  const fields: [string, string][] = [["uri", U], ["cid", C], ["value", A_V]];
  const join = (pairs: [string, string][]): string => `{${pairs.map(([n, v]) => `"${n}":${v}`).join(",")}}`;

  test("the complete wrapper passes", () => assert.equal(outcome(A_KEY, join(fields)), "ok"));
  for (const [i, [name, value]] of fields.entries()) {
    const others = fields.filter((_, j) => j !== i);
    test(`${name} omitted`, () => assert.equal(outcome(A_KEY, join(others)), "unavailable"));
    test(`${name} repeated with an identical value`, () =>
      assert.equal(outcome(A_KEY, join([...fields, [name, value]])), "unavailable"));
    const escaped = `\\u00${name.charCodeAt(0).toString(16)}${name.slice(1)}`;
    test(`${name} repeated as "${escaped}" with an identical value`, () =>
      assert.equal(outcome(A_KEY, join([...fields, [escaped, value]])), "unavailable"));
  }
  test('"value" beside "v\\u0061lue" with a different value first and the correct value last', () => {
    const reply = `{"uri":${U},"cid":${C},"v\\u0061lue":${P_V},"value":${A_V}}`;
    assert.equal(outcome(A_KEY, reply), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":${U},"cid":${C},"value":${P_V},"v\\u0061lue":${A_V}}`), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":${U},"cid":"${P_CID}","cid":${C},"value":${A_V}}`), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":"${uriOf(P_KEY)}","uri":${U},"cid":${C},"value":${A_V}}`), "unavailable");
  });
  test("an extra field, even a known AT field", () => {
    for (const extra of [`"extra":1`, `"cursor":"x"`, `"Uri":${U}`, `"":null`]) {
      assert.equal(outcome(A_KEY, `{"uri":${U},"cid":${C},"value":${A_V},${extra}}`), "unavailable", extra);
    }
  });

  test("a wrong uri under each component", () => {
    for (const uri of [
      `https://${DID}/${COLLECTION}/${A_KEY}`,
      `at:/${DID}/${COLLECTION}/${A_KEY}`,
      `at://did:web:other.example/${COLLECTION}/${A_KEY}`,
      `at://did:web:LAB.example/${COLLECTION}/${A_KEY}`,
      `at://lab.example/${COLLECTION}/${A_KEY}`,
      `at://${DID}/pub.rhizomatic.claim/${A_KEY}`,
      `at://${DID}/${COLLECTION}/${P_KEY}`,
      `at://${DID}/${COLLECTION}/${A_KEY.toUpperCase()}`,
      `at://${DID}/${COLLECTION}/${A_KEY}/`,
      `at://${DID}/${COLLECTION}/${A_KEY}?cid=${A_CID}`,
      `at://${DID}/${COLLECTION}`,
      ` ${uriOf(A_KEY)}`,
      "",
    ]) {
      assert.equal(outcome(A_KEY, `{"uri":"${uri}","cid":${C},"value":${A_V}}`), "unavailable", uri);
    }
    // The location is the caller's: a reply for another DID is unavailable at this one.
    assert.equal(reason(readRecordReply("did:web:other.example", A_KEY, utf8(A_REPLY))), "unavailable");
  });

  test("a non-string or non-scalar cid, uri or wrapper name", () => {
    for (const cid of ["1", "null", "true", `["${A_CID}"]`, `{"$link":"${A_CID}"}`, `"\\ud800"`, `"\\udc00"`, `"b\\ud800\\u0041"`]) {
      assert.equal(outcome(A_KEY, `{"uri":${U},"cid":${cid},"value":${A_V}}`), "unavailable", cid);
    }
    assert.equal(outcome(A_KEY, `{"uri":["${uriOf(A_KEY)}"],"cid":${C},"value":${A_V}}`), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":"${uriOf(A_KEY)}\\ud800","cid":${C},"value":${A_V}}`), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":${U},"cid":${C},"value":${A_V},"\\ud800":1}`), "unavailable");
    assert.equal(outcome(A_KEY, `{"uri":${U},"cid":${C},"value\\ud800":${A_V}}`), "unavailable");
  });

  test("truncated JSON: every proper prefix of A's reply", () => {
    const reply = utf8(A_REPLY);
    for (let n = 0; n < reply.length; n += 1) assert.equal(outcome(A_KEY, reply.subarray(0, n)), "unavailable", `${n}`);
  });

  test("trailing data, a second object, an array, a BOM, an error object", () => {
    for (const reply of [
      `${A_REPLY}x`,
      `${A_REPLY}{}`,
      `${A_REPLY},`,
      `${A_REPLY}\u0000`,
      `${A_REPLY}\u00a0`,
      `\u000b${A_REPLY}`,
      `[${A_REPLY}]`,
      "{}",
      "",
      "null",
      `"${A_REPLY.replaceAll('"', '\\"')}"`,
      '{"error":"RecordNotFound","message":"Could not locate record"}',
      `{"error":"InvalidRequest","message":"x","uri":${U},"cid":${C},"value":${A_V}}`,
    ]) {
      assert.equal(outcome(A_KEY, reply), "unavailable", reply.slice(0, 40));
    }
    assert.equal(outcome(A_KEY, cat("ef bb bf", utf8(A_REPLY))), "unavailable");
  });

  test("invalid UTF-8 anywhere in the reply: in a wrapper string, in the value, between tokens", () => {
    const reply = utf8(A_REPLY);
    const at = (needle: string): number => text(reply).indexOf(needle);
    for (const [where, bytes] of [
      ["in the uri", "c0 af"],
      ["in the value's base64", "c0 af"],
      ["a lone continuation octet", "80"],
      ["a surrogate encoded in UTF-8", "ed a0 80"],
      ["a truncated sequence", "e2 82"],
    ] as const) {
      const offset = where === "in the uri" ? at("did:web") : at("$bytes") + 12;
      const bad = cat(reply.subarray(0, offset), bytes, reply.subarray(offset));
      assert.equal(outcome(A_KEY, bad), "unavailable", where);
    }
    assert.equal(outcome(A_KEY, cat(reply, "ff")), "unavailable");
  });
});

describe("the JSON grammar inside value (2-4-at-reply.md, evidence 3)", () => {
  const first = (source: string, from: string, to: string): string => {
    assert.ok(source.includes(from), from);
    return source.replace(from, to);
  };
  const faults: [string, string, string, string][] = [
    ["B's size as 032769", first(B_V, "32769", "032769"), B_KEY, B_CID],
    ["a trailing comma in A", A_V.replace(/\n}$/, ",\n}"), A_KEY, A_CID],
    ["mismatched brackets [}", first(A_V, `"${COLLECTION}"`, "[}"), A_KEY, A_CID],
    ["nul", first(A_V, `"${COLLECTION}"`, "nul"), A_KEY, A_CID],
    ['a bad escape "\\x"', first(A_V, `"${COLLECTION}"`, '"\\x"'), A_KEY, A_CID],
    ["a raw control character inside a string", first(A_V, `"${COLLECTION}"`, `"pub.rhizomatic\u0001object2p1"`), A_KEY, A_CID],
  ];
  for (const [name, value, k, cid] of faults) {
    test(`${name}: the reply is unavailable; the same value supplied to 2.3 is invalid-record`, () => {
      assert.notEqual(value, A_V);
      assert.equal(outcome(k, wrap(k, cid, value)), "unavailable");
      const direct: Delivery = { did: DID, collection: COLLECTION, key: k, record: utf8(value), cid };
      assert.equal(reason(checkJsonCarrier(direct)), "invalid-record");
    });
  }

  test("further grammar faults inside value are unavailable", () => {
    for (const value of [
      "", "-", "01", "1.", ".5", "1e", "1e+", "+1", "0x10", "NaN", "Infinity", "tru", "nulls", "True",
      "[1,]", "[,1]", "[1 2]", '{"a"}', '{"a":}', '{"a" 1}', "{1:2}", "{'a':1}", '{"a":1,,"b":2}',
      '"\\u12"', '"\\u12G4"', '"\\U0041"', '"\t"', '"abc', "[", "{", "]", "}", "[}", "{]", "[[]", "[]]",
    ]) {
      assert.equal(outcome(A_KEY, wrap(A_KEY, A_CID, value)), "unavailable", JSON.stringify(value));
    }
  });

  test("valid scalars and containers inside value are extracted as written", () => {
    for (const value of [
      "0", "-0", "-0.0e-0", "1E+2", "32769.000000000001", "true", "false", "null", '""', '"\\u0000\\uD800\\/"', "[]", "{}",
      "[ ]", "{ }", '[1,"a",{"b":[null]}]', '{"a":1,"a":2}',
    ]) {
      const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, value));
      assert.equal(text(delivery.record), value);
    }
  });
});

describe("values the record reader rejects (2-4-at-reply.md, evidence 4)", () => {
  test("duplicate data inside A: extracted exactly, then invalid-record", () => {
    const value = A_V.replace(/\n}$/, `,\n  "data": {"$bytes": "${b64(A)}"}\n}`);
    const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, value));
    assert.equal(text(delivery.record), value);
    assert.equal(reason(checkJsonCarrier(delivery)), "invalid-record");
  });

  test("B's size as 32769.0: extracted exactly, then invalid-record even with the blob", () => {
    const value = B_V.replace("32769", "32769.0");
    const delivery = delivered(B_KEY, wrap(B_KEY, B_CID, value));
    assert.equal(text(delivery.record), value);
    assert.equal(reason(checkJsonCarrier({ ...delivery, blob: B })), "invalid-record");
  });

  test("an unpaired surrogate escape inside value is preserved for the record reader", () => {
    const value = A_V.replace('"$bytes"', '"$bytes\\ud800"');
    const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, value));
    assert.equal(text(delivery.record), value);
    assert.equal(reason(checkJsonCarrier(delivery)), "invalid-record");
  });

  test("null as the value is a supplied value: invalid-record", () => {
    const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, "null"));
    assert.deepEqual(delivery.record, utf8("null"));
    assert.deepEqual(inspectJsonDelivery(delivery), { ok: false, stage: "carrier", reason: "invalid-record" });
  });

  test("P and its matching CID under A's URI pass extraction, then fail the member key", () => {
    const delivery = delivered(A_KEY, wrap(A_KEY, P_CID, P_V));
    assert.equal(reason(checkJsonCarrier(delivery)), "member-mismatch");
  });

  test("an empty CID on A and P's CID on A pass through unchanged to record-mismatch", () => {
    for (const cid of ["", P_CID]) {
      const delivery = delivered(A_KEY, wrap(A_KEY, cid, A_V));
      assert.equal(delivery.cid, cid);
      assert.equal(reason(checkJsonCarrier(delivery)), "record-mismatch");
    }
  });
});

describe("ceilings, charges and storage (2-4-at-reply.md, evidence 5)", () => {
  test("the reply ceiling: exactly 1,048,576 octets with whitespace passes; one more throws ExecutionLimit", () => {
    assert.equal(MAX_REPLY, 1_048_576);
    const pad = (n: number): Uint8Array => {
      const bytes = new Uint8Array(n).fill(0x20);
      bytes.set(utf8(A_REPLY), 1000);
      return bytes;
    };
    const delivery = delivered(A_KEY, pad(MAX_REPLY));
    assert.equal(text(delivery.record), A_V);
    assert.ok(checkJsonCarrier(delivery).ok);
    assert.throws(() => read(A_KEY, pad(MAX_REPLY + 1)), ExecutionLimit);
    // Wrapper whitespace between tokens as well.
    const inner = utf8(A_REPLY.replace('"value":', `"value":${" ".repeat(MAX_REPLY - utf8(A_REPLY).length)}`));
    assert.equal(inner.length, MAX_REPLY);
    assert.equal(text(delivered(A_KEY, inner).record), A_V);
  });

  test("the record ceiling: whitespace inside the value's braces up to 524,288 passes 2.3; one more throws there", () => {
    const fill = (n: number): string => `{${" ".repeat(n - A_V.length)}${A_V.slice(1)}`;
    const atLimit = fill(MAX_JSON);
    assert.equal(utf8(atLimit).length, 524_288);
    const delivery = delivered(A_KEY, wrap(A_KEY, A_CID, atLimit));
    assert.equal(delivery.record.length, MAX_JSON);
    const checked = checkJsonCarrier(delivery);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, A);
    const over = delivered(A_KEY, wrap(A_KEY, A_CID, fill(MAX_JSON + 1)));
    assert.equal(over.record.length, MAX_JSON + 1);
    assert.throws(() => checkJsonCarrier(over), ExecutionLimit);
    assert.throws(() => inspectJsonDelivery(over), ExecutionLimit);
  });

  test("an oversized shared reply throws before any snapshot or read of its storage", () => {
    const reply = new Uint8Array(new SharedArrayBuffer(MAX_REPLY + 1));
    Object.defineProperty(reply, "buffer", { get() { assert.fail("accessed the oversized backing store"); } });
    const work = new Work();
    assert.throws(() => read(A_KEY, reply, work), ExecutionLimit);
    assert.deepEqual([work.framed, work.copied], [0, 0]);
  });

  test("an invalid final UTF-8 octet after spaces: both operations charge the octets once, with no hash or candidate", () => {
    const bytes = cat(new Uint8Array(1000).fill(0x20), "ff");
    const wrapper = new Work();
    assert.deepEqual(read(A_KEY, bytes, wrapper), { ok: false, reason: "unavailable" });
    assert.deepEqual(
      [wrapper.framed, wrapper.items, wrapper.hashed, wrapper.copied, wrapper.retained],
      [1001, 0, 0, 0, 0],
    );
    const record = new Work();
    const result = checkJsonCarrier({ did: DID, collection: COLLECTION, key: A_KEY, record: bytes, cid: A_CID }, record);
    assert.deepEqual(result, { ok: false, reason: "invalid-record" });
    assert.deepEqual([record.framed, record.items, record.hashed, record.copied, record.retained], [1001, 0, 0, 0, 0]);
  });

  test("a successful reply charges its octets once; the record operation charges the token once and the layout separately", () => {
    const wrapper = new Work();
    const result = read(A_KEY, A_REPLY, wrapper);
    assert.ok(result.ok);
    assert.equal(wrapper.framed, 380);
    assert.equal(wrapper.hashed, 0);
    assert.equal(wrapper.retained, 179);
    const record = new Work();
    assert.ok(checkJsonCarrier(result.delivery, record).ok);
    // The 179 token octets, then the 40 octets of the rebuilt binary layout around the payload.
    assert.equal(record.framed, 179 + 40);
    assert.equal(record.hashed, 118 + 78);
  });

  test("caller storage changed after success leaves the delivery unchanged", () => {
    const reply = utf8(P_REPLY);
    const delivery = delivered(P_KEY, reply);
    reply.fill(0x20);
    assert.equal(text(delivery.record), P_V);
    const checked = checkJsonCarrier(delivery);
    assert.ok(checked.ok);
    assert.deepEqual(checked.candidate, P);
  });

  test("a shared input gives an owned token that survives later writes", () => {
    const source = utf8(B_REPLY);
    const reply = new Uint8Array(new SharedArrayBuffer(source.length));
    reply.set(source);
    const work = new Work();
    const delivery = delivered(B_KEY, reply);
    readRecordReply(DID, B_KEY, reply, work);
    reply.fill(0);
    assert.ok(!(delivery.record.buffer instanceof SharedArrayBuffer));
    assert.equal(text(delivery.record), B_V);
    assert.equal(work.copied >= source.length, true, "the snapshot is a counted copy");
    assert.ok(checkJsonCarrier({ ...delivery, blob: B }).ok);
  });

  test("shadowed view properties cannot hide excess bytes or substitute a different reply", () => {
    const oversized = new Uint8Array(MAX_REPLY + 1).fill(0x20);
    oversized.set(utf8(A_REPLY));
    Object.defineProperty(oversized, "length", { value: undefined });
    const work = new Work();
    assert.throws(() => read(A_KEY, oversized, work), ExecutionLimit);
    assert.equal(work.framed, 0);

    const original = utf8("!" + A_REPLY).subarray(1);
    Object.defineProperties(original, {
      buffer: { value: new ArrayBuffer(original.length) },
      byteOffset: { value: 0 },
    });
    assert.equal(text(delivered(A_KEY, original).record), A_V);
  });

  test("growth after the size check cannot change the reply extent", () => {
    const buffer = new SharedArrayBuffer(MAX_REPLY, { maxByteLength: MAX_REPLY + 1 });
    const reply = new Uint8Array(buffer).fill(0x20);
    reply.set(utf8(A_REPLY));
    // Grow the original length-tracking view after the adapter fixes its extent.
    const view = boundedView(reply, 0, MAX_REPLY);
    assert.ok(view);
    buffer.grow(MAX_REPLY + 1);
    assert.equal(view.length, MAX_REPLY);
    assert.equal(boundedView(reply, 0, MAX_REPLY), null);
    assert.equal(text(delivered(A_KEY, view).record), A_V);
    assert.equal(buffer.byteLength, MAX_REPLY + 1);
  });

  test("a simulated host error propagates without a result", (t) => {
    const limit = new RangeError("simulated host limit");
    t.mock.method(TextDecoder.prototype, "decode", () => { throw limit; });
    assert.throws(() => read(A_KEY, A_REPLY), (error) => error === limit);
  });

  test("wrong argument kinds, an empty DID or a key outside 17 §1 are TypeError", () => {
    const reply = utf8(A_REPLY);
    const call = readRecordReply as unknown as (...args: unknown[]) => unknown;
    for (const args of [
      [1, A_KEY, reply],
      ["", A_KEY, reply],
      [DID, A_KEY.toUpperCase(), reply],
      [DID, A_KEY.slice(1), reply],
      [DID, `${A_KEY}0`, reply],
      [DID, null, reply],
      [DID, A_KEY, A_REPLY],
      [DID, A_KEY, [...reply]],
      [DID, A_KEY, reply.buffer],
    ]) {
      assert.throws(() => call(...args), TypeError);
    }
    // A kind error wins even over an oversized reply.
    assert.throws(() => call("", A_KEY, new Uint8Array(MAX_REPLY + 1)), TypeError);
  });
});

describe("the per-body pointer ceiling (2-4-at-reply.md, evidence 6)", () => {
  // A's final eight octets are its one-pointer list: 81 83 6178 82 00 f5 f6.
  const PREFIX = h(HEAD("02"));
  const POINTER = h("83 6178 82 00 f5 f6");
  const body = (head: string, count: number, prefix = PREFIX): Uint8Array => {
    const out = new Uint8Array(prefix.length + h(head).length + count * POINTER.length);
    out.set(prefix);
    out.set(h(head), prefix.length);
    for (let i = 0, at = prefix.length + h(head).length; i < count; i += 1, at += POINTER.length) out.set(POINTER, at);
    return out;
  };
  const LIMIT = body("9a 00010000", 65_536);
  const OVER = body("9a 00010001", 65_537);
  const OVER_REF = "bbc0e7922d5c75504908d0f5dcf7d94e976e40b8e683d0ac5019368a1da6b256";

  test("the constructions: A's prefix, 458,827 and 458,834 octets with the stated digests", () => {
    assert.deepEqual(cat(PREFIX, "81", POINTER), A);
    assert.equal(MAX_POINTERS, 65_536);
    assert.equal(LIMIT.length, 458_827);
    assert.equal(key(LIMIT), "307495435233f23012b7f8056dbd1019559e4a9ba3a42ef7edefae4f9a7c03fb");
    assert.equal(OVER.length, 458_834);
    assert.equal(key(OVER), OVER_REF);
  });

  test("at the limit both codec directions pass and round-trip", () => {
    const decoded = decodeAssertion(LIMIT);
    assert.ok(decoded.ok);
    assert.equal(decoded.body.pointers.length, 65_536);
    assert.equal(hx(decoded.ref), key(LIMIT));
    const encoded = encodeAssertion(decoded.body);
    assert.ok(encoded.ok);
    assert.deepEqual(encoded.bytes, LIMIT);
  });

  test("one above the limit: decoding throws ExecutionLimit with no result", () => {
    const work = new Work();
    assert.throws(() => decodeAssertion(OVER, undefined, work), ExecutionLimit);
    assert.throws(() => decodeAssertion(OVER, h(OVER_REF)), ExecutionLimit);
    assert.equal(work.hashed, 0, "no Ref is computed");
  });

  test("one above the limit: encoding throws ExecutionLimit before visiting any pointer", () => {
    const decoded = decodeAssertion(LIMIT);
    assert.ok(decoded.ok);
    const pointers = [...decoded.body.pointers, decoded.body.pointers[0]!];
    assert.throws(() => encodeAssertion({ ...decoded.body, pointers }), ExecutionLimit);
    const trapped: unknown[] = new Array(65_537).fill(decoded.body.pointers[0]);
    Object.defineProperty(trapped, 0, { get() { throw new Error("visited the first pointer"); } });
    assert.throws(
      () => encodeAssertion({ ...decoded.body, pointers: trapped } as unknown as AssertionBody),
      ExecutionLimit,
    );
    // At the limit the same getter is reached: the count alone decides.
    const atLimit: unknown[] = new Array(65_536).fill(decoded.body.pointers[0]);
    Object.defineProperty(atLimit, 0, { get() { throw new Error("visited the first pointer"); } });
    assert.throws(
      () => encodeAssertion({ ...decoded.body, pointers: atLimit } as unknown as AssertionBody),
      /visited the first pointer/,
    );
  });

  test("a proxy cannot supply a negative or coercible pointer count to the writer", () => {
    const decoded = decodeAssertion(A);
    assert.ok(decoded.ok);
    for (const length of [-1, 0.5, "0", { valueOf: () => 0 }]) {
      const pointers: AssertionBody["pointers"] = new Proxy(decoded.body.pointers, {
        get(target, name) {
          if (name === "length") return length;
          return Reflect.get(target, name);
        },
      });
      assert.deepEqual(encodeAssertion({ ...decoded.body, pointers }), { ok: false, reason: "invalid-body" });
    }
  });

  test("earlier checks still decide: truncation is invalid-encoding, a foreign generation unsupported", () => {
    assert.deepEqual(decodeAssertion(OVER.subarray(0, OVER.length - 1)), { ok: false, reason: "invalid-encoding" });
    const foreign = body("9a 00010001", 65_537, h(HEAD("03")));
    assert.deepEqual(decodeAssertion(foreign), { ok: false, reason: "unsupported" });
    const decoded = decodeAssertion(LIMIT);
    assert.ok(decoded.ok);
    const pointers = [...decoded.body.pointers, decoded.body.pointers[0]!];
    assert.deepEqual(
      encodeAssertion({ ...decoded.body, generation: 3, pointers } as unknown as AssertionBody),
      { ok: false, reason: "unsupported" },
    );
    // A body violation before the list still decides first.
    assert.deepEqual(
      encodeAssertion({ ...decoded.body, author: new Uint8Array(31), pointers }),
      { ok: false, reason: "invalid-body" },
    );
  });

  test("through a reply: the over body passes the carrier with correct identifiers but stops inspection", () => {
    const record = blobRecord(OVER_REF, "1a 00070052");
    const cid = recordCid(record);
    const raw = rawCid(OVER);
    const delivery = delivered(OVER_REF, wrap(OVER_REF, cid, blobValue(raw, 458_834)));
    assert.equal(reason(checkJsonCarrier(delivery)), "blob-unavailable");
    const carried = checkJsonCarrier({ ...delivery, blob: OVER });
    assert.ok(carried.ok);
    assert.deepEqual(carried.candidate, OVER);
    assert.equal(carried.carrier.blobCid, raw);
    // The binary representation agrees, and neither carrier check decodes the body.
    const binaryWork = new Work();
    assert.ok(checkCarrier({ ...delivery, record, blob: OVER }, binaryWork).ok);
    assert.equal(binaryWork.bodies, 0);
    assert.throws(() => inspectJsonDelivery({ ...delivery, blob: OVER }), ExecutionLimit);
    // The body at the limit passes the same route.
    const limitKey = key(LIMIT);
    const limitRecord = blobRecord(limitKey, "1a 0007004b");
    const limited = inspectJsonDelivery({
      ...delivered(limitKey, wrap(limitKey, recordCid(limitRecord), blobValue(rawCid(LIMIT), 458_827))),
      blob: LIMIT,
    });
    assert.ok(limited.ok && limited.outcome.kind === "body");
  });
});
