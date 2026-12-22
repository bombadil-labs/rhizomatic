// Slice 4.21 (docs/alg2/4-21-file-members.md), evidence item 4: work, storage and host inputs of
// member intake, and the one fraction budget shared across every member a Work pays for.
//
// Derivations (for transfer to the independent Rust export).
//
// Charges on mixed.cbor, from each reader's documented single hash of an accepted item: the file
// is hashed once (2,198 octets); the value, Replay, call, result, support report, program (its
// pin), assertion (its Ref), evaluation, Basis and root are each hashed once on acceptance; a
// detached proof is only shaped and a request has no digest. 2,198 + 42 + 98 + 80 + 647 + 540 +
// 110 + 78 + 76 + 116 + 100 = 4,085 octets in 11 hashes. One body is decoded and no proof is
// verified. The only Numbers are the three of the set, each 1 × 1: 3 fraction units. 12 attempts.
//
// The three edits: the refused value, program and request are not hashed, so 2,198 + 98 + 80 +
// 647 + 540 + 78 + 76 + 116 + 100 = 3,933 octets in 9 hashes. The value reader charges −1/1 and
// then the unreduced 2/4, one unit each, and stops: 2 units, kept although the member is refused.
//
// An envelope failure inspects no member: address-mismatch hashes the file once (2,198) and
// invalid-file hashes nothing.
//
// Framing and copies are checked as a sum, not on paper: the intake Work equals the envelope
// read alone plus, per member, the dispatch's framing of the whole member and the work of that
// member's own reader called directly with a fresh meter (an assertion's direct decode already
// includes the one framing pass). No pass is counted twice and none is skipped.
//
// The fraction cases are those of the brief. x = 2^8184; the pair [1,[x,x+1]] costs 1,024 × 1,024
// = 1,048,576 units, the whole allowance; the Number 1/1 costs 1 × 1 = 1. Each heavy member alone
// passes with the whole allowance spent; after the Number 1/1 in one file it stops with one unit
// spent, since 1 + 1,048,576 crosses and a crossing spends nothing. x/(x+2) (gcd 2) costs the same:
// alone a refusal with the whole allowance spent, after 1/1 the same stop with 1 spent.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkCarrier, COLLECTION, inspectCarried, inspectDelivery, prepareRecord, type Delivery } from "../src/at.ts";
import { checkJsonCarrier, inspectJsonDelivery, prepareJsonRecord } from "../src/at-json.ts";
import { decodeAssertion } from "../src/assertion.ts";
import { decodeBasis, BasisWork } from "../src/basis.ts";
import {
  encodeFile,
  ExecutionLimit,
  exportClaim,
  inspectFile,
  inspectMember,
  memberMeters,
  readFile,
  receiveClaim,
  Work,
} from "../src/file.ts";
import { decodeInvocation, identityBytes, InvocationWork } from "../src/invocation.ts";
import { checkProgram, ProgramWork } from "../src/program.ts";
import { decodeReplayItem, replayItemBytes, ReplayWork } from "../src/replay.ts";
import { decodeRequest, RequestWork } from "../src/request.ts";
import { decodeResult, resultBytes, ResultWork } from "../src/result.ts";
import { framed, memberWork } from "../src/restricted.ts";
import { decodeSupport, SupportWork } from "../src/support.ts";
import { decodeValue, ValueWork } from "../src/value.ts";
import {
  A,
  A_REF,
  LIMIT_PROGRAM,
  CALL,
  EDITED,
  EDITED_SHA,
  fileOf,
  h,
  heavy,
  HEAVY_RESULT,
  HEAVY_RESULT_SHA,
  hex,
  MIXED,
  MIXED_SHA,
  NUMBER_HEAVY,
  NUMBER_ONE,
  NUMBERS_BAD,
  ONE_UNIT_BODY,
  REPLAY,
  sha,
  shortItem,
  sorted,
  TABLE,
  TWELVE,
} from "./members-fixture.ts";

