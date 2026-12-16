// Slice 3.18 (docs/alg2/3-18-coverage.md): coverage for one pinned question
// (spec/alg2/06-receipts.md §§2–4, 04 §§3–4, 01 §4, 02 §4, 03 §§3–5, 05 §3).
//
// Expected bodies, Refs and proofs come from vectors/alg2/receipts.md §§1–6, coverage.md §1 and
// the withdrawal file of handoff.md §4, or are assembled here by a hand encoder written from
// 02 §1 and 06 §§1–2 and a hand signer written from 02 §3 and 03 §§1–2 over node:crypto. Neither
// shares code with the witness. Every published length, Ref and proof hash is checked against the
// hand bytes before the witness sees them. Each decision below was derived by hand from 06 §4 and
// 04 §§3–4 before running the witness; the derivation is in the comment or the table beside it.

import assert from "node:assert/strict";
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { Point } from "@noble/ed25519";
import {
  type Candidates,
  Coverage,
  CoverageWork,
  decideCoverage,
  inspectCoverage,
  isCoverage,
  type Lookup,
  MAX_CANDIDATE_OCTETS,
  MAX_CANDIDATES,
  MAX_FOLLOWED,
  MAX_ROSTER,
  type RosterEntry,
} from "../src/coverage.ts";
import { run as traverse } from "../src/internal/coverage.ts";
import { EvidenceWork } from "../src/evidence.ts";
import { verifyProof } from "../src/proof.ts";
import { decodeRequest, type Request, RequestWork } from "../src/request.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";

// ---------------------------------------------------------------------------------------------
/**
 * A private test seam for symbolic collisions (docs/alg2/3-18-coverage.md, evidence 3), like the
 * file index. It runs the same resolution and traversal, but each accepted candidate is filed at
 * label(its recomputed Ref) instead of being checked against the demanded Ref. SHA-256 still
 * computes every Ref and every proof is still checked against the real Ref. It returns only the
 * name of the outcome: no Coverage, no evidence and nothing a caller could present as checked.
 */
function symbolicOutcome(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  label: (ref: Uint8Array) => Uint8Array,
  meter: CoverageWork = new CoverageWork(),
): "complete" | "unavailable" | "incomplete" | "identity-conflict" {
  if (typeof label !== "function") throw new TypeError("the label must be a function");
  const outcome = traverse(request, roster, lookup, meter, (ref) => {
    const symbol: unknown = label(new Uint8Array(ref));
    if (!(symbol instanceof Uint8Array) || symbol.length !== 32) throw new TypeError("a label must be 32 octets");
    return new Uint8Array(symbol as Uint8Array);
  });
  return outcome.kind === "decided" ? outcome.state.disposition : outcome.kind;
}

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

const COVERAGE = "rhizomatic.coverage";
const OBSERVATION = "rhizomatic.observation";
const CBOR = "application/cbor";

/** The 02 assertion around one Bytes pointer (06 §2), optionally with an extra pointer. */
function wrap(author: string, role: string, inner: string, extra?: string): Uint8Array {
  const pointer = ar(tx(role), ar("03", tx(CBOR), bs(inner)), NULL);
  return unhex(
    ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(author), NULL, NULL, NULL,
      extra === undefined ? ar(pointer) : ar(pointer, extra)),
  );
}
const receipt = (q: string, qual: string, answer: string | null) => ar(q, qual, answer === null ? NULL : bs(answer));
const observation = (q: string, k: string, token: string, members: string[]) =>
  ar(q, bs(k), bs(token), ar(...members.map(bs)));

// ---------------------------------------------------------------------------------------------
// A hand signer (02 §3, 03 §§1–2) over node:crypto Ed25519.

/** The RFC 8032 §7.1 test seeds: test 1 is K, test 2 is J. Published test identities only. */
const SEED_K = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const SEED_J = "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb";
const K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";

const privateKey = (seed: string) =>
  createPrivateKey({ key: Buffer.from(`302e020100300506032b657004220420${seed}`, "hex"), format: "der", type: "pkcs8" });
const publicKey = (key: string) =>
  createPublicKey({ key: Buffer.from(`302a300506032b6570032100${key}`, "hex"), format: "der", type: "spki" });
const message = (key: string, ref: string) =>
  unhex(ar(tx("rhizomatic.proof"), "02", tx("preview.1"), bs(key), bs(ref)));
const proofOf = (key: string, ref: string, signature: string) =>
  unhex(ar(tx("rhizomatic.signature"), "02", tx("preview.1"), bs(key), bs(ref), bs(signature)));

/** The deterministic proof by the seed's key over the body. */
function signBy(seed: string, body: Uint8Array): Uint8Array {
  const key = seed === SEED_K ? K : J;
  const ref = sha(body);
  const signature = sign(null, message(key, ref), privateKey(seed));
  return proofOf(key, ref, hex(signature));
}
const ownerOf = (body: Uint8Array) => hex(body.subarray(35, 67)); // the claimed author's payload
const author = (body: Uint8Array) => signBy(ownerOf(body) === K ? SEED_K : SEED_J, body);
const cosign = (body: Uint8Array) => signBy(ownerOf(body) === K ? SEED_J : SEED_K, body);

/** Another valid signature by K, with a nonce other than RFC 8032's, from the curve equation. */
function altSignK(body: Uint8Array, nonce: bigint): Uint8Array {
  const L = (1n << 252n) + 27742317777372353535851937790883648493n;
  const le = (b: Uint8Array) => b.reduceRight((n, x) => (n << 8n) | BigInt(x), 0n);
  const h = createHash("sha512").update(unhex(SEED_K)).digest();
  const a = Uint8Array.from(h.subarray(0, 32));
  a[0]! &= 248;
  a[31]! &= 127;
  a[31]! |= 64;
  const R = Point.BASE.multiply(nonce).toBytes();
  const ref = sha(body);
  const M = message(K, ref);
  const k = le(createHash("sha512").update(R).update(unhex(K)).update(M).digest()) % L;
  const S = (nonce + k * le(a)) % L;
  const sBytes = new Uint8Array(32);
  for (let i = 0, s = S; i < 32; i += 1, s >>= 8n) sBytes[i] = Number(s & 0xffn);
  const signature = hex(R) + hex(sBytes);
  assert.ok(verify(null, M, publicKey(K), unhex(signature)), "the hand signature verifies");
  return proofOf(K, ref, signature);
}

// ---------------------------------------------------------------------------------------------
// Fixtures: receipts §§1–2 and §§5–6

const A_REF = "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655";
const N_REF = "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a";
const qHand = (source: string, revision: string, boundary: string, at: string, index: string, key: string) =>
  ar(tx("rhizomatic.request"), "02", tx("preview.1"), bs(source), bs(revision), bs(boundary), "80", at, tx(index), key);

// §1: body at A. H and E from typed-bytes §3.
const BODY_KEY = clean(`82 82 0e 81 82 63 726566 06 81 5820 ${A_REF}`);
const Q1 = qHand("53", "01", "50", NULL, "body", BODY_KEY);
const H = "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d";
const E = "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948";

// §4–§5: A's question about incoming negates at n, M's variant, and D.
const NEGATES_KEY = clean(`82 82 0e 82 82 64 726f6c65 02 82 66 746172676574 0a
  82 67 6e656761746573 82 06 5820 ${N_REF}`);
const QA = qHand("41", "01", "01", NULL, "incoming", NEGATES_KEY);
const QM = qHand("4d", "02", "01", NULL, "incoming", NEGATES_KEY);
const D = "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768";
const ZERO32 = "00".repeat(32);

// §5
const Z = wrap(K, COVERAGE, receipt(QA, "01", D));
const z = sha(Z);
const W = wrap(K, COVERAGE, receipt(QA, "01", null));
const w = sha(W);
const P = wrap(J, OBSERVATION, observation(QA, K, "01", [z]));
const T = wrap(J, OBSERVATION, observation(QA, K, "02", [w]));
const S2 = wrap(J, OBSERVATION, observation(QA, K, "03", []));
const BOTH = wrap(J, OBSERVATION, observation(QA, K, "04", [w, z]));
const SELF = wrap(K, OBSERVATION, observation(QA, K, "05", [z]));
const ZM = wrap(K, COVERAGE, receipt(QM, "01", D));
const P_M = wrap(J, OBSERVATION, observation(QA, K, "01", [sha(ZM)]));

// §6
const ZJ = wrap(J, COVERAGE, receipt(QA, "01", D));
const WJ = wrap(J, COVERAGE, receipt(QA, "01", null));
const QJ = wrap(J, COVERAGE, receipt(QA, "02", D));
const DJ = wrap(J, COVERAGE, receipt(QA, "01", ZERO32));
const SJ = wrap(K, OBSERVATION, observation(QA, J, "11", []));
const PJ = wrap(K, OBSERVATION, observation(QA, J, "12", [sha(ZJ)]));
const TJ = wrap(K, OBSERVATION, observation(QA, J, "13", [sha(WJ)]));
const UJ = wrap(K, OBSERVATION, observation(QA, J, "14", [sha(QJ)]));
const VJ = wrap(K, OBSERVATION, observation(QA, J, "15", [sha(DJ)]));
const OJ16 = wrap(K, OBSERVATION, observation(QA, J, "16", [z]));

const PROOF_Z = author(Z);
const PROOF_P = author(P);
/** §6: Z's deterministic proof with the published alternative signature. */
const PROOF_Z2 = proofOf(K, z, clean(`75d4482b07d0e57f3e3aa2727a8e1be995ab0947b0f6033a55d566316db1e876
  1ef994856e4648a75f7b36971172c69aa320039257bad3d8ea8de3f8db39c60f`));

/** Every body above with its own author proof, by Ref. */
const ALL = [Z, W, P, T, S2, BOTH, SELF, ZM, P_M, ZJ, WJ, QJ, DJ, SJ, PJ, TJ, UJ, VJ, OJ16];

// ---------------------------------------------------------------------------------------------
// Holdings, lookups and rosters

interface Held { bodies: Uint8Array[]; proofs: Uint8Array[] }

/** A fixed snapshot: each body at its Ref, each proof at the Ref named in its slot. */
function snapshot(bodies: Uint8Array[], proofs: Uint8Array[]): Map<string, Held> {
  const held = new Map<string, Held>();
  const at = (ref: string) => {
    let h = held.get(ref);
    if (h === undefined) held.set(ref, (h = { bodies: [], proofs: [] }));
    return h;
  };
  for (const b of bodies) at(sha(b)).bodies.push(b);
  for (const p of proofs) at(hex(p.subarray(69, 101))).proofs.push(p);
  return held;
}

