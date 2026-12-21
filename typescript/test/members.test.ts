// Slice 4.21 (docs/alg2/4-21-file-members.md), evidence items 1 and 3: every member kind of
// spec/alg2/16-files.md §2 through one dispatch, in a file, in claim receipt and at the AT boundary.
//
// Derivations (for transfer to the independent Rust export). Inputs are the hand-assembled members
// of ./members-fixture.ts. Expected kinds, lengths, member digests, file digests and refusals are
// transcribed from vectors/alg2/files.md §§1–4, with each handle field taken from the vector that
// defines the item: the Replay names the evaluation and Basis digests (replay.md §1), the evaluation
// names its root invocation (replay.md §1), the call names C as its parent at instruction 0
// (invocations.md §1), the Basis and the root pin P (basis.md §1, replay.md §1), the loss report's
// before side observes the Start candidates by digest (handoff/loss.cbor read by hand: its first
// side record carries One's pin c60fb884…, labels "verdicts" and "support", unit "mapping Ref" and
// Candidates digest 2e5459b5…, which is member 3). Digests of hand-assembled octets are computed
// with node:crypto, never with the witness.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCarrier, COLLECTION, inspectDelivery, prepareRecord, type Delivery } from "../src/at.ts";
import { checkJsonCarrier, inspectJsonDelivery, prepareJsonRecord } from "../src/at-json.ts";
import { callInstruction, callParent, identityDigest, identityLength, invocationLevel, invocationPin } from "../src/invocation.ts";
import { basisDigest, basisPin } from "../src/basis.ts";
import {
  encodeFile,
  inspectFile,
  inspectMember,
  memberMeters,
  readFile,
  receiveClaim,
  ExecutionLimit,
  Work,
  type InspectResult,
  type MemberOutcome,
} from "../src/file.ts";
import { programImport, programPin, resolveProgram } from "../src/program.ts";
import { evaluationInvocation, replayBasis, replayEvaluation, replayItemDigest, replayItemLength } from "../src/replay.ts";
import { inspectRequest } from "../src/request.ts";
import { resultDigest, resultForm, resultLength } from "../src/result.ts";
import { supportDigest, supportOutcome, supportSide } from "../src/support.ts";
import { inspectValue } from "../src/value.ts";
import {
  A,
  A_REF,
  BASIS_DIGEST,
  BATCH_PROGRAM,
  LIMIT_PROGRAM,
  C_DIGEST,
  CLAIM,
  CLAIM_SHA,
  DEEPER,
  EDITED,
  EDITED_SHA,
  EVALUATION_DIGEST,
  fileOf,
  FILTER,
  FILTER_SHA,
  h,
  hx,
  KEY_K,
  MIXED,
  MIXED_BY_HAND,
  MIXED_SHA,
  P,
  PARENT,
  PROFILE,
  PROGRAM,
  PROGRAM_BAD,
  PROGRAM_PIN,
  REPLAY,
  ROOT,
  ROOT_DIGEST,
  sha,
  SHORT,
  shortItem,
  sorted,
  splitFile,
  TABLE,
  tx,
  TWELVE,
  WHERE_ONLY,
  WHERE_SITE,
  BASIS,
  CALL,
  EVALUATION,
  once,
} from "./members-fixture.ts";

const kindOf = (o: MemberOutcome): string => (o.kind === "refused" ? o.reason : o.kind);
const kinds = (r: InspectResult): unknown => (r.ok ? r.members.map(({ outcome }) => kindOf(outcome)) : r.reason);
const EXPECTED_KINDS = TABLE.map(([kind]) => kind);

// ---------------------------------------------------------------------------------------------
// Evidence item 1