const FULL = 1_048_576;
const kindOf = (o: { kind: string; reason?: string }): string => (o.kind === "refused" ? o.reason! : o.kind);
const charges = (w: Work) => ({ hashed: w.hashed, hashes: Work.hashCount(w), bodies: w.bodies, verifications: w.verifications, fractions: w.fractions });

/** The work of one member's own reader, called directly with a fresh meter. */
function direct(kind: string, member: Uint8Array) {
  const pick = (m: { framedOctets: number; framedItems: number; copiedOctets: number; hashedOctets: number; hashes: number; fractions: number }) =>
    ({ framed: m.framedOctets, items: m.framedItems, copied: m.copiedOctets, hashed: m.hashedOctets, hashes: m.hashes, fractions: m.fractions });
  const ofWork = (w: Work) => ({ framed: w.framed, items: w.items, copied: w.copied, hashed: w.hashed, hashes: Work.hashCount(w), fractions: w.fractions });
  const w = new Work();
  switch (kind) {
    case "value": decodeValue(member, undefined, new ValueWork(w)); return ofWork(w);
    case "request": decodeRequest(member, new RequestWork(new ValueWork(w))); return ofWork(w);
    case "program": checkProgram(member, new ProgramWork(new ValueWork(w))); return ofWork(w);
    case "result": decodeResult(member, undefined, new ResultWork(new ValueWork(w))); return ofWork(w);
    case "support": decodeSupport(member, undefined, new SupportWork(new ValueWork(w))); return ofWork(w);
    case "body": decodeAssertion(member, undefined, w); return ofWork(w);
    case "proof": return { framed: 0, items: 0, copied: 0, hashed: 0, hashes: 0, fractions: 0 };
    case "call": case "invocation": {
      const m = new InvocationWork();
      decodeInvocation(kind === "call" ? "call" : "root", member, undefined, m);
      return pick(m);
    }
    case "basis": { const m = new BasisWork(); decodeBasis(member, undefined, m); return pick(m); }
    case "evaluation": case "replay": {
      const m = new ReplayWork();
      decodeReplayItem(kind, member, undefined, m);
      return pick(m);
    }
  }
  throw new Error(kind);
}

