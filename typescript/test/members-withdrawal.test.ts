// Slice 4.21 (docs/alg2/4-21-file-members.md), evidence item 2 and the withdrawal receipt of item
// 3: open the published exports with public modules alone.
//
// This file is the public consumer. It imports only ../src/<module>.ts entry points and node
// built-ins: no internal module, no test helper, no store, no private key and no decoder written
// for these fixtures. The expectations are transcribed from vectors/alg2/files.md §§2 and 5 and
// vectors/alg2/handoff.md §4. The small envelope walker below only locates each member's octets
// in the original file so that each Ref and digest can be checked against SHA-256 of exactly
// those octets with node:crypto; the consumer never needs it to open a file.
//
// Derivations. withdrawal.cbor holds 54 members, 41,674 member octets and 173 framing octets
// (files.md §5). Positions 0, 1, 2, 51, 52 and 53 are the Replay (98 octets), the imported
// program (937), One (4,311), the evaluation (11,856), the Basis (7,480) and the root
// invocation (461) (handoff.md §4). Positions 3–50 are the 48 assertion bodies. Removing member 1
// removes 937 octets and its three-octet head 59 03a9; the array head 98 36 becomes 98 35, still
// two octets: 41,847 − 940 = 40,907 octets. Inspection verifies no proof: the coverage
// signatures are inside the evaluation and the indexed ones inside the Basis, and no standalone
// proof travels.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { basisDigest, basisLength } from "../src/basis.ts";
import { encodeFile, inspectFile, memberMeters, receiveClaim, Work, type InspectResult } from "../src/file.ts";
import { identityDigest, identityLength, invocationPin } from "../src/invocation.ts";
import { programImport, programImportCount, programPin } from "../src/program.ts";
import { evaluationInvocation, replayBasis, replayEvaluation, replayItemDigest, replayItemLength } from "../src/replay.ts";

