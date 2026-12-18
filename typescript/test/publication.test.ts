// Slice 4.6: admission of one publication (11 §5) and the committed examples of invocations §§5
// and 11. Expected values come from the vector tables; ./publication-fixture.ts builds every body by
// hand.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { bodyHex, CBOR, hex, J, K, message, privateKey, proofOf, SEED_J, SEED_K, sha, signBy, tg, unhex } from "./hand.ts";
import { sign } from "node:crypto";
import {
  BODY, BODY_PIN, DP, KP_PUBLISHED, dropLast, E0, generation3, H, JONE, JONE_PROOF, ONE, P, PIN, POLICY, program, publish, Q, REF, S, TABLE, table,
  TWO, W, ZERO32, type BodyName,
} from "./publication-fixture.ts";
import {
  admitPublication, isPublication, publicationAuthor, publicationBytes, publicationContents, publicationLength, publicationPin,
  publicationPointer, publicationRef, PublicationWork, selectionGraph, selectPublications, type AdmitResult, type SelectResult,
} from "../src/publication.ts";
import { verifyProof } from "../src/proof.ts";
import { graphProgram, programBytes, programPin, resolveProgram } from "../src/program.ts";

const u = unhex;
const outcome = (r: AdmitResult | { ok: boolean; reason?: string; site?: unknown }) =>
  r.ok ? "ok" : "site" in r && r.site !== undefined ? `${r.reason} at ${JSON.stringify(r.site)}` : r.reason!;
const admit = (body: Uint8Array, pin: string, ref: string = sha(body), meter?: PublicationWork) =>
  admitPublication(body, u(ref), u(pin), meter);