describe("attempts and charges", () => {
  test("mixed: 12 attempts, 4,085 octets in 11 hashes, one body, no verification, 3 fraction units", () => {
    const w = new Work();
    assert.ok(inspectFile(MIXED, h(MIXED_SHA), w).ok);
    assert.equal(memberMeters(w).attempts, 12);
    assert.deepEqual(charges(w), { hashed: 4_085, hashes: 11, bodies: 1, verifications: 0, fractions: 3 });
    assert.equal(w.retained, 0);
  });

  test("mixed: framing, copies and hashes are the envelope plus each member's dispatch and its own reader", () => {
    const w = new Work();
    assert.ok(inspectFile(MIXED, undefined, w).ok);
    const envelope = new Work();
    assert.ok(readFile(MIXED, undefined, envelope).ok);
    const sum = { framed: envelope.framed, items: envelope.items, copied: envelope.copied, hashed: envelope.hashed, hashes: Work.hashCount(envelope), fractions: 0 };
    for (const [kind, , , , member] of TABLE) {
      const d = direct(kind, member);
      if (kind !== "body") {
        const head = new Work();
        assert.ok(framed(member, head));
        sum.framed += head.framed;
        sum.items += head.items;
      }
      sum.framed += d.framed;
      sum.items += d.items;
      sum.copied += d.copied;
      sum.hashed += d.hashed;
      sum.hashes += d.hashes;
      sum.fractions += d.fractions;
    }
    assert.deepEqual({ framed: w.framed, items: w.items, copied: w.copied, hashed: w.hashed, hashes: Work.hashCount(w), fractions: w.fractions }, sum);
    // The specialized counts stay on the domain meters of this Work.
    const m = memberMeters(w);
    assert.deepEqual([m.invocation.roots, m.invocation.calls, m.basis.items, m.replay.evaluations, m.replay.replays], [1, 1, 1, 1, 1]);
    assert.deepEqual([m.result.decodings, m.support.decodings, m.program.checks, m.program.accepted], [1, 1, 1, 1]);
    assert.equal(m.request.supplied, 89);
    process.stdout.write(`# mixed intake work: ${JSON.stringify(w)}\n`);
  });

  test("the three edits: 12 attempts, 3,933 octets in 9 hashes, 2 fraction units kept on a refusal", () => {
    const w = new Work();
    const r = inspectFile(EDITED, h(EDITED_SHA), w);
    assert.ok(r.ok);
    assert.equal(memberMeters(w).attempts, 12);
    assert.deepEqual(charges(w), { hashed: 3_933, hashes: 9, bodies: 1, verifications: 0, fractions: 2 });
    // The refused value alone: the same two units.
    const alone = new Work();
    assert.equal(kindOf(inspectMember(NUMBERS_BAD, alone)), "invalid-value");
    assert.equal(alone.fractions, 2);
  });

  test("an envelope failure attempts no member", () => {
    const mismatch = new Work();
    assert.deepEqual(inspectFile(MIXED, h(EDITED_SHA), mismatch), { ok: false, reason: "address-mismatch" });
    assert.equal(memberMeters(mismatch).attempts, 0);
    assert.deepEqual(charges(mismatch), { hashed: 2_198, hashes: 1, bodies: 0, verifications: 0, fractions: 0 });
    const reversed = new Work();
    assert.deepEqual(inspectFile(fileOf(...[...TWELVE].reverse()), undefined, reversed), { ok: false, reason: "invalid-file" });
    assert.equal(memberMeters(reversed).attempts, 0);
    assert.deepEqual(charges(reversed), { hashed: 0, hashes: 0, bodies: 0, verifications: 0, fractions: 0 });
  });

  test("one Work reused: two inspections of mixed add up", () => {
    const w = new Work();
    inspectFile(MIXED, undefined, w);
    inspectFile(MIXED, undefined, w);
    assert.equal(memberMeters(w).attempts, 24);
    assert.deepEqual(charges(w), { hashed: 8_170, hashes: 22, bodies: 2, verifications: 0, fractions: 6 });
  });

  // Superseded by slice 3.65 (docs/alg2/3-65-census.md): LIMIT_PROGRAM replaces the batch program as
  // the later local stop.
  test("a later local stop after an ordinary refusal: no result, the earlier charges and attempts kept", () => {
    const short = shortItem("rhizomatic.program");
    const file = fileOf(...sorted([short, LIMIT_PROGRAM]));
    const w = new Work();
    assert.throws(() => inspectFile(file, undefined, w), ExecutionLimit);
    assert.equal(memberMeters(w).attempts, 2);
    assert.equal(memberMeters(w).program.checkRefusals, 1);
    // Inspection continues past a refusal to reach the stop; receipt stops at the refusal.
    assert.deepEqual(receiveClaim([file], h(A_REF)), { ok: false, reason: "invalid-program", file: 0, member: 0, site: [] });
  });
});

// ---------------------------------------------------------------------------------------------