const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const unhex = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "hex"));
const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const read = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${path}`, import.meta.url)));

/** [offset, length] of each member's octets in a file: the walker of the comment above. */
function spans(file: Uint8Array): [number, number][] {
  let at = 28; // files.md: the common prefix
  const arg = (): number => {
    const info = file[at]! & 0x1f;
    at += 1;
    if (info < 24) return info;
    let n = 0;
    for (let i = 0; i < 1 << (info - 24); i += 1) n = n * 256 + file[at++]!;
    return n;
  };
  const out: [number, number][] = [];
  for (let i = 0, count = arg(); i < count; i += 1) {
    const n = arg();
    out.push([at, n]);
    at += n;
  }
  assert.equal(at, file.length);
  return out;
}
const kinds = (r: InspectResult): string[] => (r.ok ? r.members.map(({ outcome }) => (outcome.kind === "refused" ? outcome.reason : outcome.kind)) : [r.reason]);

const WITHDRAWAL = read("handoff/withdrawal.cbor");
const WITHDRAWAL_SHA = "fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97";
const IMPORTED_PIN = "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18";
const ONE_PIN = "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa";
const NAMED = {
  invocation: [461, "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c"],
  basis: [7_480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
  evaluation: [11_856, "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492"],
  replay: [98, "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126"],
} as const;

describe("the published exports, opened with public modules alone", () => {
  test("filter.cbor at its digest: Replay, P, evaluation, Basis and root", () => {
    const file = read("files/filter.cbor");
    const result = inspectFile(file, unhex("1e36d0836e0956e90d4aa102f06da5c9f466830852180a79b654381f476af9d3"));
    assert.deepEqual(kinds(result), ["replay", "program", "evaluation", "basis", "invocation"]);
    assert.ok(result.ok);
    assert.deepEqual(result.members.map(({ bytes }) => bytes.length), [98, 110, 76, 116, 100]);
  });

  test("read.cbor at its digest: Replay, R, O, A, C, evaluation, Basis and root", () => {
    const file = read("files/read.cbor");
    assert.equal(file.length, 2_060);
    const result = inspectFile(file, unhex("7feb6b8c81d703d1d90c29d88ce5d4a8b16225f992c3da187c3171548decf9fa"));
    assert.deepEqual(kinds(result), ["replay", "program", "body", "body", "body", "evaluation", "basis", "invocation"]);
    assert.ok(result.ok);
    assert.deepEqual(result.members.map(({ bytes }) => bytes.length), [98, 134, 278, 78, 239, 577, 462, 146]);
    // The Replay names the evaluation and Basis in this file; the evaluation names the root.
    const at = (i: number) => result.members[i]!;
    const replay = at(0).outcome;
    const evaluation = at(5).outcome;
    assert.ok(replay.kind === "replay" && evaluation.kind === "evaluation");
    assert.equal(hex(replayEvaluation(replay.item)), sha(at(5).bytes));
    assert.equal(hex(replayBasis(replay.item)), sha(at(6).bytes));
    assert.equal(hex(evaluationInvocation(evaluation.item)), sha(at(7).bytes));
  });

  test("withdrawal.cbor: all 54 at the file digest, the four named items, both pins and 48 Refs", () => {
    assert.deepEqual([WITHDRAWAL.length, sha(WITHDRAWAL)], [41_847, WITHDRAWAL_SHA]);
    const work = new Work();
    const result = inspectFile(WITHDRAWAL, unhex(WITHDRAWAL_SHA), work);
    assert.ok(result.ok);
    const expected = ["replay", "program", "program", ...Array<string>(48).fill("body"), "evaluation", "basis", "invocation"];
    assert.deepEqual(kinds(result), expected);
    const where = spans(WITHDRAWAL);
    assert.equal(where.reduce((n, [, length]) => n + length, 0), 41_674);
    result.members.forEach(({ position, bytes }, i) => {
      assert.equal(position, i);
      const [offset, length] = where[i]!;
      assert.equal(hex(bytes), hex(WITHDRAWAL.subarray(offset, offset + length)), `member ${i}`);
    });
    const m = (i: number) => result.members[i]!.outcome;
    // The four named items at their published lengths and digests.
    const replay = m(0);
    assert.ok(replay.kind === "replay");
    assert.deepEqual([replayItemLength(replay.item), hex(replayItemDigest(replay.item))], NAMED.replay);
    const evaluation = m(51);
    assert.ok(evaluation.kind === "evaluation");
    assert.deepEqual([replayItemLength(evaluation.item), hex(replayItemDigest(evaluation.item))], NAMED.evaluation);
    const basis = m(52);
    assert.ok(basis.kind === "basis");
    assert.deepEqual([basisLength(basis.basis), hex(basisDigest(basis.basis))], NAMED.basis);
    const root = m(53);
    assert.ok(root.kind === "invocation");
    assert.deepEqual([identityLength(root.identity), hex(identityDigest(root.identity))], NAMED.invocation);
    // The Replay names the evaluation and Basis here; the evaluation names this root; the root pins One.
    assert.deepEqual([hex(replayEvaluation(replay.item)), hex(replayBasis(replay.item))], [NAMED.evaluation[1], NAMED.basis[1]]);
    assert.equal(hex(evaluationInvocation(evaluation.item)), NAMED.invocation[1]);
    assert.equal(hex(invocationPin(root.identity)), ONE_PIN);
    // Both program pins, at their lengths.
    const imported = m(1);
    const one = m(2);
    assert.ok(imported.kind === "program" && one.kind === "program");
    assert.deepEqual([result.members[1]!.bytes.length, hex(programPin(imported.plan))], [937, IMPORTED_PIN]);
    assert.deepEqual([result.members[2]!.bytes.length, hex(programPin(one.plan))], [4_311, ONE_PIN]);
    // Follow One's declared import to the matching pin, found by SHA-256 of a member's exact octets.
    assert.equal(programImportCount(one.plan), 1);
    const pin = hex(programImport(one.plan, 0).pin);
    assert.equal(pin, IMPORTED_PIN);
    assert.deepEqual(result.members.filter(({ bytes }) => sha(bytes) === pin).map(({ position }) => position), [1]);
    // All 48 body Refs: SHA-256 of the exact octets at that position.
    for (let i = 3; i <= 50; i += 1) {
      const body = m(i);
      assert.ok(body.kind === "body", `member ${i}`);
      const [offset, length] = where[i]!;
      assert.equal(hex(body.ref), sha(WITHDRAWAL.subarray(offset, offset + length)), `member ${i}`);
    }
    // Opening the file verifies no proof and runs nothing. It does not verify the Replay.
    assert.equal(work.verifications, 0);
    assert.equal(memberMeters(work).attempts, 54);
  });

  test("without the imported program: 53 members at the new digest; One still passes and its import is unmet", () => {
    const first = inspectFile(WITHDRAWAL);
    assert.ok(first.ok);
    const without = encodeFile(first.members.filter(({ position }) => position !== 1).map(({ bytes }) => bytes)).bytes;
    assert.equal(without.length, 40_907);
    const result = inspectFile(without, unhex(sha(without)));
    assert.ok(result.ok);
    assert.equal(result.members.length, 53);
    const one = result.members[1]!.outcome;
    assert.ok(one.kind === "program");
    assert.equal(hex(programPin(one.plan)), ONE_PIN);
    const pin = hex(programImport(one.plan, 0).pin);
    assert.equal(pin, IMPORTED_PIN);
    assert.deepEqual(result.members.filter(({ bytes }) => sha(bytes) === pin), []);
    assert.deepEqual(kinds(result), ["replay", "program", ...Array<string>(48).fill("body"), "evaluation", "basis", "invocation"]);
  });

  test("receive n from the withdrawal alone, then without n: the Basis proof is no detached proof", () => {
    const n = read("handoff/n.cbor");
    const ref = sha(n);
    assert.equal(ref, "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a");
    const work = new Work();
    const found = receiveClaim([WITHDRAWAL], unhex(ref), work);
    assert.ok(found.ok);
    assert.equal(found.body !== null && hex(found.body), hex(n));
    assert.deepEqual([found.verified, found.signers, found.author, found.pending, found.failed], [[], [], false, [], []]);
    assert.equal(work.verifications, 0);
    const first = inspectFile(WITHDRAWAL);
    assert.ok(first.ok);
    const rest = first.members.filter(({ bytes }) => hex(bytes) !== hex(n));
    assert.equal(rest.length, 53);
    const without = encodeFile(rest.map(({ bytes }) => bytes)).bytes;
    const missing = receiveClaim([without], unhex(ref));
    assert.deepEqual(missing, { ok: true, body: null, verified: [], signers: [], author: null, pending: [], failed: [] });
  });
});