describe("invocations §11: what did the author sign?", () => {
  test("all nine bodies and both Branches bodies have the table octets and Refs and admit at their own pins", () => {
    for (const name of Object.keys(TABLE) as BodyName[]) {
      const [octets, ref] = TABLE[name];
      const body = BODY[name];
      assert.equal(body.length, octets, name);
      assert.equal(sha(body), ref, name);
      const r = admit(body, BODY_PIN[name], ref);
      assert.ok(r.ok, name);
      assert.equal(hex(publicationRef(r.publication)), ref);
      assert.equal(hex(publicationPin(r.publication)), BODY_PIN[name]);
      assert.equal(hex(publicationBytes(r.publication)), hex(body));
      assert.equal(publicationLength(r.publication), octets);
      assert.equal(publicationPointer(r.publication), name === "DP" ? 1 : 0);
      assert.equal(hex(publicationAuthor(r.publication)), name === "JP" || name === "DP" || name === "JOne" || name === "JTwo" || name === "JH" ? J : K);
    }
    assert.equal(sha(S), PIN.S);
    assert.equal(sha(W), PIN.W);
    assert.equal(hex(BODY.KP), hex(KP_PUBLISHED));
  });

  test("DP with Q's pin fails invalid-publication; JOne with Two's pin fails invalid-publication", () => {
    assert.equal(outcome(admit(DP, PIN.Q)), "invalid-publication");
    assert.equal(outcome(admit(JONE, PIN.TWO)), "invalid-publication");
  });

  test("W, S and E0 admit, then their programs fail apart from admission", () => {
    for (const [name, x, pin, expected] of [
      ["KW", W, PIN.W, 'invalid-program at [["instructions",0]]'],
      ["KS", S, PIN.S, "invalid-encoding"],
      ["KE0", E0, sha(E0), "invalid-encoding"],
    ] as const) {
      assert.ok(admit(BODY[name], pin).ok, name);
      // Alone as the root program under its own digest.
      assert.equal(outcome(resolveProgram(u(pin), table([x]))), expected, name);
      // Through the selection entry at [].
      const log: string[] = [];
      const r = selectPublications(u(pin), table([x], log), [[[], u(REF[name]), u(pin), BODY[name]]]);
      assert.equal(outcome(r), expected, name);
      assert.deepEqual(log, [pin], name);
    }
  });

  test("the empty contents hash once over zero octets", () => {
    const m = new PublicationWork();
    assert.ok(admit(BODY.KE0, sha(E0), undefined, m).ok);
    assert.equal(m.contentsHashes, 1);
    assert.equal(m.contentsHashedOctets, 0);
    const none = new PublicationWork();
    assert.equal(outcome(admit(BODY.KE0, sha(E0), ZERO32, none)), "address-mismatch");
    assert.equal(none.contentsHashes, 0);
    assert.equal(none.contentsHashedOctets, 0);
  });

  test("the five proofs verify separately, with the table digests and the one co-signature", () => {
    const proofs = [
      ["K", "KP", SEED_K, "803fede3acdc7fe17cabb67a090aa47e3c63b1b1e3a6dc44da4eae507fdb0175", true],
      ["J", "KP", SEED_J, "27190f9fa5a9bd9206fc4c9a32db12c024232d2779aa0b184ab45ff769c99961", false],
      ["J", "DP", SEED_J, "0bb747326b36c4ae472830b43d4b926d9c98af99b4c6b2d64ab1050a90fe2ec5", true],
      ["K", "KW", SEED_K, "37f7ae33961d6b1a381b034f88c78c0f1a1df079a1966552ef266d3925cef431", true],
      ["J", "JOne", SEED_J, "7b5c32a66748e3739ffab70be1ba1d93a0998ce0f915b604e0aa6feb70413c6a", true],
    ] as const;
    for (const [signer, name, seed, digest, author] of proofs) {
      const proof = u(signBy(seed, BODY[name]));
      assert.equal(proof.length, 167);
      assert.equal(sha(proof), digest, `${signer} on ${name}`);
      const v = verifyProof(BODY[name], proof);
      assert.ok(v.ok, `${signer} on ${name}`);
      assert.equal(hex(v.signer), signer === "K" ? K : J);
      assert.equal(v.supportsAuthor, author);
    }
    // J's proof on JOne is the committed proof.
    assert.equal(hex(JONE_PROOF), signBy(SEED_J, JONE));
  });

  test("question 1: J's committed proof for One fails on the edit to Two", () => {
    // The edit at program offset 3633 is the only differing octet and changes the body Ref.
    const diffs: number[] = [];
    for (let i = 0; i < ONE.length; i += 1) if (ONE[i] !== TWO[i]) diffs.push(i);
    assert.deepEqual(diffs, [3633]);
    assert.notEqual(sha(BODY.JTwo), sha(JONE));
    const v = verifyProof(BODY.JTwo, JONE_PROOF);
    assert.deepEqual(v, { ok: false, reason: "address-mismatch" });
    // Admission of JTwo is a separate fact: it admits at its own Ref and Two's pin.
    assert.ok(admit(BODY.JTwo, PIN.TWO).ok);
    // Selecting JOne with its Ref and Two's pin is invalid-publication.
    assert.equal(outcome(selectPublications(u(PIN.TWO), table([TWO, POLICY]), [[[], u(REF.JOne), u(PIN.TWO), JONE]])), "invalid-publication");
    // JOne with One's pin at [] while resolving Two and its policy is a binding refusal at the root.
    const log: string[] = [];
    assert.equal(outcome(selectPublications(u(PIN.TWO), table([TWO, POLICY], log), [[[], u(REF.JOne), u(PIN.ONE), JONE]])), "invalid-binding at []");
    assert.deepEqual(log, [PIN.TWO, PIN.POLICY]);
    // Two and its policy supplied directly with no publication succeed.
    assert.ok(selectPublications(u(PIN.TWO), table([TWO, POLICY]), []).ok);
    // One with its publication succeeds.
    const one = selectPublications(u(PIN.ONE), table([ONE, POLICY]), [[[], u(REF.JOne), u(PIN.ONE), JONE]]);
    assert.ok(one.ok);
  });

  test("the program pin in place of the Ref in the signed message gives invalid-proof", () => {
    const signed = sign(null, message(K, PIN.P), privateKey(SEED_K)).toString("hex");
    const proof = u(proofOf(K, REF.KP, signed));
    assert.equal(hex(proof).slice(0, 2 * 101), signBy(SEED_K, BODY.KP).slice(0, 2 * 101));
    assert.deepEqual(verifyProof(BODY.KP, proof), { ok: false, reason: "invalid-proof" });
  });

  test("question 2: K can sign a publication whose program cannot run", () => {
    const proof = u(signBy(SEED_K, BODY.KW));
    const v = verifyProof(BODY.KW, proof);
    assert.ok(v.ok && v.supportsAuthor);
    assert.ok(admit(BODY.KW, PIN.W).ok);
    assert.equal(outcome(selectPublications(u(PIN.W), table([W]), [[[], u(REF.KW), u(PIN.W), BODY.KW]])), 'invalid-program at [["instructions",0]]');
  });

  test("a missing root and a missing policy refuse despite admission", () => {
    const sel = [[[], u(REF.JOne), u(PIN.ONE), JONE]] as const;
    assert.equal(outcome(selectPublications(u(PIN.ONE), table([POLICY]), sel)), "invalid-program at []");
    assert.equal(outcome(selectPublications(u(PIN.ONE), table([ONE]), sel)), 'invalid-program at [["imports",0]]');
  });
});