describe("host inputs and storage", () => {
  test("a subview is read within its own extent; a member subview of the file reads the member", () => {
    const buffer = new Uint8Array(MIXED.length + 20).fill(0xff);
    buffer.set(MIXED, 7);
    const view = buffer.subarray(7, 7 + MIXED.length);
    const r = inspectFile(view, h(MIXED_SHA));
    assert.ok(r.ok);
    assert.deepEqual(r.members.map(({ outcome }) => kindOf(outcome)), TABLE.map(([k]) => k));
    // The call at its place inside the file buffer.
    const offset = hex(MIXED).indexOf(hex(CALL)) / 2;
    const member = MIXED.subarray(offset, offset + CALL.length);
    const outcome = inspectMember(member);
    assert.ok(outcome.kind === "call");
    assert.equal(hex(identityBytes(outcome.identity)), hex(CALL));
  });

  test("changing the input or the returned bytes changes no handle", () => {
    const input = new Uint8Array(MIXED);
    const r = inspectFile(input);
    assert.ok(r.ok);
    input.fill(0);
    for (const { bytes } of r.members) bytes.fill(0);
    const call = r.members[2]!.outcome;
    const replay = r.members[1]!.outcome;
    const result = r.members[3]!.outcome;
    assert.ok(call.kind === "call" && replay.kind === "replay" && result.kind === "result");
    assert.equal(hex(identityBytes(call.identity)), hex(CALL));
    assert.equal(hex(replayItemBytes(replay.item)), hex(REPLAY));
    assert.equal(sha(resultBytes(result.result)), TABLE[3]![3]);
    // A second inspection returns its own copies.
    const again = inspectFile(MIXED);
    assert.ok(again.ok);
    assert.equal(hex(again.members[2]!.bytes), hex(CALL));
    // The member bytes and the handle's bytes share no storage.
    const one = inspectFile(MIXED);
    assert.ok(one.ok && one.members[2]!.outcome.kind === "call");
    const copy = identityBytes(one.members[2]!.outcome.identity);
    one.members[2]!.bytes.fill(1);
    assert.equal(hex(identityBytes(one.members[2]!.outcome.identity)), hex(copy));
  });

  test("shared storage is copied once and checked from that copy", () => {
    const shared = new Uint8Array(new SharedArrayBuffer(MIXED.length));
    shared.set(MIXED);
    const plain = new Work();
    const viaShared = new Work();
    assert.ok(inspectFile(MIXED, undefined, plain).ok);
    const r = inspectFile(shared, h(MIXED_SHA), viaShared);
    assert.ok(r.ok);
    assert.deepEqual(r.members.map(({ outcome }) => kindOf(outcome)), TABLE.map(([k]) => k));
    // The expected digest is copied too: 32 octets.
    assert.equal(viaShared.copied - plain.copied, MIXED.length + 32);
    const member = new Uint8Array(new SharedArrayBuffer(CALL.length));
    member.set(CALL);
    const w = new Work();
    assert.equal(inspectMember(member, w).kind, "call");
    const p = new Work();
    inspectMember(CALL, p);
    assert.equal(w.copied - p.copied, CALL.length);
  });

  test("own properties that shadow length, byteOffset or buffer change nothing", () => {
    const buffer = new Uint8Array(MIXED.length + 8);
    buffer.set(MIXED, 4);
    const view = buffer.subarray(4, 4 + MIXED.length);
    Object.defineProperty(view, "length", { value: 3 });
    Object.defineProperty(view, "byteOffset", { value: 0 });
    Object.defineProperty(view, "buffer", { value: new ArrayBuffer(3) });
    const r = inspectFile(view, h(MIXED_SHA));
    assert.ok(r.ok);
    assert.equal(r.members.length, 12);
    const member = new Uint8Array(CALL);
    Object.defineProperty(member, "length", { value: 1 });
    assert.equal(inspectMember(member).kind, "call");
    const ref = h(A_REF);
    Object.defineProperty(ref, "length", { value: 31 });
    assert.ok(receiveClaim([MIXED], ref).ok);
  });

  test("direct AT inspection reads the true extent and returns the snapshot it inspected", () => {
    const prepared = prepareRecord(CALL);
    assert.ok(prepared.ok);
    const { collection, key, record, cid } = prepared;
    const carried = checkCarrier({ did: "did:plc:x", collection, key, record, cid });
    assert.ok(carried.ok);
    const shadow = () => assert.fail("read a shadowed property");
    for (const key of ["length", "buffer", "byteOffset"]) {
      Object.defineProperty(carried.candidate, key, { get: shadow });
    }
    const ordinary = new Work();
    const first = inspectCarried(carried, ordinary);
    assert.ok(first.ok && first.outcome.kind === "call");
    assert.deepEqual(first.member, CALL);

    const view = new Uint8Array(new SharedArrayBuffer(CALL.length + 2), 1, CALL.length);
    view.set(CALL);
    const shared = new Work();
    const second = inspectCarried({ ...carried, candidate: view }, shared);
    assert.ok(second.ok && second.outcome.kind === "call");
    view.fill(0);
    assert.deepEqual(second.member, CALL);
    assert.equal(shared.copied - ordinary.copied, CALL.length);
    assert.equal(shared.retained - ordinary.retained, CALL.length);
    const refused = inspectCarried({ ...carried, candidate: view }, new Work());
    assert.ok(!refused.ok && refused.stage === "member");
    view.set(CALL);
    assert.deepEqual(refused.candidate, new Uint8Array(CALL.length));
    for (const bad of [new Uint8Array(), new Uint16Array(2), {}]) {
      assert.throws(() => inspectCarried({ ...carried, candidate: bad as never }, new Work()), TypeError);
    }
  });

  test("a detached input and a non-byte input are TypeError", () => {
    const detached = new Uint8Array(CALL);
    structuredClone(detached.buffer, { transfer: [detached.buffer] });
    assert.throws(() => inspectMember(detached), TypeError);
    assert.throws(() => inspectFile(detached), TypeError);
    assert.throws(() => inspectMember(hex(CALL) as never), TypeError);
    assert.throws(() => inspectFile(MIXED, h(MIXED_SHA).subarray(1)), TypeError);
  });

  test("nested charges go one level and reject a longer meter chain", () => {
    const outer = new Work();
    const local = memberWork(outer);
    assert.throws(() => memberWork(local), TypeError);
    Work.chargeFraction(outer, 1, 1);
    assert.throws(() => Work.chargeFraction(local, 1024, 1024), ExecutionLimit);
    assert.deepEqual([local.fractions, outer.fractions], [0, 1]);
    Work.chargeFraction(local, 1, 1);
    assert.deepEqual([local.fractions, outer.fractions], [1, 2]);
  });

  test("a diagnostic getter cannot divert fraction charges to a fresh meter", () => {
    const w = new Work();
    assert.equal(inspectMember(NUMBER_ONE, w).kind, "value");
    const meters = memberMeters(w);
    let reads = 0;
    const replaced = Reflect.defineProperty(meters, "value", {
      get() { reads++; return new ValueWork(); },
    });
    // One unit spent leaves one too few for the second Number.
    assert.throws(() => inspectMember(NUMBER_HEAVY, w), ExecutionLimit);
    assert.deepEqual([replaced, reads, meters.attempts, w.fractions], [false, 0, 2, 1]);
  });

  test("a claim receipt counts its Ref snapshot and the copies it returns", () => {
    const w = new Work();
    const result = receiveClaim([fileOf(A)], h(A_REF), w);
    assert.ok(result.ok);
    // The requested Ref, one envelope member, then the returned body.
    assert.deepEqual([w.copied, w.retained], [32 + 2 * A.length, A.length]);
  });

  test("a forged or linked intake meter is a TypeError before any check, at every entry", () => {
    const outer = new Work();
    const forged = [{}, Object.create(Work.prototype), new Proxy(new Work(), {}), memberWork(outer)] as Work[];
    const record = h(`a2 64 64617461 58 50 ${hex(CALL)} 65 2474797065 78 18 7075622e7268697a6f6d617469632e6f626a656374327031`);
    const delivery: Delivery = { did: "did:plc:x", collection: COLLECTION, key: sha(CALL), record, cid: "b" };
    for (const meter of forged) {
      assert.throws(() => inspectMember(CALL, meter), TypeError);
      assert.throws(() => inspectFile(MIXED, undefined, meter), TypeError);
      assert.throws(() => readFile(MIXED, undefined, meter), TypeError);
      assert.throws(() => receiveClaim([MIXED], h(A_REF), meter), TypeError);
      assert.throws(() => encodeFile([A], meter), TypeError);
      assert.throws(() => exportClaim(A, [], meter), TypeError);
      assert.throws(() => memberMeters(meter), TypeError);
      assert.throws(() => prepareRecord(CALL, meter), TypeError);
      assert.throws(() => prepareJsonRecord(CALL, meter), TypeError);
      assert.throws(() => checkCarrier(delivery, meter), TypeError);
      assert.throws(() => inspectDelivery(delivery, meter), TypeError);
      assert.throws(() => checkJsonCarrier(delivery, meter), TypeError);
      assert.throws(() => inspectJsonDelivery(delivery, meter), TypeError);
      assert.throws(() => inspectCarried({ ok: false, reason: "invalid-record" }, meter), TypeError);
    }
    assert.deepEqual(outer.toJSON(), new Work().toJSON());
  });
});