/** Every Ref a scenario may reach. A lookup of anything else fails the test. */
const KNOWN = new Set(ALL.map(sha));

interface Recorder { lookup: Lookup; calls: string[] }
function recorder(held: Map<string, Held>, known: Set<string> = KNOWN): Recorder {
  const calls: string[] = [];
  const lookup: Lookup = (ref) => {
    const r = hex(ref);
    if (!known.has(r) && !held.has(r)) assert.fail(`lookup of an unrelated Ref ${r}`);
    calls.push(r);
    const h = held.get(r);
    return h === undefined ? null : { bodies: [...h.bodies], proofs: [...h.proofs] };
  };
  return { lookup, calls };
}

/** Deliver these bodies with their author proofs, plus any extra proofs. */
const deliver = (bodies: Uint8Array[], extra: Uint8Array[] = []) => snapshot(bodies, [...bodies.map(author), ...extra]);

type PinSpec = readonly [observer: string, observation: Uint8Array | string] | null;
const entry = (issuer: string, pin: PinSpec): RosterEntry => ({
  issuer: unhex(issuer),
  pin: pin === null ? null : { observer: unhex(pin[0]), observation: unhex(typeof pin[1] === "string" ? pin[1] : sha(pin[1])) },
});

const qa = request(QA);
const q1 = request(Q1);
function request(h: string): Request {
  const r = decodeRequest(unhex(h));
  assert.ok(r.ok, "fixture request");
  return r.request;
}

/** A plain summary of a result: the decision, then issuers as [Key, receipt Ref or "silent"]. */
function summary(result: ReturnType<typeof decideCoverage>) {
  if (!result.ok) return result.reason;
  const f = inspectCoverage(result.coverage);
  return {
    disposition: f.disposition,
    qualification: f.qualification,
    digest: f.digest === null ? null : hex(f.digest),
    issuers: f.issuers.map((i) => [hex(i.issuer), i.receipt === null ? "silent" : hex(i.receipt.ref)]),
  };
}
/** Distinct receipts and distinct author proofs, observations included. */
function counts(result: ReturnType<typeof decideCoverage>) {
  assert.ok(result.ok);
  const f = inspectCoverage(result.coverage);
  const receipts = new Set<string>();
  const proofs = new Set<string>();
  for (const i of f.issuers) {
    for (const p of i.observation.proofs) proofs.add(hex(p));
    if (i.receipt !== null) {
      receipts.add(hex(i.receipt.ref));
      for (const p of i.receipt.proofs) proofs.add(hex(p));
    }
  }
  return [receipts.size, proofs.size];
}

