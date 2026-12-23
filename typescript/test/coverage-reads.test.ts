// Coverage §§7–12 (joint comparison, implied rows, probe reports, strict unions, acquisition, reuse) through public runBasis and calculateBasis.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Target } from "../src/assertion.ts";
import {
  calculationContributors, calculationProbeReport, calculationRange,
} from "../src/replay.ts";
import type { ValueInput } from "../src/value.ts";
import {
  a, A, A_SPEC, ALL_KEY, ALL_KEY_T, ar, author, AUTHOR_KEY_T, authorKey, b, B, B_SPEC, bodyHex, bs, C, C1, C2, clean, COVERAGE,
  header, HEADER_T, hex, INCOMING_T, incomingKey, J, K, L, lab, LOCATION_KEY_T, locationKey, m, M, M_SPEC, ma, mb, N, n, O1, O1_SPEC, o1,
  OBSERVATION, observation, P, P2, pointer, POINTER_T, PROOF_T, proofRow, Q, qHex, rec, receipt, REF_KEY_T, refKey, response, row, sha,
  tg, tx, unhex, wrap, type BodySpec,
} from "./hand.ts";
import { calls, column, coords, offer, pinOf, stipulated, store, type Call, type Store } from "./helpers/columns.ts";
import { runPublicSteps, type PublicColumn } from "./helpers/public-reads.ts";
import { HEAD, NEG_EMPTY, RT } from "./helpers/standing.ts";
import { keys, neg, negK, ONLY_N, refK, ROW_N, SCHEMA, SIX } from "./helpers/strict.ts";
import { refT } from "./helpers/types.ts";
import { bytesOf } from "./helpers/values.ts";
import { FILE } from "./helpers/withdrawal.ts";

const REPORT_T = (keyT: string) => ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));
const QUAL = ["other-profiles-observed", "none-observed", "unknown"] as const;
type Rep = readonly [component: string, disposition: "complete" | "unavailable", key: string, qualification: 0 | 1 | 2];
const relation = (keyT: string, rows: readonly Rep[]) =>
  HEAD + REPORT_T(keyT) + ar(...rows.map(([c, d, k, q]) => ar(tx(c), tx(d), k, tx(QUAL[q]))));
const keySet = (keyT: string, ks: readonly string[]) => HEAD + ar("0d", keyT) + ar(...ks);

function colOf(name: string, cs: ReturnType<typeof coords>, s: Store, log: Call[] = [], trustChoice = 1): PublicColumn {
  const c = column(name, cs, s, log);
  return { ...c, trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(trustChoice) } };
}

let tok = 0x5000;
const nextTok = () => (++tok).toString(16).padStart(4, "0");
function offerCovered(s: Store, q: string, qual: string, answer: string | null, resp: string | null, candidates: Uint8Array[] = []) {
  const z = wrap(K, COVERAGE, receipt(q, qual, answer));
  const o = wrap(J, OBSERVATION, observation(q, K, nextTok(), [sha(z)]));
  offer(s, q, { o, z, pin: sha(o) }, resp, candidates);
  return { o, z };
}

// ---------- Coverage §7: joint comparison and inventory qualification ----------

const QD = lab("body", REF_KEY_T, refKey(a));
const H_BODY = response(REF_KEY_T, HEADER_T, [row(refKey(a), header(a, A_SPEC))]);
const E_BODY = response(REF_KEY_T, HEADER_T, []);
const C_REC = wrap(K, COVERAGE, receipt(QD, "02", sha(H_BODY)));
const O_OBS = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C_REC)]));
const QV = lab("pointers", REF_KEY_T, refKey(a));
const PA = response(REF_KEY_T, POINTER_T, [row(refKey(a), pointer(null, 0, a, "x", tg.bool(true)))]);
const U2 = wrap(K, COVERAGE, receipt(QV, "02", null));
const Y2 = wrap(J, OBSERVATION, observation(QV, K, "10", [sha(U2)]));
const U1 = wrap(K, COVERAGE, receipt(QV, "01", null));
const Y1 = wrap(J, OBSERVATION, observation(QV, K, "11", [sha(U1)]));
const UX = wrap(K, COVERAGE, receipt(QD, "02", null));
const YX = wrap(J, OBSERVATION, observation(QD, K, "30", [sha(UX)]));
const AJ_SPEC: BodySpec = { author: J, pointers: [["x", tg.bool(true), null]] };
const AJ = unhex(bodyHex(AJ_SPEC));
const aj = sha(AJ);
const R_AUTHOR = response(AUTHOR_KEY_T, HEADER_T, [row(authorKey(K), header(aj, AJ_SPEC))]);
const R_POINTERS = response(REF_KEY_T, POINTER_T, [row(refKey(b), pointer(null, 0, a, "x", tg.bool(true)))]);
const X_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", `${L}x`, C1), null]] };
const X_BODY = unhex(bodyHex(X_SPEC));
const xRef = sha(X_BODY);
const R_LOCATION = response(LOCATION_KEY_T, POINTER_T, [row(locationKey(L, "at"), pointer(null, 0, xRef, "observed", tg.ext("at", `${L}x`, C1)))]);
const R_PROOF = response(REF_KEY_T, PROOF_T, [row(refKey(a), proofRow(Q, b, K))]);
const D_COORDS = coords("53", "01", "50");

