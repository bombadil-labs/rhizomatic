// Slice 3.16 (docs/alg2/3-16-requests.md): exact standalone requests and their result types
// (spec/alg2/06-receipts.md §§1 and 4, 04 §2, 05 §§1–4).
//
// Expected octets come from vectors/alg2/receipts.md, typed-bytes.md and coverage.md §3, or are
// assembled here by a small hand encoder written from 02 §1 and 06 §1. That encoder shares no
// code with the witness. Every published length and transcription digest is checked against the
// hand bytes first; only then is the witness compared with them. Keys are built from their
// abstract description with makeValue. Counts are derived by hand from the brief.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { ExecutionLimit, type Target } from "../src/assertion.ts";
import { FRACTION_BUDGET, Work } from "../src/restricted.ts";
import {
  decodeRequest,
  encodeRequest,
  inspectRequest,
  makeRequest,
  MAX_CUTOFFS,
  MAX_REQUEST_OCTETS,
  Request,
  RequestWork,
  responseType,
  sameRequest,
  type Cutoff,
  type RequestInput,
} from "../src/request.ts";
import { decodeValue, encodeValue, hasType, isValue, makeValue, Value, ValueWork, type ValueType } from "../src/value.ts";

// ---------------------------------------------------------------------------------------------
// A hand encoder for test inputs (02 §1). Hex strings in, hex strings out.

const unhex = (s: string): Uint8Array => {
  const clean = s.replace(/\s+/g, "");
  assert.ok(/^([0-9a-f]{2})*$/.test(clean), `bad hex: ${s.slice(0, 40)}`);
  return Uint8Array.from(Buffer.from(clean, "hex"));
};
const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const clean = (s: string) => s.replace(/\s+/g, "");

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
const ar = (...items: string[]) => hd(4, items.length) + items.join("");
function int(z: bigint): string {
  const a = z < 0n ? -1n - z : z;
  if (a < 1n << 64n) return hd(z < 0n ? 1 : 0, a);
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  return (z < 0n ? "c3" : "c2") + bs(m);
}
const NULL = "f6";
const bool = (b: boolean) => (b ? "f5" : "f4");

// Types (05 §2), with record fields written in unsigned UTF-8 order by hand.
const tREF = "06";
const tKEY = "07";
const tTEXT = "02";
const tTARGET = "0a";
const tOPT = (t: string) => ar("0b", t);
const tREC = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
const pair = (type: string, payload: string) => ar(type, payload);

interface HandQ {
  source: string;
  revision: string;
  boundary: string;
  cutoffs?: [number, bigint, boolean][];
  at?: bigint | null;
  index: string;
  key: string;
  generation?: string;
  profile?: string;
}
function handQ(q: HandQ): string {
  return ar(
    tx("rhizomatic.request"),
    q.generation ?? "02",
    q.profile ?? tx("preview.1"),
    bs(q.source),
    bs(q.revision),
    bs(q.boundary),
    ar(...(q.cutoffs ?? []).map(([op, t, u]) => ar(hd(0, op), int(t), bool(u)))),
    q.at === undefined || q.at === null ? NULL : int(q.at),
    tx(q.index),
    q.key,
  );
}
const refPair = (r: string) => pair(tREC(["ref", tREF]), ar(bs(r)));
const tgtRef = (r: string) => ar("06", bs(r));

// ---------------------------------------------------------------------------------------------
// Fixtures

const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const K_HEX = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const L = "at://did:web:lab.example.com/org.example.run/Run-1";

const vectors = new URL("../../vectors/alg2/", import.meta.url);
const fileRef = (name: string) => sha(readFileSync(new URL(`handoff/${name}.cbor`, vectors)));
const O1_BODY = `88 74 7268697a6f6d617469632e617373657274696f6e 02 69 707265766965772e31
  5820 d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a
  f6 f6 f6 82
  83 68 6f62736572766564 84 08 62 6174
  7832 61743a2f2f6469643a7765623a6c61622e6578616d706c652e636f6d2f6f72672e6578616d706c652e72756e2f52756e2d31
  783b 62616679726569627272696e6f75353633776d63777933727272636f756d767a34376475687a6a6f3268726c64766c6e6b32756d69706336653234
  f6
  83 69 656c61707365644d73 83 01 19 03e8 01 f6`;
const REFS: Record<string, string> = {
  O1: sha(unhex(O1_BODY)),
  E: fileRef("budget"),
  a: fileRef("a"),
  b: fileRef("b"),
  n: fileRef("n"),
};
// The published Refs (at-references.md §1, handoff.md §1) agree with the hashed bodies.
assert.equal(REFS.O1, "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827");
assert.equal(REFS.E, "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49");
assert.equal(REFS.a, "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86");
assert.equal(REFS.b, "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576");
assert.equal(REFS.n, "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a");