function decide(roster: RosterEntry[], held: Map<string, Held>, q: Request = qa, meter?: CoverageWork) {
  const rec = recorder(held);
  const result = decideCoverage(q, roster, rec.lookup, meter);
  return { result, calls: rec.calls };
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: §6 derived independently

describe("receipts §6 bodies and proofs", () => {
  test("every new length and Ref as published", () => {
    const rows: [string, Uint8Array, number, string][] = [
      ["ZJ", ZJ, 263, "aee88d0b732186cde245ebf42e209728b09322a8f5dca66d9b3196b734eeaa7e"],
      ["WJ", WJ, 230, "c052df11a2be267bf9b48234afc1ca551e9229c86b7150d10e93b0fd9cd2cae7"],
      ["QJ", QJ, 263, "d1a07270efd291b8a6238508a908d344c9f6e66672dbb9e3c86d83226eb54b74"],
      ["DJ", DJ, 263, "38373bac57f5c593fbb2d308e1cefb6ad0efbefec27b8395646189addf0441bb"],
      ["SJ", SJ, 268, "ed82b9b76d454eba08db087026baca9793bd903fcf1fcd55a3291b1213d060aa"],
      ["PJ", PJ, 302, "abcf4b41b2908a41b562ebbf49f6429b47cd59360bfb7d6a93c37bc87ec40e16"],
      ["TJ", TJ, 302, "c73f294804b93d1490ad5d7a7415cbd43d898aae6b0bc66d3385144816bebea2"],
      ["UJ", UJ, 302, "f5f879384b8b5051cddc99c1ae88430e0aee8173f2601a9f29a3ad7952e77230"],
      ["VJ", VJ, 302, "de28cc27b7e902b8eb64e3335d276633aa068d9e7ccdace653b258fb413921cf"],
      ["K's observation of J listing Z", OJ16, 302, "2c5b54b731b5c4efe3a3d320942b0fe552b5e5b1bb46beebf3d81800f24ea1e2"],
      // §5, reused throughout.
      ["Z", Z, 263, "f6b38162f16131bab3d44b5cf77a2a2805e5070e434cb47e1f493dc67aaba96f"],
      ["P", P, 302, "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5"],
      ["W", W, 230, "c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f"],
      ["T", T, 302, "1569668c3e05e58e733850ab1ac03835991a0ae56ffad43e08c8e668f9a09f6d"],
      ["S2", S2, 268, "30fc3e350e000f7fd2ed03feb409477dd440463df197d4bfe2f778a212739ae8"],
      ["Both", BOTH, 336, "7570c7691d6ccf863e32c594701aca5e5351d11d8445dab98c354f53f005251c"],
      ["Self", SELF, 302, "d2d5509a3f08cad9def7c01a978e05fdd846919aa4331a3e93dbabdd6dda36f9"],
      ["ZM", ZM, 263, "0b8ba14f955cc1a5b3aa4d3da4f4c9cacbdf2a3c30aa1c8c563f8f71886ad563"],
      ["P listing ZM", P_M, 302, "718528d16f0b4d826e7c1d9b6cab7dbfa66629cb5f120e4c76c32e3dad94edd6"],
    ];
    for (const [name, bytes, length, ref] of rows) assert.deepEqual([bytes.length, sha(bytes)], [length, ref], name);
    assert.equal(unhex(QA).length, 113);
    assert.equal(sha(unhex(QA)), "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052");
    assert.equal(sha(unhex(Q1)), "4e6767e0ea91b9af7d2432a95775035d1ea1ac1ab51c7ab62930bf0bc78fc57b");
  });

  test("proofs: Z and P as published, both co-signatures, and the extra proof of Z", () => {
    assert.deepEqual([PROOF_Z.length, sha(PROOF_Z)], [167, "dbe0ded37b788da9882ca037df2fdea02c48fc17449eaa5e33115e4ca07db2b1"]);
    assert.deepEqual([PROOF_P.length, sha(PROOF_P)], [167, "1baefb6309ac322199b13285daa57ad95de737e67a0e3d77f5151eef75933224"]);
    const coSelf = signBy(SEED_J, SELF);
    const coZ = signBy(SEED_J, Z);
    assert.deepEqual([coSelf.length, sha(coSelf)], [167, "e4008592397180abefb44f5ef3b4615396cc66cab59513b59073bd3b62250618"]);
    assert.deepEqual([coZ.length, sha(coZ)], [167, "b3a335f26bd882a81c06b561d9ecc36e098cde8a433d9ffe066cb657b672ab4d"]);
    assert.deepEqual([PROOF_Z2.length, sha(PROOF_Z2)], [167, "7818b5607623a329bbabbea5a1c53f67bad74aeb2ba5a762a9661c4ebb19a848"]);
    // It verifies under K by the curve library and sorts before the original proof.
    assert.ok(verify(null, message(K, z), publicKey(K), PROOF_Z2.subarray(103)));
    assert.ok(Buffer.compare(PROOF_Z2, PROOF_Z) < 0);
    // Chapter 03 agrees: either authenticates Z; the co-signature names J, not the claimed K.
    for (const p of [PROOF_Z, PROOF_Z2]) {
      const v = verifyProof(Z, p);
      assert.ok(v.ok && v.supportsAuthor);
    }
    const cv = verifyProof(Z, coZ);
    assert.ok(cv.ok && !cv.supportsAuthor);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 1: the §6 decision table

describe("receipts §6 who agreed that the archive answered", () => {
  // Hand derivation (06 §4, 04 §4). J sorts before K. Each pin names (observer, observation).
  // K's pins: P lists Z (complete, D, qual 1); T lists W (unavailable); S2 is K's silence;
  // Both lists W and Z. J's pins are K's observations: SJ silence; PJ lists ZJ (agrees);
  // TJ lists WJ (unavailable); UJ lists QJ (qual 2); VJ lists DJ (digest Zero32).
  // complete/unavailable needs at least one receipt in the union and agreement on
  // disposition, qualification and digest. A missing pin or an all-silent roster is incomplete.
  type Row = [kPin: Uint8Array, jPin: Uint8Array | "missing" | null, decision: string,
    spoke?: string[], silent?: string[], receipts?: number, proofs?: number];
  const rows: Row[] = [
    [P, null, "complete", ["K"], [], 1, 2],
    [P, SJ, "complete", ["K"], ["J"], 1, 3],
    [P, PJ, "complete", ["J", "K"], [], 2, 4],
    [S2, PJ, "complete", ["J"], ["K"], 1, 3],
    [T, SJ, "unavailable", ["K"], ["J"], 1, 3],
    [T, TJ, "unavailable", ["J", "K"], [], 2, 4],
    [S2, SJ, "incomplete"],
    [P, "missing", "incomplete"],
    [P, TJ, "incomplete"],
    [P, UJ, "incomplete"],
    [P, VJ, "incomplete"],
    [BOTH, PJ, "incomplete"],
  ];
  const name = (k: string) => (k === K ? "K" : "J");
  const bodiesFor = (pin: Uint8Array) =>
    pin === P ? [P, Z] : pin === T ? [T, W] : pin === S2 ? [S2] : pin === BOTH ? [BOTH, W, Z]
      : pin === SJ ? [SJ] : pin === PJ ? [PJ, ZJ] : pin === TJ ? [TJ, WJ] : pin === UJ ? [UJ, QJ] : [VJ, DJ];

  for (const [kPin, jPin, decision, spoke, silent, receipts, proofs] of rows) {
    const label = `K ${sha(kPin).slice(0, 6)} J ${jPin === null ? "—" : jPin === "missing" ? "missing" : sha(jPin).slice(0, 6)}`;
    test(`${label}: ${decision}`, () => {
      const roster = [entry(K, [J, kPin])];
      if (jPin === "missing") roster.push(entry(J, null));
      else if (jPin !== null) roster.push(entry(J, [K, jPin]));
      const bodies = [...bodiesFor(kPin), ...(jPin instanceof Uint8Array ? bodiesFor(jPin) : [])];
      const { result } = decide(roster, deliver(bodies));
      if (decision === "incomplete") {
        assert.deepEqual(result, { ok: false, reason: "incomplete" });
        return;
      }
      assert.ok(result.ok);
      const f = inspectCoverage(result.coverage);
      assert.equal(f.disposition, decision);
      assert.equal(f.qualification, 1);
      assert.equal(f.digest === null ? null : hex(f.digest), decision === "complete" ? D : null);
      assert.deepEqual(f.issuers.map((i) => name(hex(i.issuer))), jPin === null ? ["K"] : ["J", "K"]);
      assert.deepEqual(f.issuers.filter((i) => i.receipt !== null).map((i) => name(hex(i.issuer))), spoke);
      assert.deepEqual(f.issuers.filter((i) => i.receipt === null).map((i) => name(hex(i.issuer))), silent);
      assert.deepEqual(counts(result), [receipts, proofs]);
      // The pins are the caller's, and every body and proof is the exact delivered item.
      for (const i of f.issuers) {
        const pin = hex(i.issuer) === K ? kPin : (jPin as Uint8Array);
        assert.equal(hex(i.observer), hex(i.issuer) === K ? J : K);
        assert.deepEqual([hex(i.observation.ref), hex(i.observation.bytes)], [sha(pin), hex(pin)]);
        assert.deepEqual(i.observation.proofs.map(hex), [hex(author(pin))]);
        if (i.receipt !== null) {
          const listed = bodiesFor(pin)[1]!;
          assert.deepEqual([hex(i.receipt.ref), hex(i.receipt.bytes)], [sha(listed), hex(listed)]);
          assert.deepEqual(i.receipt.proofs.map(hex), [hex(author(listed))]);
        }
      }
      assert.ok(f.request === qa, "the exact q");
    });
  }

  test("with no accepted issuer there is no receipt and no lookup", () => {
    const { result, calls } = decide([], deliver([P, Z]));
    assert.deepEqual([result, calls], [{ ok: false, reason: "incomplete" }, []]);
  });

  test("P and SJ: extra deliveries change nothing; withholding SJ is incomplete though P and Z verify", () => {
    const roster = [entry(K, [J, P]), entry(J, [K, SJ])];
    const base = decide(roster, deliver([P, Z, SJ]));
    const more = decide(roster, deliver([P, Z, SJ, PJ, ZJ, TJ, WJ]));
    assert.deepEqual(summary(more.result), summary(base.result));
    assert.deepEqual(more.calls, base.calls);
    assert.deepEqual(base.calls, [sha(SJ), sha(P), z]);
    assert.deepEqual(decide(roster, deliver([P, Z])).result, { ok: false, reason: "incomplete" });
    for (const [b, p] of [[P, PROOF_P], [Z, PROOF_Z]] as const) assert.ok((verifyProof(b, p) as { ok: boolean }).ok);
    // Pin PJ instead to see agreement, or TJ to see disagreement. Same q, same revision.
    assert.deepEqual(
      summary(decide([entry(K, [J, P]), entry(J, [K, PJ])], deliver([P, Z, PJ, ZJ])).result),
      { disposition: "complete", qualification: 1, digest: D, issuers: [[J, sha(ZJ)], [K, z]] },
    );
    assert.equal(summary(decide([entry(K, [J, P]), entry(J, [K, TJ])], deliver([P, Z, TJ, WJ])).result), "incomplete");
  });

  test("P and PJ: J's co-signature on Z alone is incomplete; K's author proof restores agreement", () => {
    const roster = [entry(K, [J, P]), entry(J, [K, PJ])];
    const proofs = [PROOF_P, author(PJ), author(ZJ)];
    const co = snapshot([P, Z, PJ, ZJ], [...proofs, cosign(Z)]);
    assert.deepEqual(decide(roster, co).result, { ok: false, reason: "incomplete" });
    const both = snapshot([P, Z, PJ, ZJ], [...proofs, cosign(Z), PROOF_Z]);
    const result = decide(roster, both).result;
    assert.deepEqual(summary(result), { disposition: "complete", qualification: 1, digest: D, issuers: [[J, sha(ZJ)], [K, z]] });
    // The co-signature is not author evidence and is not kept.
    assert.ok(result.ok);
    const kz = inspectCoverage(result.coverage).issuers[1]!.receipt!;
    assert.deepEqual(kz.proofs.map(hex), [hex(PROOF_Z)]);
  });

  test("an invalid extra signature neither supplies nor removes support", () => {
    const bad = Uint8Array.from(PROOF_Z);
    bad[166]! ^= 1;
    const roster = [entry(K, [J, P])];
    const good = decide(roster, deliver([P, Z])).result;
    const withBad = decide(roster, deliver([P, Z], [bad])).result;
    assert.deepEqual(summary(withBad), summary(good));
    assert.deepEqual(counts(withBad), counts(good));
    assert.deepEqual(decide(roster, snapshot([P, Z], [PROOF_P, bad])).result, { ok: false, reason: "incomplete" });
  });

  test("Self in place of P under observer J fails; an independent pin of K as observer can use it", () => {
    const held = snapshot([SELF, Z], [author(SELF), PROOF_Z]);
    assert.deepEqual(decide([entry(K, [J, SELF])], held).result, { ok: false, reason: "incomplete" });
    const own = decide([entry(K, [K, SELF])], held).result;
    assert.deepEqual(summary(own), { disposition: "complete", qualification: 1, digest: D, issuers: [[K, z]] });
  });

  test("two proofs of one receipt: one receipt and three author proofs; repeats change no count", () => {
    const roster = [entry(K, [J, P])];
    const once = decide(roster, deliver([P, Z], [PROOF_Z2])).result;
    assert.deepEqual(counts(once), [1, 3]);
    assert.ok(once.ok);
    const zr = inspectCoverage(once.coverage).issuers[0]!.receipt!;
    assert.deepEqual(zr.proofs.map(hex), [hex(PROOF_Z2), hex(PROOF_Z)]); // increasing whole-byte order
    const repeated = snapshot([P, Z, P, Z, Z], [PROOF_Z, PROOF_Z2, PROOF_P, PROOF_Z2, PROOF_P, PROOF_Z]);
    const again = decide(roster, repeated).result;
    assert.deepEqual(counts(again), [1, 3]);
    assert.deepEqual(summary(again), summary(once));
    // Either proof alone authenticates Z.
    for (const only of [PROOF_Z, PROOF_Z2]) {
      assert.deepEqual(counts(decide(roster, snapshot([P, Z], [PROOF_P, only])).result), [1, 2]);
    }
  });
});

describe("every agreed qualification and a sole all-zero digest", () => {
  test("qualification 0 and 2 receipts decide with their own qualification; mixed ones do not", () => {
    for (const [qual, ref] of [["00", "c1c0dac12ca7a873854d80da6ccdb2b44752029b78fbd99d5d79fde78a9246d2"], ["02", "0d5f60c0e6b7a5fb967ce3012ce3ccb70da2c345375ac83c739a988868af2bb6"]] as const) {
      const r = wrap(K, COVERAGE, receipt(QA, qual, D));
      assert.equal(sha(r), ref);
      const o = wrap(J, OBSERVATION, observation(QA, K, "51", [ref]));
      const rj = wrap(J, COVERAGE, receipt(QA, qual, D));
      const oj = wrap(K, OBSERVATION, observation(QA, J, "52", [sha(rj)]));
      const rec = recorder(deliver([o, r, oj, rj]), new Set([sha(o), sha(oj), ref, sha(rj)]));
      assert.deepEqual(
        summary(decideCoverage(qa, [entry(K, [J, o]), entry(J, [K, oj])], rec.lookup)),
        { disposition: "complete", qualification: Number(qual), digest: D, issuers: [[J, sha(rj)], [K, ref]] },
      );
      // Against Z's qualification 1 from J: a disagreement.
      const mixed = recorder(deliver([o, r, PJ, ZJ]), new Set([sha(o), ref, sha(PJ), sha(ZJ)]));
      assert.equal(summary(decideCoverage(qa, [entry(K, [J, o]), entry(J, [K, PJ])], mixed.lookup)), "incomplete");
    }
  });

  test("a sole complete receipt committing to 32 zero octets is a claim like any other", () => {
    const r = wrap(K, COVERAGE, receipt(QA, "01", ZERO32));
    assert.equal(sha(r), "49df1da641fafd6d8a6519a589841209187e9a67e4eaffc5b3786dfecc9035f5");
    const o = wrap(J, OBSERVATION, observation(QA, K, "53", [sha(r)]));
    const rec = recorder(deliver([o, r]), new Set([sha(o), sha(r)]));
    assert.deepEqual(
      summary(decideCoverage(qa, [entry(K, [J, o])], rec.lookup)),
      { disposition: "complete", qualification: 1, digest: ZERO32, issuers: [[K, sha(r)]] },
    );
  });
});

describe("receipts §6 whose silence and whose signature", () => {
  test("K by (J, P) and J by (J, S2): S2 reports K's silence and cannot establish J's", () => {
    const { result, calls } = decide([entry(K, [J, P]), entry(J, [J, S2])], deliver([P, Z, S2]));
    assert.deepEqual(result, { ok: false, reason: "incomplete" });
    assert.deepEqual(calls, [sha(S2), sha(P), z]);
  });

  test("K by (J, Self) with K's author proof and J's valid co-signature on Self", () => {
    const held = snapshot([SELF, Z], [author(SELF), cosign(SELF), PROOF_Z]);
    const { result, calls } = decide([entry(K, [J, SELF])], held);
    assert.deepEqual(result, { ok: false, reason: "incomplete" });
    assert.deepEqual(calls, [sha(SELF)]); // its list is never followed
  });

  test("K by (J, P) and J by (K, [q,J,16,[Z]]) with J's co-signature on Z: Z cannot be J's receipt", () => {
    const held = snapshot([P, Z, OJ16], [PROOF_P, PROOF_Z, author(OJ16), cosign(Z)]);
    const { result, calls } = decide([entry(K, [J, P]), entry(J, [K, OJ16])], held);
    assert.deepEqual(result, { ok: false, reason: "incomplete" });
    // Both lists reach Z. Its one lookup still serves each issuer's use separately.
    assert.deepEqual(calls, [sha(OJ16), z, sha(P)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 1: the probe column of receipts §3 and the coverage §1 distinctions

describe("receipts §3 probe column", () => {
  // Hand derivation: K issues C (complete H, qual 2) for Q1; J observes exactly C under O.
  // The probe needs O, C and their author proofs; it never needs H or A.
  const C = wrap(K, COVERAGE, receipt(Q1, "02", H));
  const c = sha(C);
  const O = wrap(J, OBSERVATION, observation(Q1, K, "07", [c]));
  const S = wrap(J, OBSERVATION, observation(Q1, K, "08", []));
  const U = wrap(K, COVERAGE, receipt(Q1, "02", null));
  const u = sha(U);
  const known = new Set<string>([C, O, S, U].map(sha));
  const run = (roster: RosterEntry[], held: Map<string, Held>, q: Request = q1) => {
    const rec = recorder(held, new Set([...known, ...held.keys()]));
    return summary(decideCoverage(q, roster, rec.lookup));
  };
  const complete = (digest: string | null, ...issuers: [string, string][]) =>
    ({ disposition: digest === null ? "unavailable" : "complete", qualification: 2, digest, issuers });
  const base = [entry(K, [J, O])];

  test("the published C, O and S", () => {
    assert.deepEqual([C.length, c], [239, "cf2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff2"]);
    assert.deepEqual([O.length, sha(O)], [278, "eeb43e02befda77e90fd2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d"]);
    assert.deepEqual([S.length, sha(S)], [244, "0f9756d6f53c186c68067890b42e87569acf34925855ee8b41500072cb346cc1"]);
  });

  test("as given, repeated, or with another valid signature by K on C: complete", () => {
    assert.deepEqual(run(base, deliver([O, C])), complete(H, [K, c]));
    assert.deepEqual(run(base, deliver([O, C, O, C], [author(C), author(O)])), complete(H, [K, c]));
    const alt = altSignK(C, 0x1234567n);
    assert.notEqual(hex(alt), hex(author(C)));
    assert.deepEqual(run(base, deliver([O, C], [alt])), complete(H, [K, c]));
  });

  test("dropping H, A or both, or replacing H with E: the probe is still complete", () => {
    // No response rows are an input to a probe at all. The same holdings decide every variant.
    assert.deepEqual(run(base, deliver([O, C])), complete(H, [K, c]));
  });

  test("omit C, or only J's co-signature on C, or only K's co-signature on O: incomplete", () => {
    assert.equal(run(base, deliver([O])), "incomplete");
    assert.equal(run(base, snapshot([O, C], [author(O), cosign(C)])), "incomplete");
    assert.equal(run(base, snapshot([O, C], [cosign(O), author(C)])), "incomplete");
  });

  test("the package's own choice of J and O is no pin; a changed revision keeps no old evidence", () => {
    assert.equal(run([entry(K, null)], deliver([O, C])), "incomplete");
    const q02 = request(qHand("53", "02", "50", NULL, "body", BODY_KEY));
    assert.equal(run(base, deliver([O, C]), q02), "incomplete");
  });

  test("S at the old pin, S pinned alone, and S beside an issuer with a matching complete receipt", () => {
    // S supplied as if at O's Ref: its own Ref differs, so nothing is accepted at the pin.
    const held = deliver([C]);
    held.set(sha(O), { bodies: [S], proofs: [author(S)] });
    assert.equal(run(base, held), "incomplete");
    assert.equal(run([entry(K, [J, S])], deliver([S])), "incomplete");
    // A second issuer, J, observed by K, with its own complete receipt for H.
    const CJ = wrap(J, COVERAGE, receipt(Q1, "02", H));
    const OJ = wrap(K, OBSERVATION, observation(Q1, J, "09", [sha(CJ)]));
    assert.deepEqual(run([entry(K, [J, S]), entry(J, [K, OJ])], deliver([S, OJ, CJ])), complete(H, [J, sha(CJ)], [K, "silent"]));
  });

  test("an accepted issuer whose observation lookup failed: incomplete", () => {
    const missing = "77".repeat(32);
    known.add(missing);
    assert.equal(run([...base, entry(J, [K, missing])], deliver([O, C])), "incomplete");
  });

  test("U received later leaves the pinned O; observations listing U, or C and U", () => {
    assert.deepEqual(run(base, deliver([O, C, U])), complete(H, [K, c]));
    const OU = wrap(J, OBSERVATION, observation(Q1, K, "0a", [u]));
    known.add(sha(OU));
    assert.deepEqual(run([entry(K, [J, OU])], deliver([OU, U])), complete(null, [K, u]));
    const pair = [c, u].sort();
    const OCU = wrap(J, OBSERVATION, observation(Q1, K, "0b", pair));
    known.add(sha(OCU));
    assert.equal(run([entry(K, [J, OCU])], deliver([OCU, C, U])), "incomplete");
    assert.equal(run([entry(K, [J, OCU])], deliver([OCU, C])), "incomplete");
  });

  test("a repeated or reversed member list, an extra pointer on C or a wrapped q: incomplete", () => {
    const repeated = wrap(J, OBSERVATION, observation(Q1, K, "0c", [c, c]));
    const reversed = wrap(J, OBSERVATION, observation(Q1, K, "0d", [c, u].sort().reverse()));
    assert.equal(run([entry(K, [J, repeated])], deliver([repeated, C])), "incomplete");
    assert.equal(run([entry(K, [J, reversed])], deliver([reversed, C, U])), "incomplete");
    for (const edited of [
      wrap(K, COVERAGE, receipt(Q1, "02", H), ar(tx("x"), ar("02", tx("")), NULL)),
      wrap(K, COVERAGE, ar(bs(Q1), "02", bs(H))),
    ]) {
      const listing = wrap(J, OBSERVATION, observation(Q1, K, "0e", [sha(edited)]));
      assert.equal(run([entry(K, [J, listing])], deliver([listing, edited])), "incomplete");
    }
  });

  test("symbolic collision at C's Ref: alone, beside a missing pin, and behind an unauthenticated O", () => {
    // A second accepted body filed at C's address: identity-conflict in both arrival orders.
    const other = wrap(K, COVERAGE, receipt(Q1, "01", H));
    const label = (ref: Uint8Array) => (hex(ref) === sha(other) ? unhex(c) : ref);
    for (const order of [[C, other], [other, C]]) {
      const held = deliver([O]);
      held.set(c, { bodies: order, proofs: [author(C)] });
      const out = (roster: RosterEntry[], h = held) =>
        symbolicOutcome(q1, roster, recorder(h, new Set([...h.keys(), "77".repeat(32)])).lookup, label);
      assert.equal(out(base), "identity-conflict");
      assert.equal(out([...base, entry(J, null)]), "identity-conflict");
      const unauthenticated = new Map(held);
      unauthenticated.set(sha(O), { bodies: [O], proofs: [] });
      assert.equal(out(base, unauthenticated), "incomplete");
    }
  });
});

describe("coverage §1 one-question distinctions, probe column", () => {
  // L = K and L' = J. C(X) is a complete receipt committing to X with qualification unknown (2).
  const rc = (by: string, x: string | null, qual = "02", q = Q1) => wrap(by, COVERAGE, receipt(q, qual, x));
  const obs = (by: string, of: string, token: string, members: Uint8Array[], q = Q1) =>
    wrap(by, OBSERVATION, observation(q, of, token, members.map(sha).sort()));
  /** L observed by J listing ls; L' observed by K listing lps, or silent, or absent. */
  function probe(ls: Uint8Array[], lps: Uint8Array[] | "unpinned" | "unreached" | "lost-silence" | null, held: Uint8Array[], q = Q1) {
    const oL = obs(J, K, "21", ls);
    const roster = [entry(K, [J, oL])];
    const bodies = [oL, ...held];
    if (lps === "unreached") roster.push(entry(J, [K, "66".repeat(32)]));
    else if (lps === "lost-silence") roster.push(entry(J, [K, obs(K, J, "22", [])]));
    else if (lps === "unpinned") roster.push(entry(J, null));
    else if (lps !== null) {
      const oLp = obs(K, J, "22", lps);
      roster.push(entry(J, [K, oLp]));
      bodies.push(oLp);
    }
    const h = deliver(bodies);
    // Every pin and every listed member may be reached, delivered or not.
    const reach = new Set([...h.keys(), ...roster.map((e) => (e.pin === null ? "" : hex(e.pin.observation))),
      ...ls.map(sha), ...(Array.isArray(lps) ? lps.map(sha) : [])]);
    const out = decideCoverage(request(q), roster, recorder(h, reach).lookup);
    return out.ok ? inspectCoverage(out.coverage).disposition : out.reason;
  }
  const CH = rc(K, H);
  const CE = rc(K, E);
  const q0 = qHand("53", "00", "50", NULL, "body", BODY_KEY); // v0
  const qT0 = qHand("53", "01", "50", "00", "body", BODY_KEY); // validity at Time(0)
  const qPriv = qHand("53", "01", "51", NULL, "body", BODY_KEY); // another boundary

  test("hit, miss, omitted-empty, lost-body, lost-row and extra-row: complete without rows", () => {
    assert.equal(probe([CH], null, [CH]), "complete");
    assert.equal(probe([CE], null, [CE]), "complete");
  });
  test("outage: unavailable; silence: incomplete", () => {
    assert.equal(probe([rc(K, null)], null, [rc(K, null)]), "unavailable");
    assert.equal(probe([], null, []), "incomplete");
  });
  test("stale, wrong-clock and wrong-scope: only a receipt for another q", () => {
    for (const q of [q0, qT0, qPriv]) {
      const other = rc(K, H, "02", q);
      // Listed under Q1: the receipt answers another question.
      assert.equal(probe([other], null, [other]), "incomplete");
      // Observed under the other q: the list is never followed for Q1.
      const oL = obs(J, K, "21", [other], q);
      const rec = recorder(deliver([oL, other]), new Set([sha(oL), sha(other)]));
      assert.deepEqual(decideCoverage(q1, [entry(K, [J, oL])], rec.lookup), { ok: false, reason: "incomplete" });
      assert.deepEqual(rec.calls, [sha(oL)]);
      // The same evidence answers its own question.
      assert.equal(decideCoverage(request(q), [entry(K, [J, oL])], recorder(deliver([oL, other]), new Set()).lookup).ok, true);
    }
  });
  test("untrusted, retry, corroboration and trusted-silent: complete", () => {
    assert.equal(probe([CH], null, [CH, rc(J, null)]), "complete");
    assert.equal(probe([CH], null, [CH, CH]), "complete");
    assert.equal(probe([CH], [rc(J, H)], [CH, rc(J, H)]), "complete");
    assert.equal(probe([CH], [], [CH]), "complete");
  });
  test("trusted-unreached, lost-silence, disagreement, digest- and inventory-conflict: incomplete", () => {
    assert.equal(probe([CH], "unreached", [CH]), "incomplete");
    assert.equal(probe([CH], "lost-silence", [CH]), "incomplete");
    assert.equal(probe([CH], [rc(J, null)], [CH, rc(J, null)]), "incomplete");
    assert.equal(probe([CE], [rc(J, H)], [CE, rc(J, H)]), "incomplete");
    assert.equal(probe([CH], [rc(J, H, "01")], [CH, rc(J, H, "01")]), "incomplete");
  });
  test("missing-dissent, missing-agreement and unpinned: incomplete", () => {
    assert.equal(probe([CH], [rc(J, null)], [CH]), "incomplete");
    assert.equal(probe([CH], [rc(J, H)], [CH]), "incomplete");
    assert.equal(probe([CH], "unpinned", [CH]), "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: wrong inputs, sharing and host behavior

describe("wrong observer, issuer, author, q and pins", () => {
  const roster = [entry(K, [J, P])];
  const held = deliver([P, Z]);
  test("as given: complete", () => {
    assert.deepEqual(summary(decide(roster, held).result), { disposition: "complete", qualification: 1, digest: D, issuers: [[K, z]] });
  });
  test("wrong observer or wrong issuer in the roster", () => {
    assert.equal(summary(decide([entry(K, [K, P])], held).result), "incomplete");
    assert.equal(summary(decide([entry(J, [J, P])], held).result), "incomplete");
  });
  test("a receipt claiming J listed in K's set", () => {
    const listing = wrap(J, OBSERVATION, observation(QA, K, "31", [sha(ZJ)]));
    assert.equal(summary(decide([entry(K, [J, listing])], deliver([listing, ZJ])).result), "incomplete");
  });
  test("q on either body: M's question in the observation, or in the receipt", () => {
    const aboutM = wrap(J, OBSERVATION, observation(QM, K, "01", [sha(ZM)]));
    const r = decide([entry(K, [J, aboutM])], deliver([aboutM, ZM]));
    assert.deepEqual([summary(r.result), r.calls], ["incomplete", [sha(aboutM)]]); // never followed
    const m = decide([entry(K, [J, P_M])], deliver([P_M, ZM]));
    assert.deepEqual([summary(m.result), m.calls], ["incomplete", [sha(P_M), sha(ZM)]]);
  });
  test("stale revision, Time(0) in place of history and a wrong boundary in the expected q", () => {
    for (const q of [
      qHand("41", "02", "01", NULL, "incoming", NEGATES_KEY),
      qHand("41", "01", "01", "00", "incoming", NEGATES_KEY),
      qHand("41", "01", "02", NULL, "incoming", NEGATES_KEY),
    ]) {
      assert.equal(summary(decide(roster, held, request(q)).result), "incomplete");
    }
  });
  test("a malformed inner form at the pin or at the member stays an ordinary assertion", () => {
    const badQual = wrap(K, COVERAGE, receipt(QA, "03", D));
    const listing = wrap(J, OBSERVATION, observation(QA, K, "32", [sha(badQual)]));
    assert.equal(summary(decide([entry(K, [J, listing])], deliver([listing, badQual])).result), "incomplete");
    const emptyToken = wrap(J, OBSERVATION, observation(QA, K, "", [z]));
    assert.equal(summary(decide([entry(K, [J, emptyToken])], deliver([emptyToken, Z])).result), "incomplete");
  });
  test("a missing pin, an absent pinned body and a wrong body at a pin", () => {
    assert.equal(summary(decide([entry(K, null)], held).result), "incomplete");
    assert.equal(summary(decide(roster, deliver([Z])).result), "incomplete");
    const wrong = deliver([Z]);
    wrong.set(sha(P), { bodies: [T], proofs: [author(T), PROOF_P] });
    assert.equal(summary(decide(roster, wrong).result), "incomplete");
  });
  test("refused extra proofs and malformed bodies change nothing", () => {
    const junk = [new Uint8Array(0), unhex("00"), PROOF_Z.subarray(0, 166), Uint8Array.from([...PROOF_Z, 0])];
    const extra = deliver([P, Z], junk);
    extra.get(z)!.bodies.push(unhex("f6"), Z.subarray(0, 100));
    extra.get(z)!.proofs.push(...junk);
    assert.deepEqual(summary(decide(roster, extra).result), summary(decide(roster, held).result));
  });
  test("two issuer entries sharing one observation Ref: one lookup, incomplete", () => {
    const { result, calls } = decide([entry(K, [J, P]), entry(J, [J, P])], held);
    assert.deepEqual([result, calls], [{ ok: false, reason: "incomplete" }, [sha(P), z]]);
  });
  test("two valid observations for different issuers listing the same receipt: incomplete", () => {
    const { result, calls } = decide([entry(K, [J, P]), entry(J, [K, OJ16])], deliver([P, Z, OJ16]));
    assert.deepEqual([result, calls], [{ ok: false, reason: "incomplete" }, [sha(OJ16), z, sha(P)]]);
  });
});

describe("order, repetition, ownership and reentry", () => {
  const roster = () => [entry(K, [J, P]), entry(J, [K, SJ])];
  const expected = { disposition: "complete", qualification: 1, digest: D, issuers: [[J, "silent"], [K, z]] };

  test("either roster order and any delivery order or repetition", () => {
    const held = deliver([P, Z, SJ]);
    assert.deepEqual(summary(decide(roster(), held).result), expected);
    assert.deepEqual(summary(decide(roster().reverse(), held).result), expected);
    const shuffled = snapshot([SJ, Z, P, Z, SJ], [PROOF_Z, author(SJ), PROOF_P, PROOF_Z, PROOF_P]);
    for (const h of shuffled.values()) {
      h.bodies.reverse();
      h.proofs.reverse();
    }
    const r = decide(roster(), shuffled).result;
    assert.deepEqual(summary(r), expected);
    assert.deepEqual(counts(r), [1, 3]);
  });

  test("caller changes during later lookups and to returned copies change nothing", () => {
    const r = roster();
    const held = deliver([P, Z, SJ]);
    const given: Candidates[] = [];
    const real = recorder(held).lookup;
    let calls = 0;
    const lookup: Lookup = (ref) => {
      calls += 1;
      const wanted = new Uint8Array(ref);
      ref.fill(0xee); // the lookup's own copy of the Ref
      // Before answering, change every caller field and every earlier reply.
      for (const e of r) {
        e.issuer.fill(0);
        if (e.pin !== null) {
          e.pin.observer.fill(0);
          e.pin.observation.fill(0);
        }
        (e as { pin: unknown }).pin = null;
      }
      r.length = 0;
      for (const c of given) {
        for (const b of c.bodies) (b as Uint8Array).fill(0);
        for (const p of c.proofs) (p as Uint8Array).fill(0);
      }
      const reply = real(wanted);
      if (reply === null) return null;
      const fresh = { bodies: reply.bodies.map((b) => new Uint8Array(b)), proofs: reply.proofs.map((p) => new Uint8Array(p)) };
      given.push(fresh);
      return fresh;
    };
    const result = decideCoverage(qa, r, lookup);
    assert.deepEqual(summary(result), expected);
    assert.equal(calls, 3);
    assert.ok(result.ok);
    const first = inspectCoverage(result.coverage);
    first.issuers[1]!.receipt!.bytes.fill(0);
    first.issuers[1]!.receipt!.proofs[0]!.fill(0);
    first.issuers[0]!.observation.ref.fill(0);
    first.digest!.fill(0);
    first.issuers.pop();
    assert.deepEqual(summary(result), expected);
    const second = inspectCoverage(result.coverage);
    assert.deepEqual([hex(second.issuers[1]!.receipt!.bytes), hex(second.issuers[0]!.observation.ref)], [hex(Z), sha(SJ)]);
  });

  test("each caller field and entry is read once", () => {
    const reads = new Map<string, number>();
    const counted = <T extends object>(name: string, o: T): T =>
      new Proxy(o, {
        get(target, key, receiver) {
          const k = `${name}.${String(key)}`;
          reads.set(k, (reads.get(k) ?? 0) + 1);
          return Reflect.get(target, key, receiver);
        },
      });
    const r = roster().map((e, i) => counted(`entry${i}`, { issuer: e.issuer, pin: e.pin === null ? null : counted(`pin${i}`, { ...e.pin }) }));
    const held = deliver([P, Z, SJ]);
    const lookup: Lookup = (ref) => {
      const h = held.get(hex(ref))!;
      return counted(`reply${hex(ref).slice(0, 4)}`, { bodies: counted(`bodies${hex(ref).slice(0, 4)}`, [...h.bodies]), proofs: counted(`proofs${hex(ref).slice(0, 4)}`, [...h.proofs]) });
    };
    assert.deepEqual(summary(decideCoverage(qa, counted("roster", r), lookup)), expected);
    for (const [k, n] of reads) {
      if (/\.(length|0|1|2|issuer|pin|observer|observation|bodies|proofs)$/.test(k)) assert.equal(n, 1, k);
    }
    assert.equal(reads.get("roster.length"), 1);
  });

  test("shared memory and offset views as keys, Refs, bodies and proofs", () => {
    const view = (b: Uint8Array, shared: boolean) => {
      const buffer = shared ? new SharedArrayBuffer(b.length + 7) : new ArrayBuffer(b.length + 7);
      const v = new Uint8Array(buffer, 5, b.length);
      v.set(b);
      return v;
    };
    for (const shared of [false, true]) {
      const r: RosterEntry[] = roster().map((e) => ({
        issuer: view(e.issuer, shared),
        pin: e.pin === null ? null : { observer: view(e.pin.observer, shared), observation: view(e.pin.observation, shared) },
      }));
      const held = deliver([P, Z, SJ]);
      for (const h of held.values()) {
        h.bodies = h.bodies.map((b) => view(b, shared));
        h.proofs = h.proofs.map((p) => (shared ? view(p, shared) : Buffer.concat([Buffer.alloc(3), p]).subarray(3)));
      }
      assert.deepEqual(summary(decide(r, held).result), expected);
    }
  });

  test("a lookup receives no private call as its receiver", () => {
    const rec = recorder(deliver([P, Z, SJ]));
    const result = decideCoverage(qa, roster(), function (this: unknown, ref) {
      assert.equal(this, undefined);
      return rec.lookup(ref);
    });
    assert.deepEqual(summary(result), expected);
    assert.deepEqual(rec.calls, [sha(SJ), sha(P), z]);
  });

  test("invalid array lengths cannot cancel other deliveries or hide a roster", () => {
    for (const length of [-1, NaN, 0.5, "1", { valueOf: () => 1 }]) {
      const invalid = new Proxy([], {
        get(_, key) {
          if (key === "length") return length;
          assert.fail("entry read before validating the length");
        },
      });
      const never = () => assert.fail("lookup before validating the roster");
      assert.throws(() => decideCoverage(qa, invalid, never), TypeError);
      for (const bad of [{ bodies: invalid, proofs: [] }, { bodies: [], proofs: invalid }]) {
        assert.throws(() => decideCoverage(qa, roster(), () => bad), TypeError);
      }
    }
  });

  test("a reused meter accumulates; a fresh call gets fresh limits and its own cache", () => {
    const m = new CoverageWork();
    const held = deliver([P, Z, SJ]);
    const a = decide(roster(), held, qa, m);
    const after = m.lookups;
    const b = decide(roster(), held, qa, m);
    assert.deepEqual(summary(b.result), summary(a.result));
    assert.deepEqual([after, m.lookups, a.calls.length, b.calls.length], [3, 6, 3, 3]);
  });

  test("reentry from a lookup: the nested call has its own cache and cannot change the outer call", () => {
    const m = new CoverageWork();
    const held = deliver([P, Z, SJ, PJ, ZJ]);
    const outerCalls: string[] = [];
    let nested: ReturnType<typeof decideCoverage> | null = null;
    const inner = recorder(held);
    const lookup: Lookup = (ref) => {
      outerCalls.push(hex(ref));
      if (nested === null) nested = decideCoverage(qa, [entry(K, [J, P]), entry(J, [K, PJ])], inner.lookup, m);
      return recorder(held).lookup(ref);
    };
    const outer = decideCoverage(qa, roster(), lookup, m);
    assert.deepEqual(summary(outer), expected);
    assert.deepEqual(outerCalls, [sha(SJ), sha(P), z]);
    assert.deepEqual(inner.calls, [sha(PJ), sha(ZJ), sha(P), z]); // P and Z again: no shared cache
    assert.deepEqual(summary(nested!), { disposition: "complete", qualification: 1, digest: D, issuers: [[J, sha(ZJ)], [K, z]] });
    assert.equal(m.lookups, 7);
  });

  test("forged handles, malformed inputs and duplicate issuers throw TypeError before any lookup", () => {
    const held = deliver([P, Z]);
    const never: Lookup = () => assert.fail("no lookup on misuse");
    const ok = [entry(K, [J, P])];
    assert.throws(() => decideCoverage({} as Request, ok, never), TypeError);
    assert.throws(() => decideCoverage(qa, ok, never, {} as CoverageWork), TypeError);
    assert.throws(() => new CoverageWork({} as EvidenceWork), TypeError);
    assert.throws(() => decideCoverage(qa, "x" as never, never), TypeError);
    assert.throws(() => decideCoverage(qa, ok, "x" as never), TypeError);
    for (const bad of [
      [null],
      [{ issuer: unhex(K) }],
      [{ issuer: unhex(K), pin: undefined }],
      [{ issuer: unhex(K).subarray(1), pin: null }],
      [{ issuer: K, pin: null }],
      [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(P)).subarray(1) } }],
      [{ issuer: unhex(K), pin: { observer: [...unhex(J)], observation: unhex(sha(P)) } }],
      [entry(K, [J, P]), entry(K, null)],
    ]) {
      assert.throws(() => decideCoverage(qa, bad as never, never), TypeError);
    }
    // The meter brand is checked before any roster field is read.
    const trap = [{ get issuer() { return assert.fail("read before the meter check"); }, pin: null }];
    assert.throws(() => decideCoverage(qa, trap as never, never, {} as CoverageWork), TypeError);
    assert.ok(!isCoverage({}));
    assert.throws(() => inspectCoverage({} as Coverage), TypeError);
    void held;
  });

  test("a malformed reply throws TypeError; a provider exception escapes unchanged", () => {
    const ok = [entry(K, [J, P])];
    for (const reply of [undefined, 1, {}, { bodies: [] }, { bodies: [P], proofs: "x" }, { bodies: ["x"], proofs: [] }, { bodies: [], proofs: [null] }]) {
      assert.throws(() => decideCoverage(qa, ok, () => reply as never), TypeError);
    }
    const failure = new Error("unsupported route");
    assert.throws(() => decideCoverage(qa, ok, () => { throw failure; }), (e) => e === failure);
    const held = deliver([P]);
    const later: Lookup = (ref) => {
      if (hex(ref) === z) throw failure;
      return recorder(held).lookup(ref);
    };
    assert.throws(() => decideCoverage(qa, ok, later), (e) => e === failure);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: symbolic collisions through the actual resolution and traversal

describe("symbolic collisions and the reached addresses", () => {
  /** Files each listed body at the symbolic address given beside it. Every other Ref is real. */
  function run(roster: RosterEntry[], held: Map<string, Held>, relabel: [Uint8Array, string][]) {
    const map = new Map(relabel.map(([b, at]) => [sha(b), at]));
    const label = (ref: Uint8Array) => unhex(map.get(hex(ref)) ?? hex(ref));
    const rec = recorder(held, new Set([...KNOWN, ...held.keys(), "66".repeat(32)]));
    return { outcome: symbolicOutcome(qa, roster, rec.lookup, label), calls: rec.calls };
  }
  const collideAt = (held: Map<string, Held>, ref: string, intruder: Uint8Array, first = false) => {
    const h = held.get(ref) ?? { bodies: [], proofs: [] };
    h.bodies = first ? [intruder, ...h.bodies] : [...h.bodies, intruder];
    held.set(ref, h);
    return held;
  };

  test("both arrival orders conflict; a falsely labeled candidate alone cannot", () => {
    for (const first of [false, true]) {
      const held = collideAt(deliver([P, Z]), z, ZJ, first);
      assert.deepEqual(run([entry(K, [J, P])], held, [[ZJ, z]]), { outcome: "identity-conflict", calls: [sha(P), z] });
    }
    // The same bytes with no label: ZJ is at another address and is ignored, here and in production.
    const held = collideAt(deliver([P, Z]), z, ZJ);
    assert.deepEqual(run([entry(K, [J, P])], held, []), { outcome: "complete", calls: [sha(P), z] });
    assert.deepEqual(
      summary(decideCoverage(qa, [entry(K, [J, P])], recorder(held).lookup)),
      { disposition: "complete", qualification: 1, digest: D, issuers: [[K, z]] },
    );
    // A lone intruder at an empty address is ignored too.
    const lone = deliver([P]);
    lone.set(z, { bodies: [ZJ], proofs: [PROOF_Z] });
    assert.deepEqual(run([entry(K, [J, P])], lone, []), { outcome: "incomplete", calls: [sha(P), z] });
  });

  test("a symbolic label alone cannot make a different signed observation answer a pin", () => {
    const held = deliver([W]);
    held.set(sha(P), { bodies: [T], proofs: [author(T)] });
    assert.deepEqual(run([entry(K, [J, P])], held, [[T, sha(P)]]), { outcome: "incomplete", calls: [sha(P)] });
  });

  test("Both pinned, W withheld and a collision at Z: the failure at W does not hide it", () => {
    const held = collideAt(deliver([BOTH, Z]), z, ZJ);
    assert.deepEqual(run([entry(K, [J, BOTH])], held, [[ZJ, z]]), { outcome: "identity-conflict", calls: [sha(BOTH), w, z] });
  });

  test("without J's author proof on Both neither member is reached", () => {
    const held = collideAt(snapshot([BOTH, Z], [PROOF_Z]), z, ZJ);
    assert.deepEqual(run([entry(K, [J, BOTH])], held, [[ZJ, z]]), { outcome: "incomplete", calls: [sha(BOTH)] });
  });

  test("SJ without its proof and a collision at Z: conflict; a collision at P prevents following P", () => {
    const roster = [entry(K, [J, P]), entry(J, [K, SJ])];
    const held = collideAt(snapshot([P, Z, SJ], [PROOF_P, PROOF_Z]), z, ZJ);
    assert.deepEqual(run(roster, held, [[ZJ, z]]), { outcome: "identity-conflict", calls: [sha(SJ), sha(P), z] });
    const atP = collideAt(deliver([P, Z, SJ]), sha(P), T);
    assert.deepEqual(run(roster, atP, [[T, sha(P)]]), { outcome: "identity-conflict", calls: [sha(SJ), sha(P)] });
  });

  test("collision with a missing pin elsewhere, and behind a missing first pin", () => {
    const held = collideAt(deliver([P, Z]), z, ZJ);
    assert.deepEqual(run([entry(K, [J, P]), entry(J, null)], held, [[ZJ, z]]), { outcome: "identity-conflict", calls: [sha(P), z] });
    // A bad first pin (J's, first in Key order) is looked up, fails, and K's pin is still followed.
    assert.deepEqual(
      run([entry(K, [J, P]), entry(J, [K, "66".repeat(32)])], held, [[ZJ, z]]),
      { outcome: "identity-conflict", calls: ["66".repeat(32), sha(P), z] },
    );
  });

  test("a missing first member: the later member is still reached", () => {
    const held = deliver([BOTH, Z]);
    assert.deepEqual(run([entry(K, [J, BOTH])], held, []), { outcome: "incomplete", calls: [sha(BOTH), w, z] });
  });

  test("an observation of M's question is never followed; one listing M's receipt exposes it", () => {
    const aboutM = wrap(J, OBSERVATION, observation(QM, K, "01", [sha(ZM)]));
    const known = new Set([...KNOWN, sha(aboutM)]);
    const rec = recorder(deliver([aboutM, ZM]), known);
    assert.deepEqual(symbolicOutcome(qa, [entry(K, [J, aboutM])], rec.lookup, (r) => r), "incomplete");
    assert.deepEqual(rec.calls, [sha(aboutM)]);
    assert.deepEqual(run([entry(K, [J, P_M])], deliver([P_M, ZM]), []), { outcome: "incomplete", calls: [sha(P_M), sha(ZM)] });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: work

describe("work", () => {
  test("body hashes exclude malformed and repeated bytes but include wrong addresses", () => {
    const held = deliver([P, Z]);
    held.get(z)!.bodies.push(unhex("00"), Z.subarray(0, 100), Z, W);
    const m = new CoverageWork();
    assert.ok(decide([entry(K, [J, P])], held, qa, m).result.ok);
    assert.deepEqual([m.hashes, m.work.hashed, m.ignored, m.repeats], [3, P.length + Z.length + W.length, 3, 1]);
  });

  test("P and Z alone: 2 lookups, 2 body hashes, 2 verifications and 899 candidate octets", () => {
    const m = new CoverageWork();
    const { result } = decide([entry(K, [J, P])], deliver([P, Z]), qa, m);
    assert.ok(result.ok);
    assert.equal(P.length + Z.length + 2 * 167, 899);
    assert.deepEqual([m.lookups, m.hashes, m.work.verifications, m.octets, m.candidates], [2, 2, 2, 899, 4]);
    assert.deepEqual([m.issuers, m.members, m.misses, m.repeats, m.ignored, m.proofs], [1, 1, 0, 0, 0, 2]);
    assert.equal(m.work.bodies, 2);
    assert.equal(m.retained, 899 + 64);
    process.stdout.write(`# coverage work P,Z: ${JSON.stringify(m)}\n`);
  });

  test("P with SJ: 3 lookups and 1,334 octets; P with PJ: 4 lookups and 1,798 octets", () => {
    const a = new CoverageWork();
    decide([entry(K, [J, P]), entry(J, [K, SJ])], deliver([P, Z, SJ]), qa, a);
    assert.deepEqual([a.lookups, a.octets, a.hashes, a.work.verifications], [3, 1_334, 3, 3]);
    const b = new CoverageWork();
    decide([entry(K, [J, P]), entry(J, [K, PJ])], deliver([P, Z, PJ, ZJ]), qa, b);
    assert.deepEqual([b.lookups, b.octets, b.hashes, b.work.verifications], [4, 1_798, 4, 4]);
  });

  test("repeated bodies and proofs: compared to one representative, verified once", () => {
    const m = new CoverageWork();
    const held = snapshot([P, P, Z, Z, Z], [PROOF_P, PROOF_P, PROOF_Z, PROOF_Z, PROOF_Z, cosign(Z), cosign(Z)]);
    const { result } = decide([entry(K, [J, P])], held, qa, m);
    assert.ok(result.ok);
    assert.deepEqual([m.lookups, m.hashes, m.repeats, m.work.verifications, m.proofs], [2, 2, 3, 2, 3]);
    assert.equal(m.octets, 2 * P.length + 3 * Z.length + 7 * 167);
  });

  test("a co-signature is counted and examined by its signer slot, never given to the Ed25519 predicate", () => {
    const m = new CoverageWork();
    decide([entry(K, [J, P])], deliver([P, Z], [cosign(Z), cosign(P)]), qa, m);
    assert.deepEqual([m.work.verifications, m.proofs, m.candidates], [2, 4, 6]);
  });

  describe("all 21 questions at Withdraw", () => {
    const vectors = new URL("../../vectors/alg2/", import.meta.url);
    const file = readFileSync(new URL("handoff/withdrawal.cbor", vectors));
    // receipts §4, first table: the SHA-256 of each q, in order.
    const Q_DIGESTS = [
      "eda0adf7b8bf5b7e7e425cc8dac18a7f6c7b2328fafe9345650f6b3b13d570c6", "08c373d1b767878fda3c944b2f4fe57d338d17f55ec683ba9a6ecc91a00dea21",
      "b2e03e122a59c15ffdae6a6a83ebd3af0749e9148dd5adeae1050344619da17d", "66b84b048f886cea7aaddfc318c90ddf9d0d0fdc58aadc54ff72a5297b789679",
      "5bd8351c7e47bdfcc303f74b70ceab39d53e3ede4f58322316a1f9f0bbe70ff8", "b5f7656590094f85aa49df2995769d627fcf046720fe687ca6ca359c4b076c39",
      "e6fddfae351146bab3be378fb3c1cd63801ba821aa09db0b885e0e12640cc55b", "e5cff2b8d0f7b15db035ff4cddb18625da7658aec2746dd4722e0c21887fd6f0",
      "5b978ccfd84f051d187f7cdb57509ada8f1a37152d8c4bedb8e33ba15684fcbf", "5a338cf72faf9a4c615ab66554fef437bb78362c998bd2efeaa3a93b0dfb1a78",
      "2ec909e5389645f7730708b287a6aa2f562eb45edf9cf891a9cb79c87772f4a0", "c0fc5b2243d318124f16379cc14e53184a0097609775238b96ba7d6a82f195f6",
      "4d343e34df76144764a50378c006e486d3dbc2a0b96d037d80294fa8526caeaa", "05224f762ed32b64fa52d89a76b261f35ae3fbebcf5cd99a65a77143a8bf9658",
      "ed2677def4d356ba80a19c885b119378646d3e39d4cab5a135dec7056221c023", "73254cbd30da58078be6569c1ee561a1435f8ca796df917d023dbe83341e63f1",
      "c9527e62ade66d969aa50faedcd6858ad20d4e50988e174aea67d52de3ad1607", "0843eb4cb005c8dd3955d9481e63bf3871ba6d76a4c7f9499886ef265695e052",
      "37729d2f277622810623e422c0c5a2f2dc134f05336c87f9ed81fc9f417fe3f0", "75bedcb0d33b869ea11169448ca93ddb81ac9c793ee532e3a2f34c7b52204706",
      "0501deb296865adc6985d6e0a4e7badb2f755f17676a0cd08fb8d46636e0d8e3",
    ];
    const EMPTY = new Set([D, E, "76e5969c58effe6ab6a323d5c8e138e04d7fe508bcc111eb8e7575ff0eada416"]);

    // Transcription by hand: split the file (16 §2: an array of byte strings after the domain
    // and binding) without the witness, then recognize each body by its fixed outer prefix.
    function members(bytes: Uint8Array): Uint8Array[] {
      // 16 §1: ["rhizomatic.file", 2, "preview.1", [member Bstr, ...]].
      const lead = unhex("84" + tx("rhizomatic.file") + "02" + tx("preview.1"));
      assert.equal(hex(bytes.subarray(0, lead.length)), hex(lead));
      let at = lead.length;
      const head = (major: number): number => {
        assert.equal(bytes[at]! >> 5, major);
        const ai = bytes[at]! & 0x1f;
        at += 1;
        if (ai < 24) return ai;
        let n = 0;
        for (let i = 0; i < 1 << (ai - 24); i += 1) n = n * 256 + bytes[at++]!;
        return n;
      };
      const out: Uint8Array[] = [];
      for (let i = 0, count = head(4); i < count; i += 1) {
        const n = head(2);
        out.push(bytes.subarray(at, at + n));
        at += n;
      }
      assert.equal(at, bytes.length);
      return out;
    }
    const prefix = (who: string, role: string) =>
      clean(ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(who), NULL, NULL, NULL, "81").slice(0) +
        "83" + tx(role) + "83" + "03" + tx(CBOR));
    const all = members(file);
    const observations = new Map<string, Uint8Array>(); // by q hex
    const receipts = new Map<string, Uint8Array>(); // by Ref
    for (const m of all) {
      const h = hex(m);
      if (h.startsWith(prefix(J, OBSERVATION))) {
        const inner = h.slice(prefix(J, OBSERVATION).length + 4, -2); // 58xx head, trailing null context
        const q = inner.slice(2, -2 * 71);
        assert.equal(inner.slice(-2 * 71), clean(bs(K) + bs("01") + "81" + "5820") + inner.slice(-64));
        observations.set(q, m);
      } else if (h.startsWith(prefix(K, COVERAGE))) receipts.set(sha(m), m);
    }
    // The evaluation's last field: an array of the 42 proofs, each a 167-octet byte string.
    const evaluation = all.find((m) => sha(m) === "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492")!;
    const tail = evaluation.subarray(evaluation.length - (2 + 42 * 169));
    assert.equal(hex(tail.subarray(0, 2)), "982a");
    const proofs = new Map<string, Uint8Array>(); // by the Ref in the proof
    for (let i = 0; i < 42; i += 1) {
      const item = tail.subarray(2 + i * 169, 2 + (i + 1) * 169);
      assert.equal(hex(item.subarray(0, 2)), "58a7");
      const proof = item.subarray(2);
      proofs.set(hex(proof.subarray(69, 101)), proof);
    }

    const questions = Q_DIGESTS.map((digest) => {
      const q = [...observations.keys()].find((k) => sha(unhex(k)) === digest)!;
      assert.ok(q, digest);
      const o = observations.get(q)!;
      const r = hex(o.subarray(o.length - 33, o.length - 1));
      const rc = receipts.get(r)!;
      assert.ok(rc, "the listed receipt is in the file");
      assert.ok(hex(rc).includes(`83${q}01`), "the receipt answers q with qualification 1");
      return { q, pin: sha(o), o, rc, answer: hex(rc.subarray(rc.length - 33, rc.length - 1)) };
    });

    test("transcription: the 21 pins in table order and the 42 bodies and proofs take 18,339 octets", () => {
      assert.equal(observations.size, 21);
      assert.equal(receipts.size, 21); // ZM of §5 is the receipt for M's question about n
      const pins = Buffer.concat(questions.map((x) => unhex(x.pin)));
      assert.equal(pins.length, 672);
      assert.equal(sha(pins), "dc40ac056310fb3baee6956cbb9f7b1cbdb5785fed0ba13e8d7eaee8c237b164");
      const octets = questions.reduce((n, x) => n + x.o.length + x.rc.length, 0) + 42 * 167;
      assert.equal(octets, 18_339);
      assert.equal(questions.filter((x) => EMPTY.has(x.answer)).length, 8);
      for (const x of questions) assert.ok(proofs.has(x.pin) && proofs.has(sha(x.rc)));
    });

    test("each question separately: complete, qualification 1, 42 lookups and verifications", () => {
      const m = new CoverageWork();
      const reached: string[] = [];
      let empties = 0;
      for (const x of questions) {
        const held = snapshot([x.o, x.rc], [proofs.get(x.pin)!, proofs.get(sha(x.rc))!]);
        const lookup: Lookup = (ref) => {
          reached.push(hex(ref));
          const h = held.get(hex(ref));
          assert.ok(h, "no response or proof-index lookup");
          return { bodies: h.bodies, proofs: h.proofs };
        };
        const r = decideCoverage(request(x.q), [entry(K, [J, x.pin])], lookup, m);
        assert.ok(r.ok);
        const f = inspectCoverage(r.coverage);
        assert.deepEqual([f.disposition, f.qualification, hex(f.digest!)], ["complete", 1, x.answer]);
        if (EMPTY.has(hex(f.digest!))) empties += 1;
      }
      assert.deepEqual([m.lookups, m.work.verifications, m.octets, empties], [42, 42, 18_339, 8]);
      assert.deepEqual(reached, questions.flatMap((x) => [x.pin, sha(x.rc)]));
    });

    test("withholding only P's author proof leaves only A's question at n incomplete", () => {
      const pRef = sha(P);
      const outcomes = questions.map((x) => {
        const held = snapshot([x.o, x.rc], [proofs.get(x.pin)!, proofs.get(sha(x.rc))!].filter((p) => hex(p.subarray(69, 101)) !== pRef));
        return decideCoverage(request(x.q), [entry(K, [J, x.pin])], recorder(held, new Set(held.keys())).lookup).ok;
      });
      assert.deepEqual(outcomes.map((ok, i) => (ok ? null : i)).filter((i) => i !== null), [17]);
      assert.equal(questions[17]!.pin, pRef);
      const zProof = proofs.get(z)!;
      assert.equal(hex(zProof), hex(PROOF_Z));
      const v = verifyProof(Z, zProof);
      assert.ok(v.ok && v.supportsAuthor); // its receipt still verifies
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: local ceilings, exactly and one over

describe("local ceilings", () => {
  test("roster: 1,024 entries fit; 1,025 stop before any entry is read", () => {
    assert.equal(MAX_ROSTER, 1_024);
    const roster = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ issuer: unhex(i.toString(16).padStart(64, "0")), pin: null }));
    const never: Lookup = () => assert.fail("no lookup");
    assert.deepEqual(decideCoverage(qa, roster(1_024), never), { ok: false, reason: "incomplete" });
    const over = roster(1_025);
    Object.defineProperty(over, 0, { get: () => assert.fail("read after the count") });
    assert.throws(() => decideCoverage(qa, over, never), ExecutionLimit);
  });

  test("candidates: P and Z with 4,092 empty proofs fit; one more stops before Z's entries are read", () => {
    assert.equal(MAX_CANDIDATES, 4_096);
    const empties = (n: number) => Array.from({ length: n }, () => new Uint8Array(0));
    const fits = deliver([P, Z], []);
    fits.get(z)!.proofs.push(...empties(4_092));
    const m = new CoverageWork();
    const r = decide([entry(K, [J, P])], fits, qa, m);
    assert.ok(r.result.ok);
    assert.deepEqual([m.candidates, m.work.verifications], [4_096, 2]);
    const lookup: Lookup = (ref) => {
      if (hex(ref) === sha(P)) return { bodies: [P], proofs: [PROOF_P] };
      const bodies = [Z];
      Object.defineProperty(bodies, 0, { get: () => assert.fail("read Z's entries") });
      return { bodies, proofs: [PROOF_Z, ...empties(4_093)] };
    };
    assert.throws(() => decideCoverage(qa, [entry(K, [J, P])], lookup), ExecutionLimit);
  });

  test("octets: a last malformed proof of 16,777,216 − 899 octets fits; one more stops", () => {
    assert.equal(MAX_CANDIDATE_OCTETS, 16_777_216);
    for (const extra of [0, 1]) {
      const big = new Uint8Array(MAX_CANDIDATE_OCTETS - 899 + extra);
      const held = deliver([P, Z]);
      held.get(z)!.proofs.push(big); // last
      const m = new CoverageWork();
      if (extra === 0) {
        const r = decide([entry(K, [J, P])], held, qa, m);
        assert.ok(r.result.ok);
        assert.equal(m.octets, MAX_CANDIDATE_OCTETS);
        assert.ok(m.work.copied < 2 * 1_000_000, "the malformed proof is never copied");
      } else {
        assert.throws(() => decide([entry(K, [J, P])], held, qa, m), ExecutionLimit);
      }
    }
  });

  test("members: eligible lists of 1 and 65,535 absent Refs fit; 1 and 65,536 stop before the second list", () => {
    assert.equal(MAX_FOLLOWED, 65_536);
    const member = (i: number) => i.toString(16).padStart(64, "0");
    // J's list (first in Key order), by observer K: one absent Ref above every listed integer.
    const one = wrap(K, OBSERVATION, observation(QA, J, "41", ["ff".repeat(32)]));
    for (const n of [65_535, 65_536]) {
      const many = wrap(J, OBSERVATION, observation(QA, K, "42", Array.from({ length: n }, (_, i) => member(i))));
      const held = deliver([one, many]);
      let lookups = 0;
      const lookup: Lookup = (ref) => {
        lookups += 1;
        const h = held.get(hex(ref));
        return h === undefined ? null : { bodies: h.bodies, proofs: h.proofs };
      };
      const roster = [entry(K, [J, many]), entry(J, [K, one])];
      if (n === 65_535) {
        assert.deepEqual(decideCoverage(qa, roster, lookup), { ok: false, reason: "incomplete" });
        assert.equal(lookups, 2 + 1 + 65_535);
      } else {
        assert.throws(() => decideCoverage(qa, roster, lookup), ExecutionLimit);
        assert.equal(lookups, 3); // J's pin, its one member, K's pin; no member of K's list
      }
    }
  });

  test("fraction budget: q inside the observation spends 1,048,576 units; inside the receipt it stops", () => {
    const x = 1n << 8184n;
    const tREC = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
    const q = ar(
      tx("rhizomatic.request"), "02", tx("preview.1"), bs("53"), bs("01"), bs("50"), "80", NULL, tx("incoming"),
      ar(tREC(["target", "0a"]), ar(ar("01", int(x), int(x + 1n)))),
    );
    const expected = decodeRequest(unhex(q), new RequestWork());
    assert.ok(expected.ok);
    const rcpt = wrap(K, COVERAGE, receipt(q, "01", D));
    const obs = wrap(J, OBSERVATION, observation(q, K, "01", [sha(rcpt)]));
    const held = deliver([obs, rcpt]);
    const m = new CoverageWork();
    const calls: string[] = [];
    const lookup: Lookup = (ref) => {
      calls.push(hex(ref));
      return held.get(hex(ref)) ?? null;
    };
    assert.throws(() => decideCoverage(expected.request, [entry(K, [J, obs])], lookup, m), ExecutionLimit);
    assert.equal(m.work.fractions, FRACTION_BUDGET);
    assert.deepEqual(calls, [sha(obs), sha(rcpt)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named faults. Each test catches one named mutant and passes alone on the original.

describe("named faults", () => {
  test("fault: treating a missing pin as silence", () => {
    assert.deepEqual(decide([entry(K, [J, P]), entry(J, null)], deliver([P, Z])).result, { ok: false, reason: "incomplete" });
  });

  test("fault: following an unauthenticated observation", () => {
    const { result, calls } = decide([entry(K, [J, P])], snapshot([P, Z], [PROOF_Z]));
    assert.deepEqual([result, calls], [{ ok: false, reason: "incomplete" }, [sha(P)]]);
  });

  test("fault: accepting an observation about another issuer", () => {
    assert.deepEqual(decide([entry(K, [J, P]), entry(J, [J, S2])], deliver([P, Z, S2])).result, { ok: false, reason: "incomplete" });
  });

  test("fault: accepting an expected signer in place of the claimed author", () => {
    const held = snapshot([SELF, Z], [author(SELF), cosign(SELF), PROOF_Z]);
    assert.deepEqual(decide([entry(K, [J, SELF])], held).result, { ok: false, reason: "incomplete" });
  });

  test("fault: accepting another question's receipt", () => {
    assert.deepEqual(decide([entry(K, [J, P_M])], deliver([P_M, ZM])).result, { ok: false, reason: "incomplete" });
  });

  test("fault: counting a co-signature as authorship", () => {
    const held = snapshot([P, Z, PJ, ZJ], [PROOF_P, author(PJ), author(ZJ), cosign(Z)]);
    assert.deepEqual(decide([entry(K, [J, P]), entry(J, [K, PJ])], held).result, { ok: false, reason: "incomplete" });
  });

  test("fault: keeping only one valid author proof", () => {
    const r = decide([entry(K, [J, P])], deliver([P, Z], [PROOF_Z2])).result;
    assert.ok(r.ok);
    assert.equal(inspectCoverage(r.coverage).issuers[0]!.receipt!.proofs.length, 2);
  });

  test("fault: ignoring a qualification disagreement", () => {
    assert.deepEqual(decide([entry(K, [J, P]), entry(J, [K, UJ])], deliver([P, Z, UJ, QJ])).result, { ok: false, reason: "incomplete" });
  });

  test("fault: ignoring a digest disagreement", () => {
    assert.deepEqual(decide([entry(K, [J, P]), entry(J, [K, VJ])], deliver([P, Z, VJ, DJ])).result, { ok: false, reason: "incomplete" });
  });

  test("fault: stopping before a later conflict", () => {
    const held = deliver([BOTH, Z]);
    held.get(z)!.bodies.push(ZJ);
    const label = (ref: Uint8Array) => (hex(ref) === sha(ZJ) ? unhex(z) : ref);
    assert.equal(symbolicOutcome(qa, [entry(K, [J, BOTH])], recorder(held).lookup, label), "identity-conflict");
  });

  test("fault: verifying every duplicate proof", () => {
    const m = new CoverageWork();
    decide([entry(K, [J, P])], snapshot([P, Z], [PROOF_P, PROOF_P, PROOF_Z, PROOF_Z, PROOF_Z]), qa, m);
    assert.equal(m.work.verifications, 2);
  });
});