describe("coverage §7 through public runBasis", () => {
  test("all fourteen published lengths and hashes of §7", () => {
    const table: [string, Uint8Array | string, number, string][] = [
      ["v", QV, 93, "4adaea22376c9a283625e2bae1dbab385d42f2f9081df3cb2549f9eaa41f9cf7"],
      ["U2", U2, 210, "5a7393e654a1ecb5dabd0e31755798caf87856787a0405f939bee0bc21e76cce"],
      ["Y2", Y2, 282, "6131253be1ac703d185212bea17ce03e34085f7e922447703bc51d05c5ded7e9"],
      ["U1", U1, 210, "ef15430398a1b93e92b763d7aee687dab1483c46498e463fcabf16febd643c34"],
      ["Y1", Y1, 282, "9125b9a84bbf9fe91ac4121c83f83759f8d1142a66fe2e59dbe4bd10dab187c7"],
      ["A's pointers response", PA, 184, "eb2b14e73c11aa4efa17ac76f3766ce22fc14aeb67657bf4c86e4119781513ae"],
      ["Ux", UX, 206, "33f26a74d6408cd188aac066ed86166c7e17275289129d86cd1b7ee4a1913d19"],
      ["Yx", YX, 278, "1afce2cd7b6032f935622b6d8570f5835b5eb67021e82f0961dc2c4dbb778f3f"],
      ["AJ", AJ, 78, "4b44cb244b5316e94b88b6c609f3a04f4c455d18b119676016e0ebdae0af2707"],
      ["author response", R_AUTHOR, 254, "e868e1705b3d70e83f428db6c8b4a8127a7e56f24867a24ab3f417d819308695"],
      ["pointers response", R_POINTERS, 184, "19c00f1b4d29561fb36e4966c5056616f0a201d8fe1bd09dcbeff0b81985e873"],
      ["X", X_BODY, 201, "3d647d56159a37b785945b105125ad39ccb78e5a67c3552911351f93cca53a1a"],
      ["location response", R_LOCATION, 341, "4c0be0d2ed9b7c48c8486398ec06bb515da5b212afdb8308d3d90866a3513798"],
      ["proof response", R_PROOF, 374, "665bf8972f3142f9050b009f0f43f902bc32c3affa3edab4b687439fff04b0dd"],
    ];
    for (const [name, item, octets, digest] of table) {
      const bytes = typeof item === "string" ? unhex(item) : item;
      assert.deepEqual([bytes.length, sha(bytes)], [octets, digest], name);
    }
  });

  test("D and V under Y2 pass in both step orders; Y1 disagrees on inventory qualification and refuses incomplete", () => {
    const ka = keys(SCHEMA.ref, [refK(a)]);
    const runPair = (y: Uint8Array, u: Uint8Array, reverse: boolean) => {
      const s = store();
      offer(s, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A]);
      offer(s, QV, { o: y, z: u, pin: sha(y) }, null, []);
      const steps = [
        { mode: "read" as const, index: "body" as const, keyT: REF_KEY_T, keys: ka, slot: [0] },
        { mode: "probe" as const, index: "pointers" as const, keyT: REF_KEY_T, keys: ka, slot: [0] },
      ];
      return runPublicSteps(null, [colOf("L", D_COORDS, s)], reverse ? [steps[1]!, steps[0]!] : steps);
    };
    for (const reverse of [false, true]) {
      const ok = runPair(Y2, U2, reverse);
      assert.ok(ok.ok);
      assert.equal(bytesOf(ok.values[reverse ? 1 : 0]!), clean(H_BODY));
      const bad = runPair(Y1, U1, reverse);
      assert.equal(bad.ok, false);
      if (!bad.ok) assert.equal(bad.reason, "incomplete");
    }
  });

  test("a correct key on the wrong row refuses incomplete across author, pointers, location and proof", () => {
    const cases: [string, "author" | "pointers" | "location" | "proof", string, ReturnType<typeof keys>, string, string, Uint8Array[]][] = [
      ["author", "author", AUTHOR_KEY_T, keys(SCHEMA.author, [[["author", { kind: "key", key: unhex(K) }]]]), lab("author", AUTHOR_KEY_T, authorKey(K)), R_AUTHOR, [AJ]],
      ["pointers", "pointers", REF_KEY_T, keys(SCHEMA.ref, [refK(b)]), lab("pointers", REF_KEY_T, refKey(b)), R_POINTERS, [A]],
      ["location", "location", LOCATION_KEY_T, keys(SCHEMA.location, [[["locator", { kind: "text", value: L }], ["scheme", { kind: "text", value: "at" }]]]), lab("location", LOCATION_KEY_T, locationKey(L, "at")), R_LOCATION, [X_BODY]],
      ["proof", "proof", REF_KEY_T, keys(SCHEMA.ref, [refK(a)]), lab("proof", REF_KEY_T, refKey(a)), R_PROOF, [B, unhex(Q)]],
    ];
    for (const [label, index, keyT, k, q, resp, cands] of cases) {
      const s = store();
      offerCovered(s, q, "02", sha(resp), resp, cands);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [{ mode: "read", index, keyT, keys: k, slot: [0] }]);
      assert.equal(r.ok, false, label);
      if (!r.ok) assert.equal(r.reason, "incomplete", label);
    }
  });

  test("a body supplied with a failed coverage check still counts in the identity-conflict check", () => {
    const child = fileURLToPath(new URL("./helpers/coverage-conflict.ts", import.meta.url));
    const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", child], {
      encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL", maxBuffer: 1 << 20,
    });
    assert.deepEqual([r.error, r.signal, r.status, r.stderr], [undefined, null, 0, ""], r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), { ok: true, checks: 16 });
  });
});

// ---------- Coverage §8: implied-row consistency ----------

const R_T = tg.ref(a);
const N_T = tg.entity(a);
const T_SPEC: BodySpec = {
  pointers: [["x", R_T, null], ["x", R_T, "c"], ["y", R_T, null], ["x", R_T, null], ["x", N_T, null], ["y", R_T, "d"]],
};
const T_BODY = unhex(bodyHex(T_SPEC));
const tRef = sha(T_BODY);
const tPtr = (i: number) => pointer(T_SPEC.pointers[i]![2], i, tRef, T_SPEC.pointers[i]![0], T_SPEC.pointers[i]![1]);
const K_R = incomingKey({ target: R_T });
const K_RX = incomingKey({ role: "x", target: R_T });
const K_RN = incomingKey({ context: null, target: R_T });
const K_RXN = incomingKey({ context: null, role: "x", target: R_T });
const K_RXC = incomingKey({ context: "c", role: "x", target: R_T });
const K_RYC = incomingKey({ context: "c", role: "y", target: R_T });
const K_N = incomingKey({ target: N_T });
const tResp = (keyT: string, k: string, is: number[]) => response(keyT, POINTER_T, is.map((i) => row(k, tPtr(i))));