/** The original program pointer with fields varied, the Ref recomputed. */
const kp = (pointers: Parameters<typeof bodyHex>[0]["pointers"]) => unhex(bodyHex({ author: K, pointers }));
const PROGRAM = program(P);

describe("invocations §11: varying KP", () => {
  test("each changed designated shape is ordinary data and fails invalid-publication", () => {
    const cases: [string, Uint8Array][] = [
      ["role example", kp([["example", PROGRAM[1], null]])],
      ["role with U+FEFF", kp([["﻿rhizomatic.program", PROGRAM[1], null]])],
      ["media application/CBOR", kp([["rhizomatic.program", tg.bytes("application/CBOR", hex(P)), null]])],
      ["media with U+FEFF", kp([["rhizomatic.program", tg.bytes("﻿application/cbor", hex(P)), null]])],
      ["contents the raw pin", kp([["rhizomatic.program", tg.bytes(CBOR, PIN.P), null]])],
      ["a Ref target with context", kp([["rhizomatic.program", tg.ref(REF.KP), "lab"]])],
      ["a second identical designated pointer", kp([PROGRAM, PROGRAM])],
      ["a Bool designated pointer after", kp([PROGRAM, ["rhizomatic.program", tg.bool(true), null]])],
      ["a Bool designated pointer before", kp([["rhizomatic.program", tg.bool(true), null], PROGRAM])],
    ];
    for (const [what, body] of cases) {
      assert.notEqual(sha(body), REF.KP, what);
      assert.equal(outcome(admit(body, PIN.P)), "invalid-publication", what);
      // With the original Ref the reader's address-mismatch comes first.
      assert.equal(outcome(admit(body, PIN.P, REF.KP)), "address-mismatch", what);
      // The selection entry gives the same refusals before any lookup.
      const log: string[] = [];
      assert.equal(outcome(selectPublications(u(PIN.P), table([P], log), [[[], u(sha(body)), u(PIN.P), body]])), "invalid-publication", what);
      assert.equal(outcome(selectPublications(u(PIN.P), table([P], log), [[[], u(REF.KP), u(PIN.P), body]])), "address-mismatch", what);
      assert.deepEqual(log, [], what);
    }
    // The unchanged body selects P.
    assert.equal(outcome(selectPublications(u(PIN.P), table([P]), [[[], u(REF.KP), u(PIN.P), BODY.KP]])), "ok");
  });

  test("context on the Bytes pointer or empty media is invalid-body even with the old Ref; then unsupported; then invalid-encoding", () => {
    for (const [what, body] of [
      ["context lab", kp([["rhizomatic.program", PROGRAM[1], "lab"]])],
      ["empty media", kp([["rhizomatic.program", tg.bytes("", hex(P)), null]])],
    ] as const) {
      assert.equal(outcome(admit(body, PIN.P)), "invalid-body", what);
      assert.equal(outcome(admit(body, PIN.P, REF.KP)), "invalid-body", what);
      const g3 = generation3(body);
      assert.equal(outcome(admit(g3, PIN.P)), "unsupported", what);
      assert.equal(outcome(admit(g3, PIN.P, REF.KP)), "unsupported", what);
      assert.equal(outcome(admit(dropLast(g3), PIN.P, REF.KP)), "invalid-encoding", what);
    }
  });

  test("an unrelated pointer after or before the designated one gives distinct Refs at the unchanged pin", () => {
    const extra = ["topic", tg.text("lab"), null] as const;
    const after = kp([PROGRAM, extra]);
    const before = kp([extra, PROGRAM]);
    assert.notEqual(sha(after), sha(before));
    for (const [body, position] of [[after, 0], [before, 1]] as const) {
      const r = admit(body, PIN.P);
      assert.ok(r.ok);
      assert.equal(publicationPointer(r.publication), position);
      assert.equal(hex(publicationPin(r.publication)), PIN.P);
      assert.equal(hex(publicationContents(r.publication)), hex(P));
    }
  });

  test("a last-octet change to each expected digest, and a malformed body with a wrong Ref", () => {
    const flip = (h: string) => h.slice(0, 62) + ((parseInt(h.slice(62), 16) ^ 1).toString(16).padStart(2, "0"));
    assert.equal(outcome(admit(BODY.KP, PIN.P, flip(REF.KP))), "address-mismatch");
    assert.equal(outcome(admit(BODY.KP, flip(PIN.P))), "invalid-publication");
    // Bad contents and a wrong Ref: the reader decides first.
    assert.equal(outcome(admit(publish(K, Q), PIN.P, ZERO32)), "address-mismatch");
    assert.equal(outcome(admit(dropLast(publish(K, Q)), PIN.P, ZERO32)), "invalid-encoding");
    assert.equal(outcome(admit(new Uint8Array(0), PIN.P, ZERO32)), "invalid-encoding");
  });

  test("admission needs no proof, parses no contents and inspects every pointer once", () => {
    const m = new PublicationWork();
    const r = admit(DP, PIN.P, undefined, m);
    assert.ok(r.ok);
    assert.equal(m.pointerVisits, 3);
    assert.equal(m.assertionHashes, 1);
    assert.equal(m.assertionHashedOctets, 384);
    assert.equal(m.contentsHashes, 1);
    assert.equal(m.contentsHashedOctets, P.length);
    assert.equal(m.admissions, 1);
    assert.equal(m.admitted, 1);
    assert.equal(m.lookups, 0);
    assert.ok(isPublication(r.publication));
  });
});