// Value types and keys built with the 3.1 constructor.
type Ty = ValueType;
const ref: Ty = { kind: "ref" };
const key: Ty = { kind: "key" };
const text: Ty = { kind: "text" };
const target: Ty = { kind: "target" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const set = (of: Ty): Ty => ({ kind: "set", of });
const record = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const none = { kind: "none" } as const;
const some = (value: unknown) => ({ kind: "some", value });
const T = (value: string): Target => ({ kind: "text", value });
const R = (h: string): Target => ({ kind: "ref", address: unhex(h) });

function value(type: Ty, input: unknown, meter?: ValueWork): Value {
  const r = makeValue(type, input, meter);
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const refKey = (h: string) => value(record(["ref", ref]), [["ref", R(h)]]);
function incomingKey(t: Target, role?: string, context?: string | null): Value {
  const fields: [string, Ty][] = [["target", target]];
  const input: [string, unknown][] = [["target", t]];
  if (role !== undefined) {
    fields.push(["role", text]);
    input.push(["role", T(role)]);
  }
  if (context !== undefined) {
    fields.push(["context", option(text)]);
    input.push(["context", context === null ? none : some(T(context))]);
  }
  return value(record(...fields), input);
}

function base(over: Partial<Record<keyof RequestInput, unknown>> = {}): RequestInput {
  return {
    generation: 2,
    profile: "preview.1",
    source: unhex("53"),
    revision: unhex("01"),
    boundary: unhex("50"),
    cutoffs: [],
    at: null,
    index: "body",
    key: refKey(A_REF),
    ...over,
  } as RequestInput;
}
function make(input: RequestInput, meter?: RequestWork): Request {
  const r = makeRequest(input, meter);
  assert.ok(r.ok, `makeRequest refused: ${r.ok ? "" : r.reason}`);
  return r.request;
}
function decode(bytes: Uint8Array, meter?: RequestWork): Request {
  const r = decodeRequest(bytes, meter);
  assert.ok(r.ok, `decodeRequest refused: ${r.ok ? "" : r.reason}`);
  return r.request;
}
const refuseMake = (input: RequestInput, reason: string, meter?: RequestWork) =>
  assert.deepEqual(makeRequest(input, meter), { ok: false, reason });
const refuseDecode = (h: string | Uint8Array, reason: string, meter?: RequestWork) =>
  assert.deepEqual(decodeRequest(typeof h === "string" ? unhex(h) : h, meter), { ok: false, reason });

/** The empty response at a request's result type: its length and digest (05 §3). */
function empty(q: Request): { length: number; digest: string } {
  const encoded = encodeValue(value(responseType(q), []));
  return { length: encoded.bytes.length, digest: hex(encoded.digest) };
}

/**
 * The hand bytes have the published length and digest. The witness builds exactly those bytes
 * from the abstract fields, decodes them to the same request, and both re-encode identically.
 */
function agree(input: RequestInput, handHex: string, length: number, digest: string): Request {
  const expected = unhex(handHex);
  assert.equal(expected.length, length, "hand length");
  assert.equal(sha(expected), digest, "hand digest");
  const built = make(input);
  assert.equal(hex(encodeRequest(built)), hex(expected));
  const decoded = decode(expected);
  assert.ok(sameRequest(built, decoded));
  assert.equal(hex(encodeRequest(decoded)), hex(expected));
  const a = inspectRequest(built);
  const b = inspectRequest(decoded);
  assert.deepEqual({ ...a, key: undefined }, { ...b, key: undefined });
  assert.equal(hex(encodeValue(a.key).bytes), hex(encodeValue(b.key).bytes));
  assert.deepEqual(responseType(built), responseType(decoded));
  // Construction from the decoded fields gives the same bytes again.
  assert.equal(hex(encodeRequest(make(b))), hex(expected));
  return decoded;
}

// ---------------------------------------------------------------------------------------------
// receipts §1

const Q1 = `8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
  4153 4101 4150 80 f6 64 626f6479
  82 82 0e 81 82 63 726566 06 81 5820 ${A_REF}`;
const Q1_SHA = "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b";

// typed-bytes §3: H and E share the body result type.
const BODY_TYPE = `82 0d 82 0e 82
  82 63 6b6579 82 0e 81 82 63 726566 06
  82 65 76616c7565 82 0e 87
  82 66 617574686f72 07
  82 68 617574686f726564 82 0b 04
  82 6a 67656e65726174696f6e 01
  82 65 6c6f776572 82 0b 04
  82 67 70726f66696c65 02
  82 63 726566 06
  82 65 7570706572 82 0b 04`;
const VALUE_PREFIX = "85 70 7268697a6f6d617469632e76616c7565 02 69 707265766965772e31";
const H = `${VALUE_PREFIX} ${BODY_TYPE}
  81 82 81 5820 ${A_REF}
  87 5820 ${K_HEX}
  80 82 02 01 80 69 707265766965772e31
  5820 ${A_REF} 80`;

describe("receipts §1 question", () => {
  test("89 octets: hand bytes, exact construction, decoded fields and re-encoding", () => {
    assert.equal(clean(handQ({ source: "53", revision: "01", boundary: "50", index: "body", key: refPair(A_REF) })), clean(Q1));
    const q = agree(base(), Q1, 89, Q1_SHA);
    const f = inspectRequest(q);
    assert.equal(f.generation, 2);
    assert.equal(f.profile, "preview.1");
    assert.equal(hex(f.source), "53");
    assert.equal(hex(f.revision), "01");
    assert.equal(hex(f.boundary), "50");
    assert.deepEqual(f.cutoffs, []);
    assert.equal(f.at, null);
    assert.equal(f.index, "body");
    assert.deepEqual(responseType(q), set(record(
      ["key", record(["ref", ref])],
      ["value", record(
        ["author", key],
        ["authored", option({ kind: "time" })],
        ["generation", { kind: "number" }],
        ["lower", option({ kind: "time" })],
        ["profile", text],
        ["ref", ref],
        ["upper", option({ kind: "time" })],
      )],
    )));
  });

  test("H decodes at the result type of q and E is its empty response; the proof type refuses H", () => {
    const q = make(base());
    const h = decodeValue(unhex(H), responseType(q));
    assert.ok(h.ok);
    assert.equal(hex(h.digest), "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d");
    assert.deepEqual(empty(q), { length: 130, digest: "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948" });
    const proofQ = make(base({ index: "proof" }));
    assert.deepEqual(decodeValue(unhex(H), responseType(proofQ)), { ok: false, reason: "type-mismatch" });
  });

  test("renaming the component or dropping an issuer leaves q unchanged: neither is an input", () => {
    const q = make(base());
    const extra = { ...base(), component: "maps", issuers: [unhex(K_HEX)], threshold: 2 } as RequestInput;
    assert.ok(sameRequest(q, make(extra)));
  });

  test("history and Time(0) are distinct valid requests", () => {
    const hand = handQ({ source: "53", revision: "01", boundary: "50", at: 0n, index: "body", key: refPair(A_REF) });
    const zero = agree(base({ at: 0n }), hand, 89, "5a2e2728deea91341befc26cc94f94121695c221e4548c0f5447c73fd6077e87");
    assert.equal(inspectRequest(zero).at, 0n);
    assert.ok(!sameRequest(zero, make(base())));
  });

  test("cutoffs [[1,0,false],[3,−1,true]] are valid; reversed, repeated or with 0 for false they refuse", () => {
    const cutoffs: [number, bigint, boolean][] = [[1, 0n, false], [3, -1n, true]];
    const hand = handQ({ source: "53", revision: "01", boundary: "50", cutoffs, index: "body", key: refPair(A_REF) });
    agree(base({ cutoffs }), hand, 97, "b36f890d225d906e9126b8b4d3acea9bd2499bf24e97a9e1b8810881840c03c3");
    const orders: [number, bigint, boolean][][] = [
      [[3, -1n, true], [1, 0n, false]],
      [[1, 0n, false], [1, 0n, false]],
      [[1, 0n, false], [3, -1n, true], [3, -1n, true]],
    ];
    for (const c of orders) {
      refuseMake(base({ cutoffs: c }), "invalid-request");
      refuseDecode(handQ({ source: "53", revision: "01", boundary: "50", cutoffs: c, index: "body", key: refPair(A_REF) }), "invalid-request");
    }
    refuseMake(base({ cutoffs: [[1, 0n, 0], [3, -1n, true]] }), "invalid-request");
    const zeroForFalse = hand.replace(clean("83 01 00 f4"), clean("83 01 00 00"));
    assert.notEqual(zeroForFalse, hand);
    refuseDecode(zeroForFalse, "invalid-request");
  });

  test("empty boundary or index Body, bare Ref key, or context on the body key: invalid-request", () => {
    const hand = (o: Partial<HandQ>) =>
      handQ({ source: "53", revision: "01", boundary: "50", index: "body", key: refPair(A_REF), ...o });
    refuseDecode(hand({ boundary: "" }), "invalid-request");
    refuseMake(base({ boundary: new Uint8Array(0) }), "invalid-request");
    refuseDecode(hand({ index: "Body" }), "invalid-request");
    refuseMake(base({ index: "Body" }), "invalid-request");
    refuseDecode(hand({ key: pair(tREF, bs(A_REF)) }), "invalid-request");
    refuseMake(base({ key: value(ref, R(A_REF)) }), "invalid-request");
    const withContext = pair(tREC(["context", tOPT(tTEXT)], ["ref", tREF]), ar(ar(), bs(A_REF)));
    refuseDecode(hand({ key: withContext }), "invalid-request");
    refuseMake(base({ key: value(record(["ref", ref], ["context", option(text)]), [["ref", R(A_REF)], ["context", none]]) }), "invalid-request");
  });

  test("generation 3 without the key is unsupported; truncated it is invalid-encoding; a trailing null too", () => {
    const g3 = clean(Q1).replace(/^8a(72[0-9a-f]{36})02/, "89$103");
    const noKey = g3.slice(0, g3.length - clean(`82 82 0e 81 82 63 726566 06 81 5820 ${A_REF}`).length);
    refuseDecode(noKey, "unsupported");
    const truncated = clean(Q1).replace(/^8a(72[0-9a-f]{36})02/, "8a$103").slice(0, -2);
    refuseDecode(truncated, "invalid-encoding");
    refuseDecode(`${Q1} f6`, "invalid-encoding");
    refuseMake(base({ generation: 3 }), "unsupported");
  });
});

// ---------------------------------------------------------------------------------------------
// receipts §4

const SRC: Record<string, string> = { R: "52", E: "45", M: "4d", A: "41" };
const REV: Record<string, string> = { R: "01", E: "01", M: "02", A: "01" };

interface Row { src: string; index: "body" | "proof" | "pointers" | "incoming"; role?: string; body: string; length: number; digest: string }
const ROWS: Row[] = [
  { src: "R", index: "body", body: "O1", length: 89, digest: "eda0adf7b8bf5b7e7e425cc8dac18a7f6c7b2328fafe9345650f6b3b13d570c6" },
  { src: "R", index: "proof", body: "O1", length: 90, digest: "08c373d1b767878fda3c944b2f4fe57d338d17f55ec683ba9a6ecc91a00dea21" },
  { src: "R", index: "pointers", body: "O1", length: 93, digest: "b2e03e122a59c15ffdae6a6a83ebd3af0749e9148dd5adeae1050344619da17d" },
  { src: "E", index: "pointers", body: "E", length: 93, digest: "66b84b048f886cea7aaddfc318c90ddf9d0d0fdc58aadc54ff72a5297b789679" },
  { src: "M", index: "incoming", role: "measurement", body: "O1", length: 130, digest: "5bd8351c7e47bdfcc303f74b70ceab39d53e3ede4f58322316a1f9f0bbe70ff8" },
  { src: "M", index: "incoming", role: "budget", body: "E", length: 125, digest: "b5f7656590094f85aa49df2995769d627fcf046720fe687ca6ca359c4b076c39" },
  { src: "M", index: "body", body: "a", length: 89, digest: "e6fddfae351146bab3be378fb3c1cd63801ba821aa09db0b885e0e12640cc55b" },
  { src: "M", index: "proof", body: "a", length: 90, digest: "e5cff2b8d0f7b15db035ff4cddb18625da7658aec2746dd4722e0c21887fd6f0" },
  { src: "M", index: "body", body: "b", length: 89, digest: "5b978ccfd84f051d187f7cdb57509ada8f1a37152d8c4bedb8e33ba15684fcbf" },
  { src: "M", index: "proof", body: "b", length: 90, digest: "5a338cf72faf9a4c615ab66554fef437bb78362c998bd2efeaa3a93b0dfb1a78" },
  { src: "M", index: "body", body: "n", length: 89, digest: "2ec909e5389645f7730708b287a6aa2f562eb45edf9cf891a9cb79c87772f4a0" },
  { src: "M", index: "proof", body: "n", length: 90, digest: "c0fc5b2243d318124f16379cc14e53184a0097609775238b96ba7d6a82f195f6" },
  { src: "M", index: "incoming", role: "negates", body: "a", length: 113, digest: "4d343e34df76144764a50378c006e486d3dbc2a0b96d037d80294fa8526caeaa" },
  { src: "M", index: "incoming", role: "negates", body: "b", length: 113, digest: "05224f762ed32b64fa52d89a76b261f35ae3fbebcf5cd99a65a77143a8bf9658" },
  { src: "M", index: "incoming", role: "negates", body: "n", length: 113, digest: "ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023" },
  { src: "A", index: "incoming", role: "negates", body: "a", length: 113, digest: "73254cbd30da58078be6569c1ee561a1435f8ca796df917d023dbe83341e63f1" },
  { src: "A", index: "incoming", role: "negates", body: "b", length: 113, digest: "c9527e62ade66d969aa50faedcd6858ad20d4e50988e174aea67d52de3ad1607" },
  { src: "A", index: "incoming", role: "negates", body: "n", length: 113, digest: "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052" },
  { src: "A", index: "body", body: "b", length: 89, digest: "37729d2f277622810623e422c0c5a2f2dc134f05336c87f9ed81fc9f417fe3f0" },
  { src: "A", index: "body", body: "n", length: 89, digest: "75bedcb0d33b869ea11169448ca93ddb81ac9c793ee532e3a2f34c7b52204706" },
  { src: "A", index: "proof", body: "n", length: 90, digest: "0501deb296865adc6985d6e0a4e7badb2f755f17676a0cd08fb8d46636e0d8e3" },
];

/** Context None for measurement and budget; omitted for negates. */
const contextOf = (role?: string) => (role === "measurement" || role === "budget" ? null : undefined);

function rowHand(row: Row, revision = REV[row.src]!): string {
  const r = REFS[row.body]!;
  let k: string;
  if (row.index !== "incoming") k = refPair(r);
  else if (contextOf(row.role) === null) {
    k = pair(tREC(["context", tOPT(tTEXT)], ["role", tTEXT], ["target", tTARGET]), ar(ar(), tx(row.role!), tgtRef(r)));
  } else k = pair(tREC(["role", tTEXT], ["target", tTARGET]), ar(tx(row.role!), tgtRef(r)));
  return handQ({ source: SRC[row.src]!, revision, boundary: "01", index: row.index, key: k });
}
function rowInput(row: Row, revision = REV[row.src]!): RequestInput {
  const r = REFS[row.body]!;
  const k = row.index === "incoming" ? incomingKey(R(r), row.role, contextOf(row.role)) : refKey(r);
  return base({ source: unhex(SRC[row.src]!), revision: unhex(revision), boundary: unhex("01"), index: row.index, key: k });
}

const A_NEGATES_N = `8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31
  4141 4101 4101 80 f6 68 696e636f6d696e67
  82 82 0e 82 82 64 726f6c65 02 82 66 746172676574 0a
  82 67 6e656761746573 82 06 5820
  edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a`;

const EMPTY_NEGATES = { length: 114, digest: "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768" };
const EMPTY_BODY = { length: 130, digest: "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948" };
const EMPTY_PROOF = { length: 82, digest: "76e5969c58effe6ab6a323d5c8e138e04d7fe508bcc111eb8e7575ff0eada416" };

describe("receipts §4 which question did the archive answer", () => {
  test("the 21 distinct requests: lengths, digests, hand bytes, construction and decoding", () => {
    const qs = ROWS.map((row) => agree(rowInput(row), rowHand(row), row.length, row.digest));
    assert.equal(ROWS.reduce((n, row) => n + row.length, 0), 2103);
    for (let i = 0; i < qs.length; i += 1) {
      for (let j = i + 1; j < qs.length; j += 1) assert.ok(!sameRequest(qs[i]!, qs[j]!), `rows ${i} and ${j}`);
    }
    // Asking again for b's header in M repeats a request.
    const again = make(rowInput(ROWS[8]!));
    assert.ok(sameRequest(again, qs[8]!));
  });

  test("A's question about incoming negates at n is the published block", () => {
    assert.equal(clean(rowHand(ROWS[17]!)), clean(A_NEGATES_N));
    assert.equal(hex(encodeRequest(make(rowInput(ROWS[17]!)))), clean(A_NEGATES_N));
  });

  test("eight empty responses at Withdraw: three digests, five shared by distinct questions", () => {
    const at = (src: string, index: string, body: string) =>
      make(rowInput(ROWS.find((r) => r.src === src && r.index === index && r.body === body)!));
    const negates = [at("M", "incoming", "a"), at("M", "incoming", "n"), at("A", "incoming", "a"), at("A", "incoming", "b"), at("A", "incoming", "n")];
    for (const q of negates) assert.deepEqual(empty(q), EMPTY_NEGATES);
    assert.ok(!sameRequest(negates[1]!, negates[4]!)); // M and A at n: one answer, two questions
    for (const q of [at("A", "body", "b"), at("A", "body", "n")]) assert.deepEqual(empty(q), EMPTY_BODY);
    assert.deepEqual(empty(at("A", "proof", "n")), EMPTY_PROOF);
  });

  test("changing only A's revision changes q at b and keeps its result type and empty digest", () => {
    const row = ROWS[16]!;
    const before = make(rowInput(row));
    const after = agree(rowInput(row, "02"), rowHand(row, "02"), 113, "391c91b3969b75cfb260e902c9a01e7aae9d8f4f1639a00ce083d1ef7afa5f63");
    assert.ok(!sameRequest(before, after));
    assert.deepEqual(responseType(before), responseType(after));
    assert.deepEqual(empty(after), EMPTY_NEGATES);
  });

  describe("changing the key at A's coordinates and clock", () => {
    const n = REFS.n!;
    const hand = (index: string, k: string) => handQ({ source: "41", revision: "01", boundary: "01", index, key: k });
    const at = (index: string, k: Value) => base({ source: unhex("41"), revision: unhex("01"), boundary: unhex("01"), index, key: k });
    const roleContext = tREC(["context", tOPT(tTEXT)], ["role", tTEXT], ["target", tTARGET]);
    const ROLE_CONTEXT_EMPTY = { length: 126, digest: "d70fd52f899a680e857f219188af5c51cb77a5f82c12ec0152db99b596bb0bf4" };

    test("incoming with role negates and context None or Some(\"\"): one schema, two questions", () => {
      const a = agree(at("incoming", incomingKey(R(n), "negates", null)), hand("incoming", pair(roleContext, ar(ar(), tx("negates"), tgtRef(n)))), 126, "a6226cdf2aa8d9534cb35afbf95df2a683c6343b4f694ad7cceef262d727752a");
      const b = agree(at("incoming", incomingKey(R(n), "negates", "")), hand("incoming", pair(roleContext, ar(ar(tx("")), tx("negates"), tgtRef(n)))), 127, "21b8c566901971c93897d3e17f18922728fb38c88ade5da0da1f266505092a78");
      assert.ok(!sameRequest(a, b));
      assert.deepEqual(empty(a), ROLE_CONTEXT_EMPTY);
      assert.deepEqual(empty(b), ROLE_CONTEXT_EMPTY);
      // Adding the context field changes the schema.
      assert.notDeepEqual(responseType(a), responseType(make(rowInput(ROWS[17]!))));
    });

    test("incoming with target alone, and with context None and no role", () => {
      const alone = agree(at("incoming", incomingKey(R(n))), hand("incoming", pair(tREC(["target", tTARGET]), ar(tgtRef(n)))), 98, "9729fef195d038717559bda56d77c978afd3765de57bc6ad5a659936535bbacc");
      const ctx = agree(at("incoming", incomingKey(R(n), undefined, null)), hand("incoming", pair(tREC(["context", tOPT(tTEXT)], ["target", tTARGET]), ar(ar(), tgtRef(n)))), 111, "3aed78851d4fee052da0180ce2d6fab83efb5f53551123f33476732c182e1455");
      assert.deepEqual(empty(alone), { length: 107, digest: "7e5349b80f754488ebb19392de999191b6b47de06bf561f6667465688e69aeff" });
      assert.deepEqual(empty(ctx), { length: 119, digest: "50af56825936c0ad27f8a7b67afb18752dd83c203771f2ba1929a6711367073a" });
    });

    test("author, location and all, with their hypothetical empty responses", () => {
      const author = agree(at("author", value(record(["author", key]), [["author", { kind: "key", key: unhex(K_HEX) }]])), hand("author", pair(tREC(["author", tKEY]), ar(bs(K_HEX)))), 94, "2cab6e09c377b1f47e96ac1844d266fe9030fde4210592616be32b89c4cbcd38");
      const location = agree(at("location", value(record(["scheme", text], ["locator", text]), [["scheme", T("at")], ["locator", T(L)]])), hand("location", pair(tREC(["locator", tTEXT], ["scheme", tTEXT]), ar(tx(L), tx("at")))), 127, "39c948206a63f0c6c3d74dcb0d56c247ed74f9aea1069c00127c2f19d4d63e21");
      const all = agree(at("all", value(record(), [])), hand("all", pair(tREC(), ar())), 48, "5576d4cf2fe5320179f5137ed65a07bce62953ff0369f46a79ec9fb555efd9cc");
      const pointers = make(at("pointers", refKey(n)));
      assert.deepEqual(empty(pointers), { length: 104, digest: "5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616" });
      assert.deepEqual(empty(author), { length: 133, digest: "a608425052dbb92daa2ec47895bf6ce84fa4e5cffa25b7c9dce071a46631fb88" });
      assert.deepEqual(empty(location), { length: 117, digest: "969feef24da244a9b137072262329beec6a81d1794d754621b104f83f01e695d" });
      assert.deepEqual(empty(all), { length: 124, digest: "14573c207472f9e34d66782b399eb503cf6393babdbecefbba185f8cc3033407" });
    });

    test("a reordered declaration of the location key gives the same q", () => {
      const declared = (fields: [string, Ty][], input: [string, Target][]) => make(at("location", value(record(...fields), input)));
      const one = declared([["scheme", text], ["locator", text]], [["scheme", T("at")], ["locator", T(L)]]);
      const two = declared([["locator", text], ["scheme", text]], [["locator", T(L)], ["scheme", T("at")]]);
      assert.ok(sameRequest(one, two));
    });
  });

  describe("changing the clock", () => {
    const D = 1n << 64n;
    const EIGHT: [number, bigint, boolean][] = [
      [0, 1n, false], [1, -D - 1n, false], [1, -1n, false], [1, -1n, true], [1, 0n, false], [2, 0n, true], [3, 0n, true], [4, 0n, false],
    ];
    const hand = (cutoffs: [number, bigint, boolean][], at: bigint | null) =>
      handQ({ source: "53", revision: "01", boundary: "50", cutoffs, at, index: "body", key: refPair(A_REF) });

    test("at = D with all eight cutoffs, kept although they admit no body", () => {
      const q = agree(base({ at: D, cutoffs: EIGHT }), hand(EIGHT, D), 141, "0281f5f96d23f19d650862fdc31dc70bf400773fd3d098ef214aa7a9a2229ec6");
      assert.deepEqual(inspectRequest(q).cutoffs, EIGHT);
      assert.equal(inspectRequest(q).at, D);
    });

    test("swapping adjacent unequal times in op 1, false and true at −1, or duplicating a triple refuses", () => {
      const variants: [number, bigint, boolean][][] = [];
      const swap = (i: number) => {
        const c = EIGHT.map((x) => [...x] as [number, bigint, boolean]);
        [c[i], c[i + 1]] = [c[i + 1]!, c[i]!];
        return c;
      };
      variants.push(swap(1), swap(2), swap(3)); // −D−1/−1, −1 false/true, −1/0
      for (let i = 0; i < EIGHT.length; i += 1) variants.push([...EIGHT.slice(0, i + 1), EIGHT[i]!, ...EIGHT.slice(i + 1)]);
      for (const c of variants) {
        refuseMake(base({ at: D, cutoffs: c }), "invalid-request");
        refuseDecode(hand(c, D), "invalid-request");
      }
    });

    test("−D−1 as a negative bignum with a leading zero is invalid-encoding", () => {
      const good = clean(hand(EIGHT, D));
      const bad = good.replace("c349010000000000000000", "c34a00010000000000000000");
      assert.notEqual(bad, good);
      // Arrays count items, so only the byte string grows: no enclosing length changes.
      refuseDecode(bad, "invalid-encoding");
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Exact keys from coverage §3, coordinates and Target variants

describe("coverage §3 keys and one-byte coordinate changes", () => {
  const ENTITY: Target = { kind: "entity", name: unhex("41") };
  const run = (k: Value) => make(base({ source: unhex("52"), index: "incoming", key: k }));

  test("unconstrained, explicit-none and same-occurrence are three questions with their own schemas", () => {
    const unconstrained = run(incomingKey(ENTITY));
    const explicitNone = run(incomingKey(ENTITY, undefined, null));
    const sameOccurrence = run(incomingKey(ENTITY, "x", "c"));
    assert.ok(!sameRequest(unconstrained, explicitNone));
    assert.ok(!sameRequest(explicitNone, sameOccurrence));
    assert.ok(!sameRequest(unconstrained, sameOccurrence));
    assert.deepEqual(empty(unconstrained).length, 107);
    assert.deepEqual(empty(explicitNone).length, 119);
    assert.deepEqual(empty(sameOccurrence).length, 126);
    const f = inspectRequest(explicitNone);
    assert.equal(hex(encodeValue(f.key).bytes), hex(encodeValue(incomingKey(ENTITY, undefined, null)).bytes));
  });

  test("source, revision and boundary each changed by one byte give a different q at the same key and type", () => {
    const q = make(base());
    for (const field of ["source", "revision", "boundary"] as const) {
      const before = inspectRequest(q)[field];
      const changed = Uint8Array.from(before);
      changed[0] = changed[0]! ^ 1;
      const other = make(base({ [field]: changed }));
      assert.ok(!sameRequest(q, other), field);
      assert.deepEqual(responseType(other), responseType(q));
      assert.deepEqual(empty(other), empty(q));
      assert.equal(hex(encodeValue(inspectRequest(other).key).bytes), hex(encodeValue(inspectRequest(q).key).bytes));
    }
  });

  test("the fork changes only the threshold and preserves every supplied withdrawal question", () => {
    const fixture = (name: string) => readFileSync(new URL(`handoff/${name}.cbor`, vectors));
    const first = fixture("one");
    const second = fixture("two");
    assert.equal(sha(first), "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa");
    assert.equal(sha(second), "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8");
    assert.equal(first[3633], 1);
    assert.equal(second[3633], 2);
    first[3633] = 2;
    assert.deepEqual(first, second);
    // Check the transcription in the pinned file. No program, receipt or Replay validation here.
    const withdrawal = fixture("withdrawal");
    assert.equal(sha(withdrawal), "fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97");
    for (const row of ROWS) {
      const one = make({ ...rowInput(row), threshold: 1 } as RequestInput);
      const two = make({ ...rowInput(row), threshold: 2 } as RequestInput);
      assert.ok(sameRequest(one, two));
      const q = encodeRequest(one);
      const a = withdrawal.indexOf(q);
      const b = withdrawal.indexOf(q, a + 1);
      assert.ok(a > 0 && b > a);
      assert.equal(withdrawal.indexOf(q, b + 1), -1);
      assert.deepEqual([withdrawal[a - 1], withdrawal[b - 1]].sort(), [0x83, 0x84]);
    }
  });

  test("all ten Target variants round-trip as an incoming target", () => {
    const OCT = "00".repeat(32);
    const variants: [Target, string][] = [
      [{ kind: "bool", value: true }, "82 00 f5"],
      [{ kind: "number", numerator: -1n, denominator: 2n }, "83 01 20 02"],
      [T(""), "82 02 60"],
      [{ kind: "bytes", media: "a/b", contents: new Uint8Array(0) }, "83 03 63 612f62 40"],
      [{ kind: "time", microseconds: -1n }, "82 04 20"],
      [{ kind: "entity", name: unhex("41") }, "82 05 41 41"],
      [R(OCT), `82 06 5820 ${OCT}`],
      [{ kind: "key", key: unhex(OCT) }, `82 07 5820 ${OCT}`],
      [{ kind: "external", scheme: "at", locator: L, version: "" }, `84 08 ${tx("at")} ${tx(L)} 60`],
      [{ kind: "occurrence", address: unhex(OCT), position: 0n }, `83 09 5820 ${OCT} 00`],
    ];
    const seen: Request[] = [];
    for (const [t, payload] of variants) {
      const hand = handQ({ source: "41", revision: "01", boundary: "01", index: "incoming", key: pair(tREC(["target", tTARGET]), ar(clean(payload))) });
      const q = agree(base({ source: unhex("41"), boundary: unhex("01"), index: "incoming", key: incomingKey(t) }), hand, unhex(hand).length, sha(unhex(hand)));
      for (const other of seen) assert.ok(!sameRequest(q, other));
      seen.push(q);
    }
    // Ref and Key with the same octets are different targets and different questions.
    assert.ok(!sameRequest(seen[6]!, seen[7]!));
  });

  test("a leading U+FEFF and an empty role are kept exactly", () => {
    const bom = make(base({ index: "incoming", key: incomingKey(T("x"), "﻿negates") }));
    const plain = make(base({ index: "incoming", key: incomingKey(T("x"), "negates") }));
    const emptyRole = make(base({ index: "incoming", key: incomingKey(T("x"), "") }));
    assert.ok(!sameRequest(bom, plain));
    assert.ok(!sameRequest(emptyRole, plain));
    assert.ok(hex(encodeRequest(bom)).includes(`6a efbbbf ${Buffer.from("negates").toString("hex")}`.replace(/ /g, "")));
    assert.ok(sameRequest(decode(encodeRequest(bom)), bom));
    assert.ok(sameRequest(decode(encodeRequest(emptyRole)), emptyRole));
  });
});

// ---------------------------------------------------------------------------------------------
// Ownership and reads

describe("ownership, shared storage, offsets and single reads", () => {
  test("mutating supplied arrays after construction changes nothing", () => {
    const source = unhex("53");
    const cutoffs: [number, bigint, boolean][] = [[1, 0n, false], [3, -1n, true]];
    const q = make(base({ source, cutoffs }));
    const before = hex(encodeRequest(q));
    source[0] = 0;
    cutoffs[0]![1] = 5n;
    cutoffs.pop();
    assert.equal(hex(encodeRequest(q)), before);
    assert.equal(hex(inspectRequest(q).source), "53");
    assert.equal(inspectRequest(q).cutoffs.length, 2);
  });

  test("mutating decoded input and returned copies changes nothing", () => {
    const input = unhex(Q1);
    const q = decode(input);
    input.fill(0);
    assert.equal(hex(encodeRequest(q)), clean(Q1));
    const f = inspectRequest(q);
    f.source[0] = 0;
    f.cutoffs.push([0, 0n, false]);
    encodeRequest(q).fill(0);
    const t = responseType(q) as unknown as { of: { fields: [string, unknown][] } };
    t.of.fields.length = 0;
    assert.equal(hex(inspectRequest(q).source), "53");
    assert.deepEqual(inspectRequest(q).cutoffs, []);
    assert.equal(hex(encodeRequest(q)), clean(Q1));
    assert.deepEqual(empty(q), EMPTY_BODY);
  });

  test("shared storage: decoding copies once and parses the copy; coordinates are snapshots", () => {
    const bytes = unhex(Q1);
    const shared = new Uint8Array(new SharedArrayBuffer(bytes.length));
    shared.set(bytes);
    const m = new RequestWork();
    const q = decode(shared, m);
    assert.equal(m.work.copied, 89 + 32); // the snapshot once, then the key's Ref
    shared.fill(0);
    assert.equal(hex(encodeRequest(q)), clean(Q1));
    const source = new Uint8Array(new SharedArrayBuffer(1));
    source[0] = 0x53;
    const built = make(base({ source }));
    source[0] = 0;
    assert.ok(sameRequest(built, q));
  });

  test("offset views and Buffer pools: the real extent is used", () => {
    const bytes = unhex(Q1);
    const backing = new Uint8Array(bytes.length + 9).fill(0xff);
    backing.set(bytes, 7);
    assert.ok(sameRequest(decode(backing.subarray(7, 7 + bytes.length)), make(base())));
    const pooled = Buffer.from(bytes);
    assert.ok(sameRequest(decode(pooled), make(base())));
    const coordinate = Buffer.from([0x00, 0x53, 0x00]).subarray(1, 2);
    assert.ok(sameRequest(make(base({ source: coordinate })), make(base())));
  });

  test("meter access cannot change bytes between validation and retention", () => {
    const input = unhex(Q1);
    const meter = new RequestWork();
    const values = meter.value;
    const work = meter.work;
    const interfere = () => { input[0] = 0; };
    Object.defineProperty(meter, "value", { get() { interfere(); return values; } });
    let reads = 0;
    Object.defineProperty(meter, "work", { get() {
      if (++reads > 1) interfere();
      return work;
    } });
    Object.defineProperty(values, "work", { get() { interfere(); return work; } });
    const q = decode(input, meter);
    assert.equal(hex(encodeRequest(q)), clean(Q1));
    assert.equal(work.copied, 121);
    assert.equal(reads, 0);
    assert.ok(sameRequest(q, make(inspectRequest(q), meter), meter));
    assert.equal(hex(input), clean(Q1));
  });

  // A prototype lookup during the key decoder's meter check can run caller code.
  // Changing history to Time(0) even leaves a valid request, with a different identity.
  for (const [field, offset] of [["clock", 38], ["array head", 0], ["last Ref octet", 88]] as const) {
    test(`key meter prototype cannot change the retained ${field}`, () => {
      const input = unhex(Q1);
      if (field === "clock") assert.equal(input[offset], 0xf6);
      const values = new ValueWork();
      const meter = new RequestWork(values);
      Object.setPrototypeOf(values, new Proxy(ValueWork.prototype, {
        getPrototypeOf(target) {
          input[offset] = 0;
          return target;
        },
      }));
      const q = decode(input, meter);
      const fields = inspectRequest(q);
      assert.equal(fields.at, null);
      assert.ok(sameRequest(q, make(base())));
      assert.ok(sameRequest(q, make(fields)));
      const bytes = encodeRequest(q);
      assert.equal(hex(bytes), clean(Q1));
      assert.equal(inspectRequest(decode(bytes)).at, null);
      assert.equal(meter.work.copied, 89 + 32);
    });
  }

  test("a forged meter is rejected before reading request fields", () => {
    const input = new Proxy(base({ generation: 3 }), {
      get() { throw new Error("unexpected input access"); },
    });
    assert.throws(() => makeRequest(input, Object.create(RequestWork.prototype)), TypeError);
    assert.throws(() => new RequestWork(Object.create(ValueWork.prototype)), TypeError);
    assert.throws(() => new RequestWork(new ValueWork(Object.create(Work.prototype))), TypeError);
  });

  test("an invalid cutoff count cannot produce a checked request", () => {
    for (const length of [-1, 0.5, NaN, "0", null]) {
      const cutoffs = new Proxy([], {
        get(_, prop) {
          if (prop === "length") return length;
          throw new Error("unexpected cutoff access");
        },
      });
      refuseMake(base({ cutoffs }), "invalid-request");
    }
  });

  test("op zero has one spelling on inspection and on the wire", () => {
    const q = make(base({ cutoffs: [[-0, 1n, true]] }));
    assert.deepEqual(inspectRequest(q).cutoffs, [[0, 1n, true]]);
    assert.deepEqual(inspectRequest(q).cutoffs, inspectRequest(decode(encodeRequest(q))).cutoffs);
  });

  test("each caller field is read once: the key first, then the binding and fields in wire order", () => {
    const reads: string[] = [];
    const watch = <T extends object>(name: string, target: T): T =>
      new Proxy(target, {
        get(t, p, r) {
          reads.push(`${name}.${String(p)}`);
          return Reflect.get(t, p, r);
        },
      });
    const entry = watch("c0", [1, 0n, false]);
    const cutoffs = watch("cutoffs", [entry]);
    const input = watch("q", base({ cutoffs }));
    make(input);
    assert.deepEqual(reads, [
      "q.key", "q.generation", "q.profile", "q.source", "q.revision", "q.boundary", "q.cutoffs",
      "cutoffs.length", "cutoffs.0", "c0.length", "c0.0", "c0.1", "c0.2",
      "q.at", "q.index",
    ]);
    reads.length = 0;
    makeRequest(watch("q", base({ generation: 3 })));
    assert.deepEqual(reads, ["q.key", "q.generation"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Refusals and API misuse

describe("refusals", () => {
  const q1 = clean(Q1);
  const hand = (o: Partial<HandQ>) => handQ({ source: "53", revision: "01", boundary: "50", index: "body", key: refPair(A_REF), ...o });

  test("binding: missing fields, wrong values, and a wrong domain before an unsupported generation", () => {
    refuseDecode(ar(tx("rhizomatic.request")), "unsupported");
    refuseDecode(ar(tx("rhizomatic.request"), "02"), "unsupported");
    refuseDecode(hand({ profile: tx("preview.2") }), "unsupported");
    refuseDecode(hand({ generation: "c249010000000000000002" }), "unsupported");
    refuseDecode(hand({ generation: "f6" }), "unsupported");
    refuseDecode(hand({ generation: "03" }).replace(clean(tx("rhizomatic.request")), clean(tx("rhizomatic.requesu"))), "invalid-encoding");
    refuseDecode("", "invalid-encoding");
    refuseDecode("80", "invalid-encoding");
    refuseDecode(ar(tx("rhizomatic.value"), "02", tx("preview.1")), "invalid-encoding");
    refuseMake(base({ generation: undefined }), "unsupported");
    refuseMake(base({ generation: 2n }), "unsupported");
    refuseMake(base({ profile: undefined }), "unsupported");
    refuseMake(base({ profile: "preview.2" }), "unsupported");
  });

  test("trailing data, and a nonminimal integer inside the key under a wrong profile", () => {
    refuseDecode(`${q1}00`, "invalid-encoding");
    const nonminimal = hand({ profile: tx("preview.2"), key: pair(tREC(["target", tTARGET]), ar(ar("04", "1800"))), index: "incoming" });
    refuseDecode(nonminimal, "invalid-encoding");
  });

  test("wrong outer arity, empty coordinates and reversed wire fields", () => {
    refuseDecode(`89${q1.slice(2, q1.length - clean(refPair(A_REF)).length)}`, "invalid-request");
    refuseDecode(`8b${q1.slice(2)}f6`, "invalid-request");
    for (const field of ["source", "revision", "boundary"] as const) {
      refuseDecode(hand({ [field]: "" }), "invalid-request");
      refuseMake(base({ [field]: new Uint8Array(0) }), "invalid-request");
      refuseMake(base({ [field]: "53" }), "invalid-request");
    }
    // Index and key exchanged.
    const swapped = q1.replace(clean(`64 626f6479 ${refPair(A_REF)}`), clean(`${refPair(A_REF)} 64 626f6479`));
    assert.notEqual(swapped, q1);
    refuseDecode(swapped, "invalid-request");
    // Location fields declared in reverse order on the wire.
    const reversed = hand({ index: "location", key: pair(ar("0e", ar(ar(tx("scheme"), tTEXT), ar(tx("locator"), tTEXT))), ar(tx("at"), tx(L))) });
    refuseDecode(reversed, "invalid-request");
  });

  test("bad cutoff shapes, op 5, at false and a wrapped pair", () => {
    const withCutoffs = (c: string) => q1.replace("80f664626f6479", `${clean(c)}f664626f6479`);
    for (const c of [
      ar(ar("01", "00")), // two items
      ar(ar("01", "00", "f4", "f4")), // four items
      ar(ar(tx("1"), "00", "f4")), // op as text
      ar(ar("01", tx("0"), "f4")), // time as text
      ar(ar("01", "00", "f6")), // null for false
      ar("01"), // not an array
      ar(ar("05", "00", "f4")), // op 5
      ar(ar("20", "00", "f4")), // op −1
      tx("[]"), // cutoffs as text
    ]) {
      refuseDecode(withCutoffs(c), "invalid-request");
    }
    for (const c of [[[1, 0n]], [[1, 0n, false, false]], [["1", 0n, false]], [[1, 0, false]], [[1, 0n, null]], [1], [[5, 0n, false]], [[-1, 0n, false]], [[1.5, 0n, false]], "[]", null]) {
      refuseMake(base({ cutoffs: c }), "invalid-request");
    }
    refuseDecode(q1.replace("80f664", "80f464"), "invalid-request");
    refuseMake(base({ at: false }), "invalid-request");
    refuseMake(base({ at: 0 }), "invalid-request");
    refuseMake(base({ at: undefined }), "invalid-request");
    refuseDecode(hand({ key: bs(refPair(A_REF)) }), "invalid-request");
  });

  test("key fields: missing, extra, mistyped, bare Ref target, Text context, version, nonempty all, tuple", () => {
    const n = REFS.n!;
    const cases: [string, string, Value][] = [
      // incoming without target
      ["incoming", pair(tREC(["role", tTEXT]), ar(tx("negates"))), value(record(["role", text]), [["role", T("negates")]])],
      // incoming with an extra field
      ["incoming", pair(tREC(["extra", tTEXT], ["target", tTARGET]), ar(tx(""), tgtRef(n))), value(record(["target", target], ["extra", text]), [["target", R(n)], ["extra", T("")]])],
      // body key with no field
      ["body", pair(tREC(), ar()), value(record(), [])],
      // body key mistyped as Key
      ["body", pair(tREC(["ref", tKEY]), ar(bs(n))), value(record(["ref", key]), [["ref", { kind: "key", key: unhex(n) }]])],
      // bare Ref as incoming target
      ["incoming", pair(tREC(["target", tREF]), ar(bs(n))), value(record(["target", ref]), [["target", R(n)]])],
      // Text as context
      ["incoming", pair(tREC(["context", tTEXT], ["target", tTARGET]), ar(tx("c"), tgtRef(n))), value(record(["target", target], ["context", text]), [["target", R(n)], ["context", T("c")]])],
      // role as Option(Text)
      ["incoming", pair(tREC(["role", tOPT(tTEXT)], ["target", tTARGET]), ar(ar(), tgtRef(n))), value(record(["target", target], ["role", option(text)]), [["target", R(n)], ["role", none]])],
      // version on location
      ["location", pair(tREC(["locator", tTEXT], ["scheme", tTEXT], ["version", tTEXT]), ar(tx(L), tx("at"), tx(""))), value(record(["scheme", text], ["locator", text], ["version", text]), [["scheme", T("at")], ["locator", T(L)], ["version", T("")]])],
      // nonempty all
      ["all", pair(tREC(["ref", tREF]), ar(bs(n))), refKey(n)],
      // tuple in place of a named key
      ["body", pair(ar("0f", ar(tREF)), ar(bs(n))), value({ kind: "tuple", items: [ref] }, [R(n)])],
      // the author index with a Ref
      ["author", pair(tREC(["author", tREF]), ar(bs(n))), value(record(["author", ref]), [["author", R(n)]])],
    ];
    for (const [index, wire, k] of cases) {
      refuseDecode(hand({ index, key: wire }), "invalid-request");
      refuseMake(base({ index, key: k }), "invalid-request");
    }
  });

  test("a framed unreduced Number inside Target, and an unknown index", () => {
    refuseDecode(hand({ index: "incoming", key: pair(tREC(["target", tTARGET]), ar(ar("01", "02", "04"))) }), "invalid-request");
    refuseDecode(hand({ index: "incoming", key: pair(tREC(["target", tTARGET]), ar(ar("01", "00", "02"))) }), "invalid-request");
    for (const index of ["Body", "constructor", "__proto__", "bodies", ""]) {
      refuseDecode(hand({ index }), "invalid-request");
      refuseMake(base({ index }), "invalid-request");
    }
    refuseMake(base({ index: 3 }), "invalid-request");
  });

  test("forged handles and misuse are TypeError; a forged key precedes the binding", () => {
    const forged = Object.create(Value.prototype) as Value;
    assert.throws(() => makeRequest(base({ key: forged, generation: 3 })), TypeError);
    assert.throws(() => makeRequest(base({ key: { kind: "ref" } })), TypeError);
    assert.throws(() => makeRequest(base(), {} as RequestWork), TypeError);
    assert.throws(() => makeRequest(null as unknown as RequestInput), TypeError);
    assert.throws(() => decodeRequest(undefined as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeRequest([0x80] as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeRequest(unhex(Q1), new ValueWork() as unknown as RequestWork), TypeError);
    const forgedRequest = Object.create(Request.prototype) as Request;
    assert.throws(() => encodeRequest(forgedRequest), TypeError);
    assert.throws(() => inspectRequest(forgedRequest), TypeError);
    assert.throws(() => responseType(forgedRequest), TypeError);
    assert.throws(() => sameRequest(make(base()), forgedRequest), TypeError);
    assert.throws(() => new RequestWork({} as ValueWork), TypeError);
  });

  test("the key helpers: isValue reads nothing from a forgery; hasType checks its expectation", () => {
    const k = refKey(A_REF);
    assert.ok(isValue(k));
    for (const x of [null, undefined, 1, "k", {}, Object.create(Value.prototype)]) assert.ok(!isValue(x));
    assert.ok(hasType(k, record(["ref", ref])));
    assert.ok(!hasType(k, record(["ref", key])));
    assert.ok(!hasType(k, ref));
    assert.throws(() => hasType(Object.create(Value.prototype) as Value, ref), TypeError);
    assert.throws(() => hasType(k, { kind: "nothing" } as unknown as ValueType), TypeError);
    assert.throws(() => hasType(k, undefined as unknown as ValueType), TypeError);
  });

  test("construction checks fields in wire order: an earlier refusal precedes a later limit", () => {
    const huge = new Uint8Array(MAX_REQUEST_OCTETS);
    refuseMake(base({ revision: new Uint8Array(0), boundary: huge }), "invalid-request");
    assert.throws(() => makeRequest(base({ revision: huge, boundary: new Uint8Array(0) })), ExecutionLimit);
    // For one cutoff: shape before size, size before order.
    refuseMake(base({ revision: new Uint8Array(MAX_REQUEST_OCTETS - 100), cutoffs: [[1, 1n << 800n, 0]] }), "invalid-request");
    assert.throws(
      () => makeRequest(base({ revision: new Uint8Array(MAX_REQUEST_OCTETS - 100), cutoffs: [[1, 1n, false], [0, 1n << 800n, false]] })),
      ExecutionLimit,
    );
    refuseMake(base({ cutoffs: [[1, 1n, false], [0, 1n << 800n, false]] }), "invalid-request");
  });
});

// ---------------------------------------------------------------------------------------------
// Limits and work

describe("limits and work", () => {
  test("§1 costs on each path, counted by hand", () => {
    const d = new RequestWork();
    decode(unhex(Q1), d);
    assert.equal(d.supplied, 89);
    // Whole input: 89 octets in 19 items. The isolated pair again: 45 octets in 9 items.
    assert.equal(d.work.framed, 89 + 45);
    assert.equal(d.work.items, 19 + 9);
    assert.equal(d.work.copied, 89 + 32); // the request snapshot, then the key's Ref
    assert.equal(d.emitted, 0);
    assert.deepEqual([d.entries, d.comparisons, d.widths], [0, 0, 0]);
    assert.equal(d.value.valueNodes, 2); // the record and its Ref
    assert.equal(d.work.fractions, 0);
    const c = new RequestWork();
    const q = make(base(), c);
    assert.equal(c.supplied, 3);
    assert.equal(c.work.copied, 3);
    assert.equal(c.emitted, 89);
    assert.equal(c.work.framed, 0);
    encodeRequest(q, c);
    assert.equal(c.emitted, 89 + 89);
    const s = new RequestWork();
    assert.ok(sameRequest(q, decode(unhex(Q1)), s));
    assert.deepEqual([s.work.comparisons, s.work.compared], [1, 89]);
  });

  test("refusal costs: a framing refusal charges the octets examined and copies nothing", () => {
    const m = new RequestWork();
    refuseDecode(`${clean(Q1)}f6`, "invalid-encoding", m);
    assert.equal(m.supplied, 90);
    assert.equal(m.work.framed, 89);
    assert.equal(m.work.copied, 0);
    const u = new RequestWork();
    refuseMake(base({ generation: 3 }), "unsupported", u);
    assert.deepEqual([u.supplied, u.work.copied, u.emitted], [0, 0, 0]);
  });

  test("copy before a key refusal is charged once", () => {
    // A single framed null in place of the 45-octet embedded pair.
    const bad = unhex(clean(Q1).slice(0, -45 * 2) + "f6");
    const m = new RequestWork();
    refuseDecode(bad, "invalid-request", m);
    assert.equal(m.work.copied, 45);
  });

  describe("65,536 cutoffs", () => {
    const many = (n: number): Cutoff[] => Array.from({ length: n }, (_, i) => [1, BigInt(i), false] as const);
    const wire = (cuts: Cutoff[]) =>
      unhex(handQ({ source: "53", revision: "01", boundary: "50", cutoffs: cuts.map((c) => [...c]), index: "body", key: refPair(A_REF) }));

    test("[1,i,false] for i to 65,535: 393,029 octets and 65,535 comparisons on each path", () => {
      assert.equal(MAX_CUTOFFS, 65_536);
      const cuts = many(65_536);
      const bytes = wire(cuts);
      assert.equal(bytes.length, 393_029);
      const c = new RequestWork();
      const q = make(base({ cutoffs: cuts }), c);
      assert.deepEqual([c.entries, c.comparisons], [65_536, 65_535]);
      // One octet for 0–23, one for 24–255, two for 256–65,535.
      assert.equal(c.widths, 24 + 232 + 2 * 65_280);
      assert.equal(hex(encodeRequest(q)), hex(bytes));
      const d = new RequestWork();
      assert.ok(sameRequest(decode(bytes, d), q));
      assert.deepEqual([d.entries, d.comparisons, d.widths], [65_536, 65_535, c.widths]);
    });

    test("repeating the first triple at position 1 stops after one comparison", () => {
      const cuts = many(65_536);
      cuts[1] = cuts[0]!;
      const c = new RequestWork();
      refuseMake(base({ cutoffs: cuts }), "invalid-request", c);
      assert.deepEqual([c.entries, c.comparisons], [2, 1]);
      const d = new RequestWork();
      refuseDecode(wire(cuts), "invalid-request", d);
      assert.deepEqual([d.entries, d.comparisons], [2, 1]);
    });

    test("one extra ordered triple stops before any entry is visited; truncated it fails framing", () => {
      const cuts = many(65_537);
      let indexed = 0;
      const watched = new Proxy(cuts, {
        get(t, p, r) {
          if (typeof p === "string" && /^\d+$/.test(p)) indexed++;
          return Reflect.get(t, p, r);
        },
      });
      const c = new RequestWork();
      assert.throws(() => makeRequest(base({ cutoffs: watched }), c), ExecutionLimit);
      assert.deepEqual([indexed, c.entries, c.comparisons], [0, 0, 0]);
      const bytes = wire(cuts);
      const d = new RequestWork();
      assert.throws(() => decodeRequest(bytes, d), ExecutionLimit);
      assert.deepEqual([d.entries, d.comparisons, d.value.valueNodes], [0, 0, 0]);
      // The same count head with only three triples after it.
      const head = clean(`${bs("53")}${bs("01")}${bs("50")}9a00010001`);
      const at = hex(bytes).indexOf(head) + head.length;
      const truncated = unhex(hex(bytes).slice(0, at) + clean("830100f4 830101f4 830102f4"));
      refuseDecode(truncated, "invalid-encoding");
    });
  });

  describe("a 16,777,124-octet revision", () => {
    const WIDE = 16_777_124;
    const wire = (n: number) => {
      const headHex = hd(2, n);
      const tail = clean(`${bs("50")} 80 f6 64 626f6479 ${refPair(A_REF)}`);
      const prefix = clean(`8a 72 7268697a6f6d617469632e72657175657374 02 69 707265766965772e31 4153 ${headHex}`);
      const out = new Uint8Array(prefix.length / 2 + n + tail.length / 2);
      out.set(unhex(prefix), 0);
      out.fill(0x07, prefix.length / 2, prefix.length / 2 + n);
      out.set(unhex(tail), prefix.length / 2 + n);
      return out;
    };

    test("fits exactly on both paths; one more octet stops before output assembly or input framing", () => {
      const bytes = wire(WIDE);
      assert.equal(bytes.length, MAX_REQUEST_OCTETS);
      const q = make(base({ revision: new Uint8Array(WIDE).fill(0x07) }));
      assert.ok(sameRequest(q, decode(bytes)));
      assert.equal(inspectRequest(q).revision.length, WIDE);
      const c = new RequestWork();
      assert.throws(() => makeRequest(base({ revision: new Uint8Array(WIDE + 1) }), c), ExecutionLimit);
      // The fields before the key still fit, so their coordinates were copied. The key pair
      // crosses the ceiling, and the stop comes before any output is assembled.
      assert.deepEqual([c.supplied, c.work.copied, c.emitted], [WIDE + 3, WIDE + 3, 0]);
      // 54 octets remain after that revision. A 53-octet boundary needs 55, so the stop comes
      // at the boundary, before it is copied or the key is encoded.
      const b = new RequestWork();
      assert.throws(() => makeRequest(base({ revision: new Uint8Array(WIDE), boundary: new Uint8Array(53) }), b), ExecutionLimit);
      assert.deepEqual([b.supplied, b.work.copied, b.value.valueNodes], [WIDE + 1, WIDE + 1, 0]);
      const over = wire(WIDE + 1);
      const d = new RequestWork();
      assert.throws(() => decodeRequest(over, d), ExecutionLimit);
      assert.deepEqual([d.supplied, d.work.framed, d.work.copied], [0, 0, 0]);
    });
  });

  describe("fraction accounting on the key", () => {
    // incoming with target alone carrying Number x/(x+1).
    const hand = (x: bigint) =>
      unhex(handQ({ source: "53", revision: "01", boundary: "50", index: "incoming", key: pair(tREC(["target", tTARGET]), ar(ar("01", int(x), int(x + 1n)))) }));

    test("x = 2^8184: decode spends exactly the budget once; encoding adds nothing; a second decode stops", () => {
      const x = 1n << 8184n;
      const bytes = hand(x);
      const m = new RequestWork();
      const q = decode(bytes, m);
      assert.equal(m.work.fractions, FRACTION_BUDGET);
      assert.equal(FRACTION_BUDGET, 1024 * 1024);
      encodeRequest(q, m);
      assert.ok(sameRequest(make(inspectRequest(q), m), q));
      assert.equal(m.work.fractions, FRACTION_BUDGET);
      assert.throws(() => decodeRequest(bytes, m), ExecutionLimit);
      // Built from abstract fields on a separate key meter, the request matches the wire.
      const k = incomingKey({ kind: "number", numerator: x, denominator: x + 1n });
      const built = make(base({ index: "incoming", key: k }));
      assert.equal(hex(encodeRequest(built)), hex(bytes));
    });

    test("x = 2^8192: a fresh meter stops with nothing spent", () => {
      const m = new RequestWork();
      assert.throws(() => decodeRequest(hand(1n << 8192n), m), ExecutionLimit);
      assert.equal(m.work.fractions, 0);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Named faults (docs/alg2/3-16-requests.md, evidence 6). Each test catches one named mutant.

describe("named faults", () => {
  test("fault: checking profile before framing", () => {
    // A wrong profile and a nonminimal integer inside the key: framing decides first.
    const bad = handQ({ source: "53", revision: "01", boundary: "50", profile: tx("preview.2"), index: "incoming", key: pair(tREC(["target", tTARGET]), ar(ar("04", "1800"))) });
    refuseDecode(bad, "invalid-encoding");
  });

  test("fault: ignoring revision", () => {
    const one = make(base({ revision: unhex("01") }));
    const two = make(base({ revision: unhex("02") }));
    assert.ok(!sameRequest(one, two));
    assert.ok(!sameRequest(decode(encodeRequest(one)), decode(encodeRequest(two))));
  });

  test("fault: conflating history and zero", () => {
    const history = make(base({ at: null }));
    const zero = make(base({ at: 0n }));
    assert.ok(!sameRequest(history, zero));
    assert.equal(inspectRequest(decode(encodeRequest(history))).at, null);
    assert.equal(inspectRequest(decode(encodeRequest(zero))).at, 0n);
  });

  test("fault: accepting unsorted cutoffs", () => {
    const c: Cutoff[] = [[3, -1n, true], [1, 0n, false]];
    refuseMake(base({ cutoffs: c }), "invalid-request");
    refuseDecode(handQ({ source: "53", revision: "01", boundary: "50", cutoffs: c.map((x) => [...x]), index: "body", key: refPair(A_REF) }), "invalid-request");
  });

  test("fault: dropping an explicit None", () => {
    const q = make(base({ index: "incoming", key: incomingKey(R(REFS.n!), undefined, null) }));
    assert.deepEqual(empty(q), { length: 119, digest: "50af56825936c0ad27f8a7b67afb18752dd83c203771f2ba1929a6711367073a" });
    assert.ok(!sameRequest(q, make(base({ index: "incoming", key: incomingKey(R(REFS.n!)) }))));
  });

  test("fault: admitting a bare Ref as incoming target", () => {
    refuseMake(base({ index: "incoming", key: value(record(["target", ref]), [["target", R(REFS.n!)]]) }), "invalid-request");
    refuseDecode(handQ({ source: "53", revision: "01", boundary: "50", index: "incoming", key: pair(tREC(["target", tREF]), ar(bs(REFS.n!))) }), "invalid-request");
  });

  test("fault: assigning Header to proof", () => {
    const q = make(base({ index: "proof" }));
    assert.deepEqual(empty(q), EMPTY_PROOF);
    assert.deepEqual(decodeValue(unhex(H), responseType(q)), { ok: false, reason: "type-mismatch" });
  });
});