// ---------------------------------------------------------------------------------------------

describe("one fraction budget across members, files and deliveries", () => {
  test("each heavy member passes alone with the whole allowance", () => {
    for (const [kind, member, octets] of heavy()) {
      assert.equal(member.length, octets, kind);
      const w = new Work();
      assert.equal(kindOf(inspectMember(member, w)), kind);
      assert.equal(w.fractions, FULL, kind);
    }
  });

  test("after the standalone Number 1/1 in one file, each stops with one unit spent", () => {
    for (const [kind, member] of heavy()) {
      const w = new Work();
      assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, member])), undefined, w), ExecutionLimit, kind);
      assert.equal(w.fractions, 1, kind);
      assert.equal(memberMeters(w).attempts, 2, kind);
      // The Number sorts first: the heavy member is the second one attempted.
      assert.equal(hex(sorted([NUMBER_ONE, member])[0]!), hex(NUMBER_ONE));
    }
  });

  test("x/(x+2): alone a domain refusal with the whole allowance; after 1/1 the same stop", () => {
    for (const [kind, member, , refusal] of heavy(true)) {
      const w = new Work();
      assert.equal(kindOf(inspectMember(member, w)), refusal, kind);
      assert.equal(w.fractions, FULL, kind);
      const after = new Work();
      assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, member])), undefined, after), ExecutionLimit, kind);
      assert.equal(after.fractions, 1, kind);
    }
  });

  test("across two files, across member calls and across repeated deliveries with one Work", () => {
    for (const [kind, member] of heavy()) {
      const files = new Work();
      assert.ok(inspectFile(fileOf(NUMBER_ONE), undefined, files).ok);
      assert.throws(() => inspectFile(fileOf(member), undefined, files), ExecutionLimit, kind);
      assert.equal(files.fractions, 1, kind);
      const calls = new Work();
      inspectMember(NUMBER_ONE, calls);
      assert.throws(() => inspectMember(member, calls), ExecutionLimit, kind);
      assert.equal(calls.fractions, 1, kind);
      const repeated = new Work();
      assert.equal(kindOf(inspectMember(member, repeated)), kind);
      assert.throws(() => inspectFile(fileOf(member), undefined, repeated), ExecutionLimit, kind);
      assert.equal(repeated.fractions, FULL, kind);
      // A fresh operation with no supplied meter starts fresh.
      assert.equal(kindOf(inspectMember(member)), kind);
      assert.ok(inspectFile(fileOf(member)).ok);
    }
  });

  test("an earlier charged refusal stays charged and still counts against the next member", () => {
    const [, call] = heavy()[0]!;
    const w = new Work();
    assert.equal(kindOf(inspectMember(NUMBERS_BAD, w)), "invalid-value");
    assert.equal(w.fractions, 2);
    assert.throws(() => inspectMember(call, w), ExecutionLimit);
    assert.equal(w.fractions, 2);
  });

  test("the reverse boundary: the heavy standalone Number, then 2.1's one-unit assertion", () => {
    const alone = new Work();
    assert.equal(kindOf(inspectMember(NUMBER_HEAVY, alone)), "value");
    assert.equal(alone.fractions, FULL);
    const body = new Work();
    assert.equal(kindOf(inspectMember(ONE_UNIT_BODY, body)), "body");
    assert.equal(body.fractions, 1);
    const w = new Work();
    assert.equal(hex(sorted([ONE_UNIT_BODY, NUMBER_HEAVY])[0]!), hex(NUMBER_HEAVY));
    assert.throws(() => inspectFile(fileOf(NUMBER_HEAVY, ONE_UNIT_BODY), undefined, w), ExecutionLimit);
    assert.equal(w.fractions, FULL);
  });

  test("a heavy result from result bytes §15 alone and after 1/1", () => {
    assert.deepEqual([HEAVY_RESULT.length, sha(HEAVY_RESULT)], [2_186, HEAVY_RESULT_SHA]);
    const alone = new Work();
    assert.equal(kindOf(inspectMember(HEAVY_RESULT, alone)), "result");
    assert.equal(alone.fractions, FULL);
    const w = new Work();
    assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, HEAVY_RESULT])), undefined, w), ExecutionLimit);
    assert.equal(w.fractions, 1);
  });

  test("claim receipt and AT inspection with a reused Work", () => {
    for (const [kind, member] of heavy()) {
      const receipt = new Work();
      assert.ok(receiveClaim([fileOf(NUMBER_ONE)], h(A_REF), receipt).ok);
      assert.throws(() => receiveClaim([fileOf(member)], h(A_REF), receipt), ExecutionLimit, kind);
      assert.equal(receipt.fractions, 1, kind);
      const batch = new Work();
      assert.throws(() => receiveClaim([fileOf(NUMBER_ONE), fileOf(member)], h(A_REF), batch), ExecutionLimit, kind);
      assert.equal(batch.fractions, 1, kind);
      const at = new Work();
      const one = prepareRecord(NUMBER_ONE, at);
      assert.ok(one.ok && one.outcome.kind === "value");
      assert.throws(() => prepareRecord(member, at), ExecutionLimit, kind);
      assert.equal(at.fractions, 1, kind);
      const prepared = prepareRecord(member);
      assert.ok(prepared.ok, kind);
      const delivery: Delivery = { did: "did:plc:x", collection: COLLECTION, key: prepared.key, record: prepared.record, cid: prepared.cid };
      const first = prepareRecord(NUMBER_ONE);
      assert.ok(first.ok);
      const delivered = new Work();
      assert.ok(inspectDelivery({ ...delivery, key: first.key, record: first.record, cid: first.cid }, delivered).ok);
      assert.throws(() => inspectDelivery(delivery, delivered), ExecutionLimit, kind);
      assert.equal(delivered.fractions, 1, kind);
      // The carrier check alone does no fraction work.
      const carrier = new Work();
      assert.ok(checkCarrier(delivery, carrier).ok);
      assert.equal(carrier.fractions, 0, kind);
    }
  });

  test("controls: the direct readers keep their own allowance rules on a reused meter", () => {
    const [call, basis, root, evaluation] = heavy().map(([, m]) => m);
    const im = new InvocationWork();
    assert.ok(decodeInvocation("call", call!, undefined, im).ok);
    assert.ok(decodeInvocation("call", call!, undefined, im).ok);
    assert.ok(decodeInvocation("root", root!, undefined, im).ok);
    assert.equal(im.fractions, 3 * FULL);
    const bm = new BasisWork();
    assert.ok(decodeBasis(basis!, undefined, bm).ok);
    assert.ok(decodeBasis(basis!, undefined, bm).ok);
    assert.equal(bm.fractions, 2 * FULL);
    const rm = new ReplayWork();
    assert.ok(decodeReplayItem("evaluation", evaluation!, undefined, rm).ok);
    assert.ok(decodeReplayItem("evaluation", evaluation!, undefined, rm).ok);
    assert.equal(rm.fractions, 2 * FULL);
    // A Work-based reader shares the budget of the Work it is given (2.1).
    const vm = new ValueWork(new Work());
    assert.ok(decodeValue(NUMBER_HEAVY, undefined, vm).ok);
    assert.throws(() => decodeValue(NUMBER_HEAVY, undefined, vm), ExecutionLimit);
    assert.equal(vm.work.fractions, FULL);
    // The intake meters are not those meters: direct reads with them stay direct reads.
    const w = new Work();
    assert.equal(kindOf(inspectMember(call!, w)), "call");
    assert.ok(decodeInvocation("call", call!, undefined, memberMeters(w).invocation).ok);
    assert.equal(w.fractions, FULL);
  });
});