describe("invocations §5: admission before program framing", () => {
  const Ht = dropLast(H);
  const pinHt = sha(Ht);
  const kpAt = (path: bigint[], pin: string = PIN.P, ref: string = REF.KP, body: Uint8Array = BODY.KP) => [path, u(ref), u(pin), body] as const;

  test("the six rows", () => {
    const run = (root: string, items: Uint8Array[], choices: readonly (readonly [bigint[], Uint8Array, Uint8Array, Uint8Array])[]) => {
      const log: string[] = [];
      return { r: outcome(selectPublications(u(root), table(items, log), choices)), log };
    };
    assert.deepEqual(run(PIN.H, [H, P], [kpAt([1n])]), { r: "invalid-binding at []", log: [PIN.H, PIN.P] });
    assert.deepEqual(run(PIN.H, [H, P], [kpAt([])]), { r: "invalid-binding at []", log: [PIN.H, PIN.P] });
    assert.deepEqual(run(pinHt, [Ht, P], [kpAt([0n], PIN.P, ZERO32)]), { r: "address-mismatch", log: [] });
    assert.deepEqual(run(pinHt, [Ht, P], [kpAt([0n])]), { r: "invalid-encoding", log: [pinHt] });
    assert.deepEqual(run(pinHt, [Ht, P], [kpAt([0n], PIN.P, sha(dropLast(BODY.KP)), dropLast(BODY.KP))]), { r: "invalid-encoding", log: [] });
    for (const order of [0, 1]) {
      const a = kpAt([], PIN.P, ZERO32);
      const b = kpAt([0n], PIN.Q);
      assert.deepEqual(run(PIN.H, [H, P], order === 0 ? [a, b] : [b, a]), { r: "address-mismatch", log: [] });
    }
    // The control: the selection at [0] binds.
    const ok = selectPublications(u(PIN.H), table([H, P]), [kpAt([0n])]);
    assert.ok(ok.ok);
    assert.equal(hex(programPin(graphProgram(require0(ok), 1))), PIN.P);
  });

  test("the two truncations both give invalid-encoding without a site and differ only in the lookup log", () => {
    const a: string[] = [];
    const b: string[] = [];
    const ra = selectPublications(u(pinHt), table([Ht, P], a), [kpAt([0n], PIN.P, sha(dropLast(BODY.KP)), dropLast(BODY.KP))]);
    const rb = selectPublications(u(pinHt), table([Ht, P], b), [kpAt([0n])]);
    assert.deepEqual(ra, { ok: false, reason: "invalid-encoding" });
    assert.deepEqual(rb, { ok: false, reason: "invalid-encoding" });
    assert.deepEqual(a, []);
    assert.deepEqual(b, [pinHt]);
  });

  test("the publication and the supplied program stay separate", () => {
    const r = selectPublications(u(PIN.H), table([H, P]), [kpAt([0n])]);
    assert.ok(r.ok);
    const graph = require0(r);
    const contents = publicationContents(admitOk(BODY.KP, PIN.P));
    assert.equal(hex(programBytes(graphProgram(graph, 1))), hex(contents));
    assert.notEqual(programBytes(graphProgram(graph, 1)), contents);
  });
});

function require0(r: SelectResult) {
  assert.ok(r.ok);
  return selectionGraph(r.selection);
}
function admitOk(body: Uint8Array, pin: string) {
  const r = admit(body, pin);
  assert.ok(r.ok);
  return r.publication;
}