const NINE = {
  body: { index: "body" as const, keyT: REF_KEY_T, key: refKey(tRef), q: lab("body", REF_KEY_T, refKey(tRef)), resp: response(REF_KEY_T, HEADER_T, [row(refKey(tRef), header(tRef, T_SPEC))]) },
  pointers: { index: "pointers" as const, keyT: REF_KEY_T, key: refKey(tRef), q: lab("pointers", REF_KEY_T, refKey(tRef)), resp: tResp(REF_KEY_T, refKey(tRef), [0, 2, 3, 4, 1, 5]) },
  r: { index: "incoming" as const, keyT: INCOMING_T.t, key: K_R, q: lab("incoming", INCOMING_T.t, K_R), resp: tResp(INCOMING_T.t, K_R, [0, 2, 3, 1, 5]) },
  rx: { index: "incoming" as const, keyT: INCOMING_T.rt, key: K_RX, q: lab("incoming", INCOMING_T.rt, K_RX), resp: tResp(INCOMING_T.rt, K_RX, [0, 3, 1]) },
  rn: { index: "incoming" as const, keyT: INCOMING_T.ct, key: K_RN, q: lab("incoming", INCOMING_T.ct, K_RN), resp: tResp(INCOMING_T.ct, K_RN, [0, 2, 3]) },
  rxn: { index: "incoming" as const, keyT: INCOMING_T.crt, key: K_RXN, q: lab("incoming", INCOMING_T.crt, K_RXN), resp: tResp(INCOMING_T.crt, K_RXN, [0, 3]) },
  rxc: { index: "incoming" as const, keyT: INCOMING_T.crt, key: K_RXC, q: lab("incoming", INCOMING_T.crt, K_RXC), resp: tResp(INCOMING_T.crt, K_RXC, [1]) },
  ryc: { index: "incoming" as const, keyT: INCOMING_T.crt, key: K_RYC, q: lab("incoming", INCOMING_T.crt, K_RYC), resp: tResp(INCOMING_T.crt, K_RYC, []) },
  n: { index: "incoming" as const, keyT: INCOMING_T.t, key: K_N, q: lab("incoming", INCOMING_T.t, K_N), resp: tResp(INCOMING_T.t, K_N, [4]) },
};
const PARTIAL_RXN = tResp(INCOMING_T.crt, K_RXN, [0]);
const EMPTY_CRT = tResp(INCOMING_T.crt, K_RXN, []);
const O2_SPEC: BodySpec = { pointers: [["observed", tg.ext("at", L, C2), null], ["elapsedMs", tg.num(1100, 1), null]] };
const O2 = unhex(bodyHex(O2_SPEC));
const o2 = sha(O2);
const LOC = locationKey(L, "at");
const LOC_O1 = response(LOCATION_KEY_T, POINTER_T, [row(LOC, pointer(null, 0, o1, "observed", tg.ext("at", L, C1)))]);
const LOC_BOTH = response(LOCATION_KEY_T, POINTER_T, [
  row(LOC, pointer(null, 0, o2, "observed", tg.ext("at", L, C2))),
  row(LOC, pointer(null, 0, o1, "observed", tg.ext("at", L, C1))),
]);
const BODY_M = response(REF_KEY_T, HEADER_T, [row(refKey(m), header(m, M_SPEC))]);
const ROW_D = row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)));
const ONLY_D = response(RT, POINTER_T, [ROW_D]);

