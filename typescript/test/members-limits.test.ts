import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkCarrier, inspectCarried, prepareRecord } from "../src/at.ts";
import { ExecutionLimit, inspectFile, inspectMember, receiveClaim } from "../src/file.ts";
import { identityBytes } from "../src/invocation.ts";
import { replayItemBytes } from "../src/replay.ts";
import { resultBytes } from "../src/result.ts";
import {
  A_REF,
  LIMIT_PROGRAM,
  CALL,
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
  ONE_UNIT_BODY,
  REPLAY,
  sha,
  shortItem,
  sorted,
  TABLE,
  TWELVE,
} from "./members-fixture.ts";

const kindOf = (o: { kind: string; reason?: string }): string => (o.kind === "refused" ? o.reason! : o.kind);

describe("envelope failures and later stops", () => {
  test("an envelope failure refuses the file", () => {
    assert.deepEqual(inspectFile(MIXED, h(EDITED_SHA)), { ok: false, reason: "address-mismatch" });
    assert.deepEqual(inspectFile(fileOf(...[...TWELVE].reverse())), { ok: false, reason: "invalid-file" });
  });

  test("a later local stop after an ordinary refusal: inspection stops, receipt stops at the refusal", () => {
    const short = shortItem("rhizomatic.program");
    const file = fileOf(...sorted([short, LIMIT_PROGRAM]));
    assert.throws(() => inspectFile(file), ExecutionLimit);
    // Inspection continues past a refusal to reach the stop; receipt stops at the refusal.
    assert.deepEqual(receiveClaim([file], h(A_REF)), { ok: false, reason: "invalid-program", file: 0, member: 0, site: [] });
  });
});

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
    const r = inspectFile(shared, h(MIXED_SHA));
    assert.ok(r.ok);
    assert.deepEqual(r.members.map(({ outcome }) => kindOf(outcome)), TABLE.map(([k]) => k));
    const member = new Uint8Array(new SharedArrayBuffer(CALL.length));
    member.set(CALL);
    assert.equal(inspectMember(member).kind, "call");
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
    const first = inspectCarried(carried);
    assert.ok(first.ok && first.outcome.kind === "call");
    assert.deepEqual(first.member, CALL);

    const view = new Uint8Array(new SharedArrayBuffer(CALL.length + 2), 1, CALL.length);
    view.set(CALL);
    const second = inspectCarried({ ...carried, candidate: view });
    assert.ok(second.ok && second.outcome.kind === "call");
    view.fill(0);
    assert.deepEqual(second.member, CALL);
    const refused = inspectCarried({ ...carried, candidate: view });
    assert.ok(!refused.ok && refused.stage === "member");
    view.set(CALL);
    assert.deepEqual(refused.candidate, new Uint8Array(CALL.length));
    for (const bad of [new Uint8Array(), new Uint16Array(2), {}]) {
      assert.throws(() => inspectCarried({ ...carried, candidate: bad as never }), TypeError);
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
});

describe("one arithmetic budget across members and files", () => {
  const CAP = { arithmetic: 1_048_576 } as const;
  test("each heavy member passes alone with the allowance", () => {
    for (const [kind, member, octets] of heavy()) {
      assert.equal(member.length, octets, kind);
      assert.equal(kindOf(inspectMember(member, CAP)), kind);
    }
  });

  test("after the standalone Number 1/1 in one file, each stops", () => {
    for (const [kind, member] of heavy()) {
      assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, member])), undefined, CAP), ExecutionLimit, kind);
      assert.equal(hex(sorted([NUMBER_ONE, member])[0]!), hex(NUMBER_ONE));
    }
  });

  test("x/(x+2): alone a domain refusal with the allowance; after 1/1 the same stop", () => {
    for (const [kind, member, , refusal] of heavy(true)) {
      assert.equal(kindOf(inspectMember(member, CAP)), refusal, kind);
      assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, member])), undefined, CAP), ExecutionLimit, kind);
    }
  });

  test("the reverse boundary: the heavy standalone Number, then 2.1's one-unit assertion", () => {
    assert.equal(kindOf(inspectMember(NUMBER_HEAVY, CAP)), "value");
    assert.equal(kindOf(inspectMember(ONE_UNIT_BODY, CAP)), "body");
    assert.equal(hex(sorted([ONE_UNIT_BODY, NUMBER_HEAVY])[0]!), hex(NUMBER_HEAVY));
    assert.throws(() => inspectFile(fileOf(NUMBER_HEAVY, ONE_UNIT_BODY), undefined, CAP), ExecutionLimit);
  });

  test("a heavy result alone and after 1/1", () => {
    assert.deepEqual([HEAVY_RESULT.length, sha(HEAVY_RESULT)], [2_186, HEAVY_RESULT_SHA]);
    assert.equal(kindOf(inspectMember(HEAVY_RESULT, CAP)), "result");
    assert.throws(() => inspectFile(fileOf(...sorted([NUMBER_ONE, HEAVY_RESULT])), undefined, CAP), ExecutionLimit);
  });

  test("claim receipt shares one arithmetic budget across files in one call", () => {
    for (const [kind, member] of heavy()) {
      assert.throws(() => receiveClaim([fileOf(NUMBER_ONE), fileOf(member)], h(A_REF), CAP), ExecutionLimit, kind);
    }
  });
});