describe("mixed.cbor rebuilt from the two files and five standalone items (files.md §4)", () => {
  test("filter.cbor and claim.cbor by hand; the twelve members sort into the published order", () => {
    // files.md §2: filter is 85 then Replay, P, evaluation, Basis, root, 539 octets.
    const filter = fileOf(REPLAY, PROGRAM, EVALUATION, BASIS, ROOT);
    assert.equal(hx(filter), hx(FILTER));
    assert.deepEqual([filter.length, sha(filter)], [539, FILTER_SHA]);
    assert.deepEqual([hx(fileOf(P, A)), sha(CLAIM)], [hx(CLAIM), CLAIM_SHA]);
    // The union of the two files' members and the five items, sorted by unsigned octets.
    const union = [...splitFile(CLAIM), ...splitFile(FILTER), TWELVE[0]!, TWELVE[9]!, TWELVE[2]!, TWELVE[3]!, TWELVE[4]!];
    assert.equal(union.length, 12);
    assert.deepEqual(sorted(union).map(hx), TWELVE.map(hx));
    assert.equal(hx(MIXED_BY_HAND), hx(MIXED));
    assert.deepEqual([MIXED.length, sha(MIXED)], [2_198, MIXED_SHA]);
    // 2,143 member octets and 55 framing octets: 28 + 1 for 8c + 26 header octets.
    assert.equal(TABLE.reduce((n, [, , octets]) => n + octets, 0), 2_143);
    assert.equal(TABLE.reduce((n, [, header]) => n + header.length / 2, 0) + 28 + 1, 55);
    for (const [kind, , octets, digest, member] of TABLE) assert.deepEqual([member.length, sha(member)], [octets, digest], kind);
  });

  test("the envelope, the pin and each member: positions, original bytes and twelve kinds", () => {
    const result = inspectFile(MIXED, h(MIXED_SHA));
    assert.ok(result.ok);
    assert.equal(hx(result.digest), MIXED_SHA);
    assert.deepEqual(kinds(result), EXPECTED_KINDS);
    result.members.forEach(({ position, bytes }, i) => {
      assert.equal(position, i);
      assert.equal(hx(bytes), hx(TWELVE[i]!));
    });
    // Reassemble the exact file from the received members.
    assert.equal(hx(encodeFile(result.members.map(({ bytes }) => bytes)).bytes), hx(MIXED));
  });

  test("each of the twelve alone gives the same outcome as in the file", () => {
    TABLE.forEach(([kind, , , , member], i) => assert.equal(kindOf(inspectMember(member)), kind, `position ${i}`));
  });

  test("meaningful fields through each handle; the call's parent is C, not the supplied root", () => {
    const result = inspectFile(MIXED);
    assert.ok(result.ok);
    const at = (i: number) => result.members[i]!.outcome;
    const value = at(0);
    assert.ok(value.kind === "value");
    assert.equal(hx(value.digest), TABLE[0]![3]);
    const inspected = inspectValue(value.value);
    assert.deepEqual(inspected.type, { kind: "set", of: { kind: "number" } });
    assert.deepEqual(inspected.value, [
      { kind: "number", numerator: -1n, denominator: 1n },
      { kind: "number", numerator: 1n, denominator: 2n },
      { kind: "number", numerator: 2n, denominator: 1n },
    ]);
    const replay = at(1);
    assert.ok(replay.kind === "replay");
    assert.deepEqual([hx(replayItemDigest(replay.item)), replayItemLength(replay.item)], [TABLE[1]![3], 98]);
    assert.deepEqual([hx(replayEvaluation(replay.item)), hx(replayBasis(replay.item))], [EVALUATION_DIGEST, BASIS_DIGEST]);
    const call = at(2);
    assert.ok(call.kind === "call");
    assert.deepEqual([hx(callParent(call.identity)), callInstruction(call.identity)], [C_DIGEST, 0n]);
    const root = at(11);
    assert.ok(root.kind === "invocation");
    assert.deepEqual([hx(identityDigest(root.identity)), identityLength(root.identity)], [ROOT_DIGEST, 100]);
    assert.deepEqual([hx(invocationPin(root.identity)), invocationLevel(root.identity)], [PROGRAM_PIN, "replay"]);
    // D names C, absent here. The supplied root is direct P at Replay: no substitute for C.
    assert.notEqual(hx(callParent(call.identity)), hx(identityDigest(root.identity)));
    const start = at(3);
    assert.ok(start.kind === "result");
    assert.deepEqual([resultForm(start.result), resultLength(start.result), hx(resultDigest(start.result))], ["candidates", 647, TABLE[3]![3]]);
    const loss = at(4);
    assert.ok(loss.kind === "support");
    assert.equal(hx(supportDigest(loss.report)), TABLE[4]![3]);
    assert.equal(supportOutcome(loss.report), "changes");
    const before = supportSide(loss.report, "before");
    assert.deepEqual([hx(before.expectedPin), before.verdictLabel, before.supportLabel, before.unit],
      ["c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa", "verdicts", "support", "mapping Ref"]);
    // The before side observes member 3 by digest. The after side's Candidates are not in this file.
    assert.ok(before.observation.form === "candidates" && hx(before.observation.digest) === TABLE[3]![3]);
    const after = supportSide(loss.report, "after").observation;
    assert.ok(after.form === "candidates");
    assert.ok(!TABLE.some(([, , , digest]) => digest === hx(after.digest)));
    const proof = at(5);
    assert.deepEqual(proof, { kind: "proof", ref: h(A_REF), signer: h(KEY_K) });
    const program = at(6);
    assert.ok(program.kind === "program");
    assert.equal(hx(programPin(program.plan)), PROGRAM_PIN);
    const body = at(7);
    assert.ok(body.kind === "body");
    assert.equal(hx(body.ref), A_REF);
    const evaluation = at(8);
    assert.ok(evaluation.kind === "evaluation");
    assert.equal(hx(evaluationInvocation(evaluation.item)), ROOT_DIGEST);
    const request = at(9);
    assert.ok(request.kind === "request");
    const fields = inspectRequest(request.request);
    assert.deepEqual([hx(fields.source), hx(fields.revision), hx(fields.boundary), fields.at, fields.index], ["53", "01", "50", null, "body"]);
    const basis = at(10);
    assert.ok(basis.kind === "basis");
    assert.deepEqual([hx(basisDigest(basis.basis)), hx(basisPin(basis.basis))], [BASIS_DIGEST, PROGRAM_PIN]);
  });

  test("three simultaneous edits: the old pin stops at address-mismatch; the new pin gives all twelve", () => {
    assert.deepEqual([EDITED.length, sha(EDITED)], [2_198, EDITED_SHA]);
    assert.equal(kinds(inspectFile(EDITED, h(MIXED_SHA))), "address-mismatch");
    const result = inspectFile(EDITED, h(EDITED_SHA));
    assert.ok(result.ok);
    const expected = [...EXPECTED_KINDS];
    expected[0] = "invalid-value";
    expected[6] = "invalid-program";
    expected[9] = "invalid-request";
    assert.deepEqual(kinds(result), expected);
    assert.deepEqual(result.members[6]!.outcome, { kind: "refused", reason: "invalid-program", site: WHERE_SITE });
    // The refused members keep their positions and original octets; the set re-encodes exactly.
    assert.deepEqual(result.members.map(({ bytes }) => hx(bytes)), splitFile(EDITED).map(hx));
    assert.equal(hx(encodeFile(result.members.map(({ bytes }) => bytes)).bytes), hx(EDITED));
    // The other nine pass alone too, the Replay and invocation included.
    for (const i of [1, 2, 3, 4, 5, 7, 8, 10, 11]) assert.equal(kindOf(inspectMember(result.members[i]!.bytes)), EXPECTED_KINDS[i]);
  });

  test("files.md §4 check order: twelve short items, then generation 3, then a trailing f6", () => {
    for (const [domain, refusal] of SHORT) {
      const outcome = inspectMember(shortItem(domain));
      assert.equal(kindOf(outcome), refusal, domain);
      if (domain === "rhizomatic.program") assert.deepEqual(outcome, { kind: "refused", reason: "invalid-program", site: [] });
      assert.deepEqual(inspectMember(shortItem(domain, "03")), { kind: "refused", reason: "unsupported" }, domain);
      assert.deepEqual(inspectMember(h(`${hx(shortItem(domain, "03"))} f6`)), { kind: "refused", reason: "invalid-encoding" }, domain);
    }
    // In one file, in table order, sorted as a set would require: each member keeps its own outcome.
    const members = sorted(SHORT.map(([domain]) => shortItem(domain)));
    const result = inspectFile(fileOf(...members));
    assert.ok(result.ok);
    result.members.forEach(({ bytes, outcome }) => {
      const domain = SHORT.find(([d]) => hx(shortItem(d)) === hx(bytes))!;
      assert.equal(kindOf(outcome), domain[1]);
    });
  });

  test("missing and mistyped bindings are unsupported; a wrong generation with bad framing is invalid-encoding", () => {
    for (const [domain] of SHORT) {
      const unsupported = { kind: "refused", reason: "unsupported" };
      assert.deepEqual(inspectMember(h(`81 ${tx(domain)}`)), unsupported, domain);
      assert.deepEqual(inspectMember(h(`82 ${tx(domain)} 02`)), unsupported, domain);
      assert.deepEqual(inspectMember(h(`83 ${tx(domain)} 61 32 ${PROFILE}`)), unsupported, domain); // "2"
      assert.deepEqual(inspectMember(h(`83 ${tx(domain)} 02 49 707265766965772e31`)), unsupported, domain); // Bstr profile
      assert.deepEqual(inspectMember(h(`83 ${tx(domain)} 02 69 707265766965772e32`)), unsupported, domain); // preview.2
      assert.deepEqual(inspectMember(h(`83 ${tx(domain)} 22 ${PROFILE}`)), unsupported, domain); // −3
      const encoding = { kind: "refused", reason: "invalid-encoding" };
      assert.deepEqual(inspectMember(shortItem(domain, "03").subarray(0, 4)), encoding, domain); // truncated
      assert.deepEqual(inspectMember(h(`84 ${tx(domain)} 03 ${PROFILE}`)), encoding, domain); // one item short
    }
  });

  test("both unrecognized domains at generation 3 are invalid-encoding, never unsupported", () => {
    const encoding = { kind: "refused", reason: "invalid-encoding" };
    assert.deepEqual(inspectMember(shortItem("rhizomatic.values", "03")), encoding);
    const claim3 = new Uint8Array(CLAIM);
    assert.equal(claim3[17], 0x02);
    claim3[17] = 0x03; // the file generation
    assert.deepEqual(inspectMember(claim3), encoding);
    const result = inspectFile(fileOf(shortItem("rhizomatic.values", "03"), claim3));
    assert.ok(result.ok);
    assert.deepEqual(kinds(result), ["invalid-encoding", "invalid-encoding"]);
  });

  test("a deeper fault per new reader, from its own vectors", () => {
    for (const [name, member, refusal] of DEEPER) {
      const outcome = inspectMember(member);
      assert.equal(kindOf(outcome), refusal, name);
      if (name === "program") assert.deepEqual(outcome, { kind: "refused", reason: "invalid-program", site: WHERE_SITE });
    }
  });

  test("files.md §3: the malformed program at its actual pin fails at imports[0]/instructions[0] through explicit parent resolution", () => {
    // The uppercase operation under its recomputed pin, and the parent of P expecting that pin.
    const childPin = sha(PROGRAM_BAD);
    const parent = once(PARENT, PROGRAM_PIN, childPin);
    assert.equal(parent.length, 195);
    const file = fileOf(...sorted([parent, PROGRAM_BAD]));
    const result = inspectFile(file);
    assert.ok(result.ok);
    // Inspection checks each program alone: the parent passes, the child fails at its instruction.
    const byBytes = new Map(result.members.map(({ bytes, outcome }) => [hx(bytes), outcome]));
    assert.equal(kindOf(byBytes.get(hx(parent))!), "program");
    assert.deepEqual(byBytes.get(hx(PROGRAM_BAD)), { kind: "refused", reason: "invalid-program", site: WHERE_SITE });
    // Explicit resolution after inspection: look up SHA-256 of the exact member bytes, refused
    // members included (16 §2, Resolution).
    const table = new Map<string, Uint8Array[]>();
    for (const { bytes } of result.members) table.set(sha(bytes), [...(table.get(sha(bytes)) ?? []), bytes]);
    const lookup = (pin: Uint8Array) => table.get(hx(pin)) ?? [];
    const resolved = resolveProgram(h(sha(parent)), lookup);
    assert.deepEqual(resolved, { ok: false, reason: "invalid-program", site: [["imports", 0], ...WHERE_SITE] });
    // Dropping the refused member would wrongly move the fault to the import.
    const dropped = resolveProgram(h(sha(parent)), (pin) => (hx(pin) === childPin ? [] : lookup(pin)));
    assert.deepEqual(dropped, { ok: false, reason: "invalid-program", site: [["imports", 0]] });
    // The same in the edited mixed file: member 6 at its own pin, still at the instruction.
    const edited = inspectFile(EDITED, h(EDITED_SHA));
    assert.ok(edited.ok);
    const member6 = edited.members[6]!.bytes;
    assert.equal(sha(member6), childPin);
    const withMember6 = (pin: Uint8Array) => (hx(pin) === childPin ? [member6] : hx(pin) === sha(parent) ? [parent] : []);
    assert.deepEqual(resolveProgram(h(sha(parent)), withMember6),
      { ok: false, reason: "invalid-program", site: [["imports", 0], ...WHERE_SITE] });
  });

  test("a call can be inspected without its parent, and the root without its program", () => {
    assert.equal(kindOf(inspectMember(CALL)), "call");
    const alone = inspectFile(fileOf(CALL));
    assert.ok(alone.ok);
    assert.deepEqual(kinds(alone), ["call"]);
    assert.deepEqual(kinds(inspectFile(fileOf(ROOT))), ["invocation"]);
    assert.deepEqual(kinds(inspectFile(fileOf(REPLAY))), ["replay"]);
  });

  // Superseded by slice 3.65 (docs/alg2/3-65-census.md): the batch program is an accepted member, and
  // LIMIT_PROGRAM (65 slots, beyond the local limit of 64) is the genuine local stop.
  test("a local stop stops inspection with no result, in a member and in a file; a batch program is accepted (3.65)", () => {
    assert.equal(BATCH_PROGRAM.length, 119);
    assert.equal(kindOf(inspectMember(BATCH_PROGRAM)), "program");
    const both = sorted([A, BATCH_PROGRAM]);
    assert.deepEqual(kinds(inspectFile(fileOf(...both))), both.map((m) => (m === A ? "body" : "program")));
    assert.throws(() => inspectMember(LIMIT_PROGRAM), ExecutionLimit);
    assert.throws(() => inspectFile(fileOf(...sorted([A, LIMIT_PROGRAM]))), ExecutionLimit);
    // A file with its pin checked first: a wrong pin stops before any member.
    assert.equal(kinds(inspectFile(fileOf(LIMIT_PROGRAM), h(MIXED_SHA))), "address-mismatch");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence item 3: claim receipt

describe("claim receipt over all twelve domains (16 §§2–3)", () => {
  const portable = (r: ReturnType<typeof receiveClaim>): unknown =>
    r.ok ? ["ok", r.body === null ? null : hx(r.body), r.verified.map(hx), r.signers.map(hx), r.author, r.pending.map(hx), r.failed.map(hx)] : r;

  test("mixed gives the same answer for A as claim.cbor", () => {
    const expected = ["ok", hx(A), [hx(P)], [KEY_K], true, [], []];
    assert.deepEqual(portable(receiveClaim([CLAIM], h(A_REF))), expected);
    assert.deepEqual(portable(receiveClaim([MIXED], h(A_REF))), expected);
    // Nothing but the one proof naming A is verified; inspection of the rest verifies nothing.
    const work = new Work();
    receiveClaim([MIXED], h(A_REF), work);
    assert.deepEqual([work.verifications, work.bodies, memberMeters(work).attempts], [1, 1, 12]);
  });

  test("the first refusal on the three edits, also after a valid earlier delivery", () => {
    assert.deepEqual(receiveClaim([EDITED], h(A_REF)), { ok: false, reason: "invalid-value", file: 0, member: 0 });
    assert.deepEqual(receiveClaim([CLAIM, EDITED], h(A_REF)), { ok: false, reason: "invalid-value", file: 1, member: 0 });
    assert.deepEqual(receiveClaim([MIXED, EDITED], h(A_REF)), { ok: false, reason: "invalid-value", file: 1, member: 0 });
  });

  test("with only the WHERE edit, the instruction site in claim receipt", () => {
    assert.deepEqual(receiveClaim([WHERE_ONLY], h(A_REF)), { ok: false, reason: "invalid-program", file: 0, member: 6, site: WHERE_SITE });
    assert.deepEqual(receiveClaim([CLAIM, WHERE_ONLY], h(A_REF)), { ok: false, reason: "invalid-program", file: 1, member: 6, site: WHERE_SITE });
    const result = inspectFile(WHERE_ONLY);
    assert.ok(result.ok);
    assert.deepEqual(result.members[6]!.outcome, { kind: "refused", reason: "invalid-program", site: WHERE_SITE });
  });

  test("a malformed publication payload is an ordinary body in receipt", () => {
    // Assertion A with a Bytes target holding a two-item program array with one item present.
    const payload = `82 ${tx("rhizomatic.program")}`;
    const published = once(A, "82 00 f5", `83 03 ${tx("application/cbor")} 54 ${payload}`);
    const result = receiveClaim([fileOf(P, published)], h(sha(published)));
    assert.ok(result.ok);
    assert.deepEqual([result.body !== null && hx(result.body), result.verified.length, result.author], [hx(published), 0, false]);
  });

  // Superseded by slice 3.65: LIMIT_PROGRAM replaces the batch program as the local stop, and the
  // batch program is one more accepted member that leaves the answer for A unchanged.
  test("a local stop after an accepted claim is a local stop for receipt, with no answer; a batch program is accepted (3.65)", () => {
    assert.throws(() => receiveClaim([CLAIM, fileOf(LIMIT_PROGRAM)], h(A_REF)), ExecutionLimit);
    assert.deepEqual(portable(receiveClaim([CLAIM, fileOf(BATCH_PROGRAM)], h(A_REF))), portable(receiveClaim([CLAIM], h(A_REF))));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence item 3: the AT boundary

/** Base32 lowercase, no padding, by one big integer, as at.test.ts: independent of the witness. */
function cidOf(prefix: string, bytes: Uint8Array): string {
  const octets = new Uint8Array([...h(prefix), ...createHash("sha256").update(bytes).digest()]);
  let n = BigInt(`0x${hx(octets)}`) << 2n;
  const digits: string[] = [];
  for (let i = 0; i < 58; i += 1, n >>= 5n) digits.push("abcdefghijklmnopqrstuvwxyz234567"[Number(n & 31n)]!);
  return `b${digits.reverse().join("")}`;
}
const recordCid = (record: Uint8Array): string => cidOf("01711220", record);
const TYPE = "65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031";
const DATA = "a2 64 64617461";
const bstrHead = (n: number): string =>
  n < 24 ? (0x40 + n).toString(16) : n < 0x100 ? `58 ${n.toString(16).padStart(2, "0")}` : `59 ${n.toString(16).padStart(4, "0")}`;
/** 17 §2: the inline data record of one member. */
const inline = (member: Uint8Array): Uint8Array => h(`${DATA} ${bstrHead(member.length)} ${hx(member)} ${TYPE}`);
const deliver = (member: Uint8Array, more: Partial<Delivery> = {}): Delivery => {
  const record = inline(member);
  return { did: "did:plc:research0000000000000000", collection: COLLECTION, key: sha(member), record, cid: recordCid(record), ...more };
};

describe("all twelve domains through the binary and JSON AT APIs (17 §§1–3)", () => {
  test("prepare, check and inspect each member in both representations", () => {
    for (const [kind, , , digest, member] of TABLE) {
      const prepared = prepareRecord(member);
      assert.ok(prepared.ok, kind);
      assert.equal(prepared.outcome.kind, kind);
      assert.equal(prepared.key, digest);
      assert.equal(hx(prepared.record), hx(inline(member)), kind);
      const delivery = deliver(member);
      assert.equal(prepared.cid, delivery.cid);
      const inspected = inspectDelivery(delivery);
      assert.ok(inspected.ok, kind);
      assert.equal(inspected.outcome.kind, kind);
      assert.equal(hx(inspected.member), hx(member));
      const json = prepareJsonRecord(member);
      assert.ok(json.ok, kind);
      assert.equal(json.outcome.kind, kind);
      const viaJson = inspectJsonDelivery({ ...delivery, record: json.json });
      assert.ok(viaJson.ok, kind);
      assert.equal(viaJson.outcome.kind, kind);
      assert.ok(checkJsonCarrier({ ...delivery, record: json.json }).ok);
    }
  });

  test("with only the WHERE edit, the instruction site in AT preparation and delivery", () => {
    assert.deepEqual(prepareRecord(PROGRAM_BAD), { ok: false, reason: "invalid-program", site: WHERE_SITE });
    assert.deepEqual(prepareJsonRecord(PROGRAM_BAD), { ok: false, reason: "invalid-program", site: WHERE_SITE });
    const delivery = deliver(PROGRAM_BAD);
    const checked = checkCarrier(delivery);
    assert.ok(checked.ok);
    const inspected = inspectDelivery(delivery);
    assert.ok(!inspected.ok && inspected.stage === "member");
    assert.equal(inspected.reason, "invalid-program");
    assert.deepEqual(inspected.reason === "invalid-program" && inspected.site, WHERE_SITE);
    // The exact candidate is kept for later pin resolution.
    assert.equal(hx(inspected.candidate), hx(PROGRAM_BAD));
    assert.equal(sha(inspected.candidate), sha(PROGRAM_BAD));
    assert.deepEqual(inspected.carrier, checked.carrier);
  });

  test("each other member refusal keeps the exact candidate after carrier success", () => {
    for (const [name, member, refusal] of DEEPER) {
      const inspected = inspectDelivery(deliver(member));
      assert.ok(!inspected.ok && inspected.stage === "member", name);
      assert.equal(inspected.reason, refusal, name);
      assert.equal(hx(inspected.candidate), hx(member), name);
      const prepared = prepareRecord(member);
      assert.ok(!prepared.ok && prepared.reason === refusal, name);
    }
  });

  test("a bad carrier comes before a bad member", () => {
    const delivery = deliver(PROGRAM_BAD);
    assert.deepEqual(inspectDelivery({ ...delivery, cid: deliver(PROGRAM).cid }), { ok: false, stage: "carrier", reason: "record-mismatch" });
    assert.deepEqual(inspectDelivery({ ...delivery, key: sha(PROGRAM) }), { ok: false, stage: "carrier", reason: "member-mismatch" });
    assert.deepEqual(inspectDelivery({ ...delivery, key: sha(PROGRAM).toUpperCase() }), { ok: false, stage: "carrier", reason: "invalid-location" });
  });

  // Superseded by slice 3.65: the batch program passes; LIMIT_PROGRAM is the local stop.
  test("a program beyond a local limit passes the carrier and then stops locally; a batch program passes (3.65)", () => {
    const delivery = deliver(LIMIT_PROGRAM);
    assert.ok(checkCarrier(delivery).ok);
    assert.throws(() => inspectDelivery(delivery), ExecutionLimit);
    assert.throws(() => prepareRecord(LIMIT_PROGRAM), ExecutionLimit);
    const batch = deliver(BATCH_PROGRAM);
    assert.ok(checkCarrier(batch).ok);
    const inspected = inspectDelivery(batch);
    assert.ok(inspected.ok && inspected.outcome.kind === "program");
    const prepared = prepareRecord(BATCH_PROGRAM);
    assert.ok(prepared.ok && prepared.outcome.kind === "program");
  });

  test("reassembling the twelve candidates from AT gives mixed.cbor", () => {
    const candidates = TWELVE.map((member) => {
      const checked = checkCarrier(deliver(member));
      assert.ok(checked.ok);
      return checked.candidate;
    });
    assert.equal(hx(encodeFile([...candidates].reverse()).bytes), hx(MIXED));
    const read = readFile(MIXED);
    assert.ok(read.ok);
    assert.deepEqual(read.members.map(hx), candidates.map(hx));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence item 3: fresh process loads in different orders

describe("fresh process loads in different orders", () => {
  const src = (name: string) => new URL(`../src/${name}`, import.meta.url).href;
  const mixed = fileURLToPath(new URL("../../vectors/alg2/files/mixed.cbor", import.meta.url));
  const orders = [
    ["file.ts"],
    ["at.ts", "file.ts"],
    ["program.ts", "file.ts"],
    ["basis.ts", "replay.ts", "file.ts"],
    ["replay.ts", "invocation.ts", "file.ts"],
    ["support.ts", "result.ts", "file.ts"],
    ["value.ts", "request.ts", "file.ts"],
    ["at-json.ts", "file.ts"],
  ];
  for (const order of orders) {
    test(`importing ${order.join(", ")} first`, () => {
      const script = [
        ...order.map((name, i) => `const m${i} = await import(${JSON.stringify(src(name))});`),
        `const { inspectFile } = m${order.length - 1};`,
        `const bytes = new Uint8Array((await import("node:fs")).readFileSync(${JSON.stringify(mixed)}));`,
        `const r = inspectFile(bytes);`,
        `process.stdout.write(JSON.stringify(r.members.map((m) => m.outcome.kind)));`,
      ].join("\n");
      const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60_000 });
      assert.equal(run.status, 0, run.stderr);
      assert.deepEqual(JSON.parse(run.stdout), EXPECTED_KINDS);
    });
  }
});