describe("coverage §8 through public runBasis", () => {
  test("all fifteen published lengths and hashes of §8", () => {
    const table: [string, Uint8Array | string, number, string][] = [
      ["T", T_BODY, 313, "3b0bba3f1abf4d319ffc8266c193021e24e25be30633d4ce174a5936672bff23"],
      ["body T", NINE.body.resp, 251, "1127f5acf5f2ffc1a58042b178d8e610a131c085b70a5b2f6510777afc0f9e7e"],
      ["pointers T", NINE.pointers.resp, 786, "992803ac048beb469628039dc73dcbc850202516e09b3c2636b514f19df6b1f3"],
      ["R", NINE.r.resp, 686, "1ff61b267b0a468efb28880eb99913c3a788fdc4bbe1ac0e167ba03aecf6a64d"],
      ["R and x", NINE.rx.resp, 467, "78c5d607b192f801d78f83a23207db7b14adbea37b550d8077677f6f4cdaa8d2"],
      ["R and None", NINE.rn.resp, 467, "9b0077cc3e056392a0b4cddbc6147e6bc5de4e919d4423040ee1a097b05ebc61"],
      ["R, x and None", NINE.rxn.resp, 362, "0c56f9cfc6398c85d5c2e656230f0f3c5f242b814a61ad2edddbb7d73904c2af"],
      ["R, x and c", NINE.rxc.resp, 248, "7e14c4ae871dc3d7a10554c691639746272d349f77c3ba81b01d7469a377c134"],
      ["R, y and c", NINE.ryc.resp, 126, "d70fd52f899a680e857f219188af5c51cb77a5f82c12ec0152db99b596bb0bf4"],
      ["Entity", NINE.n.resp, 222, "ba76756b8ae8ad032fae46ea5e23e70c41a2d968979a10aace716d6306e6d701"],
      ["R, x and None, partial", PARTIAL_RXN, 244, "b2080d42a5a96d85f8b461ca39d60264bc4d1bb17819c3c13826fe6e845f40f9"],
      ["location O1 only", LOC_O1, 340, "bf22f1086b2d44fed392b9c72602abac5b21a81cbf56f932e60a2392294a4af5"],
      ["location both versions", LOC_BOTH, 563, "3bf4dcda5009ffd5012e0d22cb8bf9a4db9f888b3e85e0a7f4bde2f9db2b853c"],
      ["archive body m", BODY_M, 251, "86ab774c86b0e5ad8a76ca74cba30b444849915c4771414ec098362ae4ee1fc0"],
      ["archive incoming negates n", ONLY_D, 243, "6dcf9a3d34fb7030f4743c15e9eedfe623c62f64cece4f64bb87f79242d50cb2"],
    ];
    for (const [name, item, len, digest] of table) {
      const bytes = typeof item === "string" ? unhex(item) : item;
      assert.deepEqual([bytes.length, sha(bytes)], [len, digest], name);
    }
    assert.equal(o2, "45320c5935381eb58f165f9d7d1e351d70ef561decbf7f0f286f2b0a6b472c4f");
    assert.equal(hex(M), hex(new Uint8Array(readFileSync(new URL("../../vectors/alg2/handoff/m.cbor", import.meta.url)))));
  });

  test("partial R, x and None refuses incomplete; empty beside Entity refuses incomplete, but passes when Entity is probed", () => {
    const kRxn = keys(SCHEMA.crt, [[["context", { kind: "none" }], ["role", { kind: "text", value: "x" }], ["target", refT(a)]]]);
    const kN = keys(SCHEMA.t, [[["target", { kind: "entity", name: unhex(a) }]]]);
    // Partial answer omits position 3 that T itself implies -> incomplete.
    {
      const s = store();
      offerCovered(s, NINE.rxn.q, "01", sha(PARTIAL_RXN), PARTIAL_RXN, [T_BODY]);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "incoming", keyT: INCOMING_T.crt, keys: kRxn, slot: [0] },
      ]);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.reason, "incomplete");
    }
    // Empty answer alone passes, even with unused candidate T.
    {
      const s = store();
      offerCovered(s, NINE.rxn.q, "01", sha(EMPTY_CRT), EMPTY_CRT, [T_BODY]);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "incoming", keyT: INCOMING_T.crt, keys: kRxn, slot: [0] },
      ]);
      assert.ok(r.ok);
    }
    // Empty answer beside strict Entity answer exposes T -> incomplete; beside probe Entity -> passes.
    for (const mode of ["read", "probe"] as const) {
      const s = store();
      offerCovered(s, NINE.rxn.q, "01", sha(EMPTY_CRT), EMPTY_CRT, [T_BODY]);
      offerCovered(s, NINE.n.q, "01", sha(NINE.n.resp), NINE.n.resp, [T_BODY]);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "incoming", keyT: INCOMING_T.crt, keys: kRxn, slot: [0] },
        { mode, index: "incoming", keyT: INCOMING_T.t, keys: kN, slot: [0] },
      ]);
      assert.equal(r.ok, mode === "probe");
      if (!r.ok) assert.equal(r.reason, "incomplete");
    }
  });

  test("all ten Target variants in incoming: each matching question needs its row; every one-field change matches nothing", () => {
    const TWO60 = 1n << 60n;
    const BIG = (1n << 64n) + 5n;
    const right: readonly [hex: string, val: Target][] = [
      [tg.bool(true), { kind: "bool", value: true }],
      [tg.num(TWO60 + 1n, TWO60), { kind: "number", numerator: TWO60 + 1n, denominator: TWO60 }],
      [tg.text("\uFEFFt"), { kind: "text", value: "\uFEFFt" }],
      [tg.bytes("a/b", "01"), { kind: "bytes", media: "a/b", contents: unhex("01") }],
      [tg.time(5), { kind: "time", microseconds: 5n }],
      [tg.entity(a), { kind: "entity", name: unhex(a) }],
      [tg.ref(a), { kind: "ref", address: unhex(a) }],
      [tg.key(a), { kind: "key", key: unhex(a) }],
      [tg.ext("s", "l", "v"), { kind: "external", scheme: "s", locator: "l", version: "v" }],
      [tg.occ(a, BIG), { kind: "occurrence", address: unhex(a), position: BIG }],
    ];
    const bomBytes = Buffer.from("\uFEFFt", "utf8");
    const shortA = unhex(a).subarray(0, 31);
    const wrong: readonly [hex: string, val: Target][] = [
      [tg.bool(false), { kind: "bool", value: false }],
      [tg.num(TWO60 + 3n, TWO60), { kind: "number", numerator: TWO60 + 3n, denominator: TWO60 }],
      [tg.num(1, 1), { kind: "number", numerator: 1n, denominator: 1n }],
      [tg.text("t"), { kind: "text", value: "t" }],
      [tg.text("\uFEFFu"), { kind: "text", value: "\uFEFFu" }],
      [tg.bytes("text/plain", hex(bomBytes)), { kind: "bytes", media: "text/plain", contents: new Uint8Array(bomBytes) }],
      [tg.bytes("a/c", "01"), { kind: "bytes", media: "a/c", contents: unhex("01") }],
      [tg.bytes("a/b", "02"), { kind: "bytes", media: "a/b", contents: unhex("02") }],
      [tg.bytes("a/b", ""), { kind: "bytes", media: "a/b", contents: new Uint8Array(0) }],
      [tg.time(6), { kind: "time", microseconds: 6n }],
      [tg.num(5, 1), { kind: "number", numerator: 5n, denominator: 1n }],
      [tg.entity(b), { kind: "entity", name: unhex(b) }],
      [tg.ref(b), { kind: "ref", address: unhex(b) }],
      [tg.key(b), { kind: "key", key: unhex(b) }],
      [tg.entity(hex(shortA)), { kind: "entity", name: shortA }],
      [tg.ext("s", "l", "w"), { kind: "external", scheme: "s", locator: "l", version: "w" }],
      [tg.ext("t", "l", "v"), { kind: "external", scheme: "t", locator: "l", version: "v" }],
      [tg.ext("s", "m", "v"), { kind: "external", scheme: "s", locator: "m", version: "v" }],
      [tg.ext("s", "l", ""), { kind: "external", scheme: "s", locator: "l", version: "" }],
      [tg.occ(a, BIG + 1n), { kind: "occurrence", address: unhex(a), position: BIG + 1n }],
      [tg.occ(a, 5), { kind: "occurrence", address: unhex(a), position: 5n }],
      [tg.occ(b, BIG), { kind: "occurrence", address: unhex(b), position: BIG }],
    ];
    const W_SPEC: BodySpec = { pointers: right.map(([t]) => ["v", t, null] as const) };
    const W_BODY = unhex(bodyHex(W_SPEC));
    const wRef = sha(W_BODY);
    const wPtr = (i: number) => pointer(null, i, wRef, "v", right[i]![0]);
    const kw = keys(SCHEMA.ref, [refK(wRef)]);
    const qPtrW = lab("pointers", REF_KEY_T, refKey(wRef));
    const respPtrW = response(REF_KEY_T, POINTER_T, right.map((_, i) => row(refKey(wRef), wPtr(i))));

    const offerIncoming = (s: Store, tHex: string, rows: string[], cands: Uint8Array[]) => {
      const k = incomingKey({ target: tHex });
      const resp = response(INCOMING_T.t, POINTER_T, rows);
      offerCovered(s, lab("incoming", INCOMING_T.t, k), "01", sha(resp), resp, cands);
    };

    // Each nonmatching target asked alone beside pointers(W) passes with an empty response.
    for (const [i, [tHex, tVal]] of wrong.entries()) {
      const s = store();
      offerCovered(s, qPtrW, "01", sha(respPtrW), respPtrW, [W_BODY]);
      offerIncoming(s, tHex, [], []);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "pointers", keyT: REF_KEY_T, keys: kw, slot: [0] },
        { mode: "read", index: "incoming", keyT: INCOMING_T.t, keys: keys(SCHEMA.t, [[["target", tVal]]]), slot: [0] },
      ]);
      assert.ok(r.ok, `nonmatching target ${i}`);
    }

    // All ten matching questions (with their rows) and all 22 nonmatching questions (empty) together pass.
    {
      const s = store();
      offerCovered(s, qPtrW, "01", sha(respPtrW), respPtrW, [W_BODY]);
      for (const [i, [tHex]] of right.entries()) {
        offerIncoming(s, tHex, [row(incomingKey({ target: tHex }), wPtr(i))], [W_BODY]);
      }
      for (const [tHex] of wrong) offerIncoming(s, tHex, [], []);
      const allKeys = keys(SCHEMA.t, [...right, ...wrong].map(([, v]): ValueInput => [["target", v]]));
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "pointers", keyT: REF_KEY_T, keys: kw, slot: [0] },
        { mode: "read", index: "incoming", keyT: INCOMING_T.t, keys: allKeys, slot: [0] },
      ]);
      assert.ok(r.ok, "combined 10 matching + 22 nonmatching");
    }

    // Each of the ten variants refuses incomplete when its incoming answer is empty beside pointers(W).
    for (const [i, [tHex, tVal]] of right.entries()) {
      const s = store();
      offerCovered(s, qPtrW, "01", sha(respPtrW), respPtrW, [W_BODY]);
      offerIncoming(s, tHex, [], []);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "pointers", keyT: REF_KEY_T, keys: kw, slot: [0] },
        { mode: "read", index: "incoming", keyT: INCOMING_T.t, keys: keys(SCHEMA.t, [[["target", tVal]]]), slot: [0] },
      ]);
      assert.equal(r.ok, false, `variant ${i}`);
      if (!r.ok) assert.equal(r.reason, "incomplete", `variant ${i}`);
    }
  });

  test("role and context in incoming: ('ab','c') and ('a','bc') stay distinct; omitted, None and Some stay distinct", () => {
    const V_SPEC: BodySpec = { pointers: [["ab", R_T, "c"]] };
    const V2 = unhex(bodyHex(V_SPEC));
    const v2 = sha(V2);
    const only = pointer("c", 0, v2, "ab", R_T);
    const kv = keys(SCHEMA.ref, [refK(v2)]);
    const qPtrV = lab("pointers", REF_KEY_T, refKey(v2));
    const respPtrV = response(REF_KEY_T, POINTER_T, [row(refKey(v2), only)]);
    const runOne = (k: { context?: string | null; role?: string }, hit: boolean) => {
      const s = store();
      offerCovered(s, qPtrV, "01", sha(respPtrV), respPtrV, [V2]);
      const keyHex = incomingKey({ ...k, target: R_T });
      const keyT = k.context === undefined ? (k.role === undefined ? INCOMING_T.t : INCOMING_T.rt) : k.role === undefined ? INCOMING_T.ct : INCOMING_T.crt;
      const schema = k.context === undefined ? (k.role === undefined ? SCHEMA.t : SCHEMA.rt) : k.role === undefined ? SCHEMA.ct : SCHEMA.crt;
      const fields: [string, ValueInput][] = [];
      if (k.context !== undefined) fields.push(["context", k.context === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: k.context } }]);
      if (k.role !== undefined) fields.push(["role", { kind: "text", value: k.role }]);
      fields.push(["target", refT(a)]);
      const resp = response(keyT, POINTER_T, hit ? [row(keyHex, only)] : []);
      offerCovered(s, lab("incoming", keyT, keyHex), "01", sha(resp), resp, hit ? [V2] : []);
      return runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "pointers", keyT: REF_KEY_T, keys: kv, slot: [0] },
        { mode: "read", index: "incoming", keyT, keys: keys(schema, [fields]), slot: [0] },
      ]);
    };
    for (const k of [{ role: "a", context: "bc" }, { role: "a" }, { context: "bc" }, { context: null }, { role: "ab", context: null }, { role: "a", context: "c" }]) {
      assert.ok(runOne(k, false).ok, JSON.stringify(k));
    }
    for (const k of [{ role: "ab", context: "c" }, { role: "ab" }, { context: "c" }, {}]) {
      const miss = runOne(k, false);
      assert.equal(miss.ok, false, JSON.stringify(k));
      if (!miss.ok) assert.equal(miss.reason, "incomplete", JSON.stringify(k));
      assert.ok(runOne(k, true).ok, JSON.stringify(k));
    }
  });
});

// ---------- Coverage §§9–11: probe reports, strict unions, two stores and cutoffs ----------

const W_KEYS = keySet(RT, [neg(mb), neg(ma), neg(n)]);
const W_ALL: Rep[] = [
  ["A", "complete", neg(mb), 1], ["A", "complete", neg(ma), 1], ["A", "complete", neg(n), 1],
  ["M", "complete", neg(mb), 1], ["M", "complete", neg(ma), 1], ["M", "complete", neg(n), 1],
];
const W_17: Rep[] = [
  ["A", "complete", neg(mb), 1], ["A", "complete", neg(ma), 1], ["A", "unavailable", neg(n), 1],
  ["M", "complete", neg(mb), 1], ["M", "complete", neg(ma), 1], ["M", "complete", neg(n), 1],
];
const W_1612: Rep[] = [
  ["A", "complete", neg(ma), 1], ["A", "complete", neg(n), 1], ["A", "unavailable", neg(mb), 1],
  ["M", "complete", neg(mb), 1], ["M", "complete", neg(n), 1], ["M", "unavailable", neg(ma), 1],
];
const KA = refKey(a);
const PR = (r: string, proof: string, signer: string) => row(refKey(r), proofRow(proof, r, signer));
const Q_AT_B = response(REF_KEY_T, PROOF_T, [PR(b, Q, K)]);
const C_P = response(REF_KEY_T, PROOF_T, [PR(a, C, J), PR(a, P, K)]);
const C_P2 = response(REF_KEY_T, PROOF_T, [PR(a, C, J), PR(a, P2, K)]);
const FOUR_PROOFS = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K), PR(a, P2, K)]);
const N_AND_D = response(RT, POINTER_T, [ROW_N, ROW_D]);

const qW = (c: "M" | "A", t: string, rev = c === "M" ? "02" : "01", at: bigint | null = null,
  cutoffs: readonly (readonly [number, number, boolean])[] = []) =>
  qHex(c === "M" ? "4d" : "41", rev, "01", at, "incoming", RT, neg(t), cutoffs);
const qSix = (i: number) => qW(SIX[i]!.c, SIX[i]!.t);
const answerSix = (i: number) => (i === 13 ? ONLY_N : NEG_EMPTY);
const ORDER_MA = [13, 16, 12, 15, 14, 17];
const ORDER_AM = [16, 13, 15, 12, 17, 14];
const KEYS_W = () => keys(SCHEMA.rt, [negK(n), negK(mb), negK(ma)]);

function offerWithdraw(s: Store, i: number) {
  const q = qSix(i);
  const st = stipulated(q, answerSix(i));
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  offer(s, q, { o: fo, z: fz, pin: st.pin }, answerSix(i), i === 13 ? [N] : [],
    { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}

describe("coverage §§9–11 through public runBasis", () => {
  test("all published §9, §10 and §11 lengths and hashes", () => {
    const table: [string, string, number, string][] = [
      // §9
      ["Three keys", W_KEYS, 186, "35b909a17fe9482fbfb36e3ace2b1836ea6f82728b4b7657f57474f4ba3a827d"],
      ["§9 Withdraw", relation(RT, W_ALL), 527, "5a734771b34589d369461abcbb85c2c01738fd84a97857ab2fd79109d4fc4aae"],
      ["§9 17 unavailable", relation(RT, W_17), 530, "09015060853e7ab8358df625e2b6f63044223253ac2b251f5f25427761b69b7e"],
      ["§9 16 and 12 unavailable", relation(RT, W_1612), 533, "882855231e7c1a895e84bb7c637da815045d5e04ad83e310612cf7be200fd1d4"],
      ["§9 No incoming keys", relation(RT, []), 101, "34a1b5996a82432397adb797c588c7ca524317a454c4f7ce79abe334e31aa99d"],
      ["§9 A alone at n, complete", relation(RT, [["A", "complete", neg(n), 1]]), 172, "1886caf1bf54925502b6fa26f1b4c61acd987cb2654672fa4618a47198231b3a"],
      ["§9 A alone at n, unavailable", relation(RT, [["A", "unavailable", neg(n), 1]]), 175, "03f04fe77e098808a0995dbafe52fa3dfc5da0f9e202fa0ba40e95d1c833b353"],
      ["§9 L unavailable", relation(REF_KEY_T, [["L", "unavailable", KA, 2]]), 149, "fb4a75af32ef7d200c1be85bfb8e4ad5e0629fb25d2ca3526eeeb20665de99e0"],
      ["§9 L complete", relation(REF_KEY_T, [["L", "complete", KA, 2]]), 146, "a3434f26943cdf9825d23f43ad1c441177ba50fe1a87aa818c03c981bf4861e2"],
      ["§9 Mirror and L, different dispositions", relation(REF_KEY_T, [["L", "complete", KA, 2], ["Mirror", "unavailable", KA, 2]]), 209, "1361d02bda45b322190e6545f6e36ae7184056052814b7e8d47d1ca1378ad9ed"],
      ["§9 Review and Archive", relation(REF_KEY_T, [["Archive", "complete", KA, 0], ["Review", "complete", KA, 1]]), 234, "91a080b8184e0a46f346c1517be17e6f2c1a7282daf69a108eaaa14fd617ec6f"],
      ["§9 No batch key", relation(ALL_KEY_T, []), 85, "e940e8b0fb3634dd4bd3be8ead2cc952a17cdf7ac016f1c3c2c7fea4ff586a4d"],
      ["§9 One batch key", relation(ALL_KEY_T, [["L", "complete", ar(), 2]]), 106, "b360d74a5a5cea73f8f8f8cca4d46483de7754aec81fbd618f1312344510eaa0"],
      // §10
      ["§10 Restore and Copy", N_AND_D, 372, "2db2063f2b822a2f0c56b920e43085f218e9a300c8efcd2b26257ce971024e18"],
      ["§10 Keys projected at Restore", keySet(RT, [neg(mb), neg(n)]), 141, "34b1811e652341464b5672fc0c75104594db41467da5d466bf46f21cbbdbc5ac"],
      ["§10 Q at B", Q_AT_B, 374, "27b2e99db09b8cf809ba72152c084f5654719224ce8a8028dbde34340aaaddbd"],
      ["§10 C, P at A", C_P, 666, "79d9bbcf90aba56b5562b5d5d165629c06e6a85c97fd7601315ef74d5301e6e7"],
      ["§10 C, P2 at A", C_P2, 666, "3c093df58f5b7c27d3f78c2a7cf26ffa6a0ec963975207ac3685401093f486e9"],
      ["§10 Keys projected from four proofs", keySet(REF_KEY_T, [refKey(b), refKey(a)]), 111, "183e2a1920047d36dbfc3ed0195d2b077de3b554a40899a9f9559bb8a59bc866"],
      ["§10 Incoming at N and R from T", response(INCOMING_T.t, POINTER_T, [
        row(K_N, tPtr(4)),
        ...[0, 2, 3, 1, 5].map((i) => row(K_R, tPtr(i))),
      ]), 801, "9fbe25fd961fd066ed6c686c54f4d104054b5b17eb7a2bc846e00de2bdcbaa07"],
      // §11
      ["§11 M, A Questions", ORDER_MA.map(qSix).join(""), 678, "c95f12b6d5e0e41315d944410f95bfcaeb8e2bbf4f42c044bc1fdfadd96e6a03"],
      ["§11 M, A Pins", ORDER_MA.map((i) => stipulated(qSix(i), answerSix(i)).pin).join(""), 192, "29d52f5e90daa9ad08e589e3824c9ddfd9bb776c309dcfcbb9a046eaa22174f1"],
      ["§11 M, A Evidence", ORDER_MA.map((i) => { const s = stipulated(qSix(i), answerSix(i)); return s.pin + sha(s.z); }).join(""), 384, "50c0ceb8e73af518906d3bce707d3565005c1c0c63eba39cc40d6dc6b670e76f"],
      ["§11 A, M Questions", ORDER_AM.map(qSix).join(""), 678, "20627e2f49d5097a70b1024f4bea168321499a764a822eaeea6449aed09c18a1"],
      ["§11 A, M Pins", ORDER_AM.map((i) => stipulated(qSix(i), answerSix(i)).pin).join(""), 192, "f34d41361899abb019f6cf4813e2977bebc5ef0fce717eb668fc1d06e5d5e944"],
      ["§11 A, M Evidence", ORDER_AM.map((i) => { const s = stipulated(qSix(i), answerSix(i)); return s.pin + sha(s.z); }).join(""), 384, "4956e8b056170c267ef0130c07ec0c13f058abc9f65bf400647d78ad322e3eae"],
      ["§11 Restore A", [mb, ma, n].map((t) => qW("A", t, "02")).join(""), 339, "bcec8560dbcfc62e072dabdcf6b42960ed77d319f0dddcd581c5de321698f416"],
      ["§11 M q", qW("M", mb, "02", 0n), 113, "17af16cfdf2b6b16464b66880f326008c66922577a4fae1f1c6f466cc692854c"],
      ["§11 M Obs", hex(stipulated(qW("M", mb, "02", 0n), ONLY_N).o), 302, "596664b47508be77ed3e5b098d916b97af5a115d53223464165299fdc8200818"],
      ["§11 Timed false q", qW("M", mb, "02", 0n, [[1, 0, false]]), 117, "9c5f273ecb29fee4bbfb05fef153ee059e6699bc2205a70897791929cb8db37c"],
      ["§11 Timed false Obs", hex(stipulated(qW("M", mb, "02", 0n, [[1, 0, false]]), NEG_EMPTY).o), 306, "614b0b7a7c09aa958c8700fc00d9d49f5ace25156900ed54b2bbd826aa904990"],
      ["§11 Timed true q", qW("M", mb, "02", 0n, [[1, 0, true]]), 117, "bcc4cfdc10f1153d9014c7bbe7d94ed33770d3c545153785e48b01b22fd2c46c"],
      ["§11 Timed true Obs", hex(stipulated(qW("M", mb, "02", 0n, [[1, 0, true]]), ONLY_N).o), 306, "7072e42a5733277b8a77f73f3fbd672190227c4d7eaf277129f383ece009bbc4"],
    ];
    for (const [name, h, octets, digest] of table) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });

  test("Withdraw probe and strict read in both slot orders produce §9 and §10 bytes and §11 callback orders", () => {
    for (const order of ["MA", "AM"] as const) {
      const ORDER = order === "MA" ? ORDER_MA : ORDER_AM;
      const log: Call[] = [];
      const sM = store();
      const sA = store();
      for (const i of [12, 13, 14]) offerWithdraw(sM, i);
      for (const i of [15, 16, 17]) offerWithdraw(sA, i);
      const cols = order === "MA"
        ? [colOf("M", coords("4d", "02"), sM, log), colOf("A", coords("41", "01"), sA, log)]
        : [colOf("A", coords("41", "01"), sA, log), colOf("M", coords("4d", "02"), sM, log)];
      const probe = runPublicSteps(null, cols, [{ mode: "probe", index: "incoming", keyT: RT, keys: KEYS_W(), slot: [0, 1] }]);
      assert.ok(probe.ok);
      assert.equal(bytesOf(probe.values[0]!), clean(relation(RT, W_ALL)));
      assert.equal(calls(log, "pins").map((c) => c.arg).join(""), clean(ORDER.map(qSix).join("")));
      assert.equal(calls(log, "answer").length, 0);
      if (order === "MA") {
        assert.deepEqual(Array.from({ length: 6 }, (_, r) => calculationProbeReport(probe.calculation, 0, r).use), [1, 3, 5, 0, 2, 4]);
      }

      const log2: Call[] = [];
      const cols2 = order === "MA"
        ? [colOf("M", coords("4d", "02"), sM, log2), colOf("A", coords("41", "01"), sA, log2)]
        : [colOf("A", coords("41", "01"), sA, log2), colOf("M", coords("4d", "02"), sM, log2)];
      const read = runPublicSteps(null, cols2, [{ mode: "read", index: "incoming", keyT: RT, keys: KEYS_W(), slot: [0, 1] }]);
      assert.ok(read.ok);
      assert.equal(bytesOf(read.values[0]!), clean(ONLY_N));
      assert.deepEqual(calculationRange(read.calculation, 0, 0), { start: 0, end: 1 });
      assert.deepEqual(calculationContributors(read.calculation, 0, 0), [{ use: order === "MA" ? 0 : 1, row: 0 }]);
    }
  });

  test("§9 unavailable probe reports and §10 multi-proof union keep exact links and deduplicate", () => {
    // §9: 16 and 12 unavailable
    {
      const sM = store();
      const sA = store();
      for (const i of [13, 14]) offerWithdraw(sM, i);
      for (const i of [15, 17]) offerWithdraw(sA, i);
      offerCovered(sM, qSix(12), "01", null, null);
      offerCovered(sA, qSix(16), "01", null, null);
      const r = runPublicSteps(null, [colOf("M", coords("4d", "02"), sM), colOf("A", coords("41", "01"), sA)], [
        { mode: "probe", index: "incoming", keyT: RT, keys: KEYS_W(), slot: [0, 1] },
      ]);
      assert.ok(r.ok);
      assert.equal(bytesOf(r.values[0]!), clean(relation(RT, W_1612)));
    }
    // §10: four proofs union across two stores (C+P at A in S0, C+P2 at A in S1; Q at B in S0, empty at B in S1)
    {
      const s0 = store();
      const s1 = store();
      const c0 = coords("53", "01", "01");
      const c1 = coords("54", "01", "01");
      const PROOF_EMPTY = response(REF_KEY_T, PROOF_T, []);
      offerCovered(s0, qHex("53", "01", "01", null, "proof", REF_KEY_T, refKey(b)), "01", sha(Q_AT_B), Q_AT_B, [B, unhex(Q)]);
      offerCovered(s1, qHex("54", "01", "01", null, "proof", REF_KEY_T, refKey(b)), "01", sha(PROOF_EMPTY), PROOF_EMPTY, []);
      offerCovered(s0, qHex("53", "01", "01", null, "proof", REF_KEY_T, refKey(a)), "01", sha(C_P), C_P, [A, unhex(C), unhex(P)]);
      offerCovered(s1, qHex("54", "01", "01", null, "proof", REF_KEY_T, refKey(a)), "01", sha(C_P2), C_P2, [A, unhex(C), unhex(P2)]);
      const k = keys(SCHEMA.ref, [refK(b), refK(a)]);
      const r = runPublicSteps(null, [colOf("S0", c0, s0), colOf("S1", c1, s1)], [
        { mode: "read", index: "proof", keyT: REF_KEY_T, keys: k, slot: [0, 1] },
      ]);
      assert.ok(r.ok);
      assert.equal(bytesOf(r.values[0]!), clean(FOUR_PROOFS));
      // C appears in both stores (uses 2 and 3, row 0 each) and merges into one union row with two contributors.
      assert.deepEqual(calculationContributors(r.calculation, 0, 1), [{ use: 2, row: 0 }, { use: 3, row: 0 }]);
    }
    // §11: one clock Time(0), authored-time cutoff includeUntimed false vs true
    {
      const qM = qW("M", mb, "02", 0n);
      const qFalse = qW("M", mb, "02", 0n, [[1, 0, false]]);
      const qTrue = qW("M", mb, "02", 0n, [[1, 0, true]]);
      const s = store();
      offer(s, qM, stipulated(qM, ONLY_N), ONLY_N, [N]);
      offer(s, qFalse, stipulated(qFalse, NEG_EMPTY), NEG_EMPTY, []);
      offer(s, qTrue, stipulated(qTrue, ONLY_N), ONLY_N, [N]);
      const cols: PublicColumn[] = [
        colOf("M", coords("4d", "02"), s),
        colOf("TimedF", { ...coords("4d", "02"), cutoffs: [[1, 0n, false]] }, s, [], 2),
        colOf("TimedT", { ...coords("4d", "02"), cutoffs: [[1, 0n, true]] }, s, [], 3),
      ];
      const kb = keys(SCHEMA.rt, [negK(mb)]);
      const r = runPublicSteps(0n, cols, [
        { mode: "read", index: "incoming", keyT: RT, keys: kb, slot: [0] },
        { mode: "read", index: "incoming", keyT: RT, keys: kb, slot: [1] },
        { mode: "read", index: "incoming", keyT: RT, keys: kb, slot: [2] },
      ]);
      assert.ok(r.ok);
      assert.deepEqual(r.values.map(bytesOf), [clean(ONLY_N), clean(NEG_EMPTY), clean(ONLY_N)]);
    }
  });
});

// ---------- Coverage §12: reuse across steps ----------

const MR = wrap(K, COVERAGE, receipt(QD, "02", sha(E_BODY)));
const MO = wrap(J, OBSERVATION, observation(QD, K, "32", [sha(MR)]));
const P_EMPTY = response(REF_KEY_T, POINTER_T, []);
const LR = wrap(K, COVERAGE, receipt(QV, "02", sha(P_EMPTY)));
const LO = wrap(J, OBSERVATION, observation(QV, K, "33", [sha(LR)]));

describe("coverage §12 through public runBasis", () => {
  test("published Mirror and L bodies; reuse asks pins once; later omission fails incomplete", () => {
    assert.deepEqual([MO.length, sha(MO)], [278, "6d91e2a6cf30e921b093ec7a682b112b0d0103d67da1347e4c4e2a9ca70860e0"]);
    assert.deepEqual([LR.length, sha(LR)], [243, "527802e490d188eb6139213dd0bffb725b8d7c6f8bb91f9fc4f87f3911c16425"]);
    assert.deepEqual([LO.length, sha(LO)], [282, "92c056017c338bad962965b44484f9efc2187249c2459d73f78becc526b349c7"]);
    const ka = keys(SCHEMA.ref, [refK(a)]);
    // Probe then strict on the same question reuses the coverage pin (1 pins call, 1 answer call).
    {
      const log: Call[] = [];
      const s = store();
      offer(s, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A]);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s, log)], [
        { mode: "probe", index: "body", keyT: REF_KEY_T, keys: ka, slot: [0] },
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [0] },
      ]);
      assert.ok(r.ok);
      assert.equal(calls(log, "pins").length, 1);
      assert.equal(calls(log, "answer").length, 1);
      assert.equal(bytesOf(r.values[1]!), clean(H_BODY));
    }
    // Step 0 gets body(a) = H (witnessing A); step 1 gets empty pointers(a) on the same inventory -> incomplete!
    {
      const s = store();
      offer(s, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A]);
      offer(s, QV, { o: LO, z: LR, pin: sha(LO) }, P_EMPTY, []);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, s)], [
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [0] },
        { mode: "read", index: "pointers", keyT: REF_KEY_T, keys: ka, slot: [0] },
      ]);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.reason, "incomplete");
    }
    // Step 0 gets empty body(a) on Mirror (MO/MR), step 1 gets H on L at the same (source, revision, boundary) -> incomplete!
    {
      const sL = store();
      const sM = store();
      offer(sL, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A]);
      offer(sM, QD, { o: MO, z: MR, pin: sha(MO) }, E_BODY, []);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, sL), colOf("Mirror", D_COORDS, sM, [], 2)], [
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [1] },
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [0] },
      ]);
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.reason, "incomplete");
    }
    // With Mirror at a distinct boundary (51), the two scopes are independent -> passes!
    {
      const sL = store();
      const sM = store();
      const qM = qHex("53", "01", "51", null, "body", REF_KEY_T, refKey(a));
      offer(sL, QD, { o: O_OBS, z: C_REC, pin: sha(O_OBS) }, H_BODY, [A]);
      offerCovered(sM, qM, "02", sha(E_BODY), E_BODY, []);
      const r = runPublicSteps(null, [colOf("L", D_COORDS, sL), colOf("Mirror", coords("53", "01", "51"), sM, [], 2)], [
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [1] },
        { mode: "read", index: "body", keyT: REF_KEY_T, keys: ka, slot: [0] },
      ]);
      assert.ok(r.ok);
      assert.deepEqual(r.values.map(bytesOf), [clean(E_BODY), clean(H_BODY)]);
    }
  });
});
