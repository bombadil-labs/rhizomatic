// The controls of docs/alg2/2-8-media.md through the trial's own media paths (mediaFirst,
// mediaSecond, probeUpload, the selection writer, delivered and mimeConflict) against the local
// control server of control.ts. Run on Node 24.14.0 with at most four workers, in a fresh network
// namespace (test/controls.sh). Two separate dummy sessions stand for the two accounts.
//
// 1. First account: B and B-marked are probes only. Marked through the writer creates only after
//    its exact descriptor, in any field order. The predicted application/dicom reply gives no
//    create. A wrong link with the same type fails the experiment's expected-reply check.
// 2. Second account: the staged application/pdf upload, the matching upload and the one create.
//    Only InvalidMimeType naming the stored application/pdf and the supplied
//    application/octet-stream is the observed conflict. A changed second descriptor prevents even
//    the create. No delivered member in any case.
// 3. Slice 2.9 (docs/alg2/2-9-inline-retry.md): the report row of the second account's create, as
//    the run builds it, for a changed second descriptor, an acknowledged create, a local upload-reply
//    limit and the real conflict.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkBlobFixture, checkFixture, checkMediaFixture } from "../src/fixture.ts";
import { MAX_BODY, OCTET_STREAM, requestLog, STAGED_PDF } from "../src/http.ts";
import {
  asPredicted,
  createRow,
  DICOM,
  expectedUploadReply,
  mediaFirst,
  mediaSecond,
  messageTypes,
  mimeConflict,
  mimeMessage,
  replyFields,
} from "../src/media.ts";
import { type Session } from "../src/xrpc.ts";
import { COLLECTION, Work } from "../src/witness.ts";
import { JSON_HEADERS, startControl, whole, type Responder, type Seen } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const bx = checkBlobFixture(fx);
const mx = checkMediaFixture(bx);
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const first: Session = { account: "first", handle: "first.control.test", did: FIRST, token: "control-first" };
const second: Session = { account: "second", handle: "second.control.test", did: SECOND, token: "control-second" };
const UPLOAD = "/xrpc/com.atproto.repo.uploadBlob";
const CREATE = "/xrpc/com.atproto.repo.createRecord";
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");

/** The upload reply in the order this pinned service sends it, for a raw CID and media type. */
const predicted = (raw: string, type: string): string => text(expectedUploadReply(raw, type, 32_769));
/** The same descriptor with its fields in another order. Chapter 17 accepts it. */
const reordered = (raw: string, type: string): string =>
  `{"blob":{"size":32769,"mimeType":"${type}","ref":{"$link":"${raw}"},"$type":"blob"}}`;
const ack = (did: string, m: { key: string; cid: string }): string =>
  JSON.stringify({ uri: `at://${did}/${COLLECTION}/${m.key}`, cid: m.cid, commit: { cid: m.cid, rev: "3control" }, validationStatus: "unknown" });
const json = (status: string, body: string): Responder => (_, s) => s.end(whole(status, JSON_HEADERS, body));

/** Answers uploads in turn from a list, and every create with the given responder. */
function script(uploads: string[], create: Responder = json("500 Internal Server Error", '{"error":"Unexpected"}')): Responder {
  let n = 0;
  return (seen, socket) => {
    if (seen.path === UPLOAD) {
      const body = uploads[n++];
      return body === undefined ? socket.end(whole("500 Internal Server Error", JSON_HEADERS, "{}")) : json("200 OK", body)(seen, socket);
    }
    if (seen.path === CREATE) return create(seen, socket);
    socket.end(whole("400 Bad Request", JSON_HEADERS, '{"error":"Unexpected"}'));
  };
}

async function withControl<T>(respond: Responder, run: (port: number, seen: Seen[]) => Promise<T>): Promise<T> {
  const control = await startControl(respond);
  try {
    const result = await run(control.port, control.seen);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return result;
  } finally {
    await control.close();
  }
}

/** What the server saw: method, path, dummy session, request type and the exact member bytes. */
const shape = (seen: Seen[]) => seen.map((s) => [s.method, s.path, s.session, s.contentType]);

// ---------------------------------------------------------------------------------------------

describe("upload replies", () => {
  test("the expected reply is the observed 2.6 order and the fields are read without the witness", () => {
    assert.equal(predicted(bx.Large.rawCid, OCTET_STREAM), `{"blob":{"$type":"blob","ref":{"$link":"${bx.Large.rawCid}"},"mimeType":"application/octet-stream","size":32769}}`);
    const fields = { $type: "blob", link: mx.B.rawCid, mimeType: DICOM, size: 32_769 };
    assert.deepEqual(replyFields(Buffer.from(reordered(mx.B.rawCid, DICOM))), fields);
    for (const bad of ['{"blob":{}}', `{"blob":{"$type":"blob","ref":{"$link":"x"},"mimeType":"a","size":1},"x":1}`, "[]", "{", '{"blob":{"$type":"blob","ref":{"$link":"x","y":1},"mimeType":"a","size":1}}']) {
      assert.equal(replyFields(Buffer.from(bad)), null, bad);
    }
    assert.equal(mimeMessage(STAGED_PDF, OCTET_STREAM), "Referenced Mimetype does not match stored blob. Expected: application/pdf, Got: application/octet-stream");
    assert.deepEqual(messageTypes(mimeMessage(STAGED_PDF, OCTET_STREAM)), { stored: STAGED_PDF, supplied: OCTET_STREAM });
    assert.equal(messageTypes("Invalid record"), null);
  });
});

describe("first account", () => {
  const probes = [predicted(mx.B.rawCid, OCTET_STREAM), predicted(mx.BMarked.rawCid, DICOM)];

  test("Marked with its exact descriptor, fields reordered: its prepared create follows", async () => {
    const replies = [...probes, reordered(bx.Marked.rawCid, OCTET_STREAM)];
    await withControl(script(replies, json("200 OK", ack(FIRST, bx.Marked))), async (port, seen) => {
      const before = requestLog.length;
      const r = await mediaFirst(port, first, mx, bx.Marked, new Work());
      assert.equal(r.stopped, null);
      assert.ok(asPredicted(r.b, mx.B.rawCid) && asPredicted(r.bMarked!, mx.BMarked.rawCid));
      assert.deepEqual(r.marked!.delivered, ["Marked"]);
      assert.equal(r.marked!.write.status, "written");
      // The reply is the exact descriptor, not the predicted dicom reply of this service.
      assert.equal(r.marked!.observation!.exact, false);
      assert.deepEqual(shape(seen), [
        ["POST", UPLOAD, "control-first", OCTET_STREAM],
        ["POST", UPLOAD, "control-first", OCTET_STREAM],
        ["POST", UPLOAD, "control-first", OCTET_STREAM],
        ["POST", CREATE, "control-first", "application/json"],
      ]);
      assert.ok(seen[0]!.body.equals(mx.B.bytes) && seen[1]!.body.equals(mx.BMarked.bytes) && seen[2]!.body.equals(bx.Marked.bytes));
      const create = JSON.parse(seen[3]!.body.toString("utf8"));
      assert.deepEqual([create.repo, create.collection, create.rkey], [FIRST, COLLECTION, bx.Marked.key]);
      assert.ok(seen[3]!.body.toString("utf8").endsWith(`"record":${text(bx.Marked.json)}}`));
      assert.deepEqual(
        requestLog.slice(before).map((l) => [l.operation, l.member, l.account, l.contentType, l.ceiling]),
        [
          ["com.atproto.repo.uploadBlob", "B", "first", OCTET_STREAM, MAX_BODY],
          ["com.atproto.repo.uploadBlob", "B-marked", "first", OCTET_STREAM, MAX_BODY],
          ["com.atproto.repo.uploadBlob", "Marked", "first", OCTET_STREAM, MAX_BODY],
          ["com.atproto.repo.createRecord", "Marked", "first", "application/json", MAX_BODY],
        ],
      );
    });
  });

  test("Marked with only its media type changed to application/dicom: no create", async () => {
    await withControl(script([...probes, predicted(bx.Marked.rawCid, DICOM)]), async (port, seen) => {
      const r = await mediaFirst(port, first, mx, bx.Marked, new Work());
      const w = r.marked!.write.writes[0]!;
      assert.ok(w.kind === "blob" && w.delivery.upload.status === "refused" && w.delivery.upload.reason === "invalid-record");
      assert.ok(w.kind === "blob" && w.delivery.ack === null);
      assert.deepEqual([r.marked!.write.status, r.marked!.delivered], ["stopped", []]);
      // The experiment's own check agrees: this is the predicted service reply.
      assert.ok(asPredicted(r.marked!.observation!, bx.Marked.rawCid));
      assert.deepEqual(seen.map((s) => s.path), [UPLOAD, UPLOAD, UPLOAD]);
    });
  });

  test("a wrong link with the same changed type fails the expected-reply check: no create", async () => {
    await withControl(script([...probes, predicted(bx.Large.rawCid, DICOM)]), async (port, seen) => {
      const r = await mediaFirst(port, first, mx, bx.Marked, new Work());
      const o = r.marked!.observation!;
      assert.deepEqual([o.exact, o.fields?.mimeType, o.fields?.link], [false, DICOM, bx.Large.rawCid]);
      assert.equal(asPredicted(o, bx.Marked.rawCid), false);
      assert.deepEqual(r.marked!.delivered, []);
      assert.deepEqual(seen.map((s) => s.path), [UPLOAD, UPLOAD, UPLOAD]);
    });
  });

  test("the first account keeps all three inputs fixed while staging its requests", async () => {
    await withControl(script([...probes, predicted(bx.Marked.rawCid, DICOM)]), async (port, seen) => {
      const B = { ...mx.B, bytes: Buffer.from(mx.B.bytes) };
      const BMarked = { ...mx.BMarked, bytes: Buffer.from(mx.BMarked.bytes) };
      const marked = { ...bx.Marked, bytes: Buffer.from(bx.Marked.bytes) };
      const result = mediaFirst(port, first, { B, BMarked }, marked, new Work());
      for (const member of [B, BMarked, marked]) member.bytes.fill(0);
      await result;
      assert.equal(seen.length, 3);
      assert.ok(seen[0]!.body.equals(mx.B.bytes) && seen[1]!.body.equals(mx.BMarked.bytes) && seen[2]!.body.equals(bx.Marked.bytes));
    });
  });

  test("a different type on the second probe stops before Marked", async () => {
    await withControl(script([probes[0]!, predicted(mx.BMarked.rawCid, OCTET_STREAM)]), async (port, seen) => {
      const r = await mediaFirst(port, first, mx, bx.Marked, new Work());
      assert.deepEqual([r.stopped, r.marked], ["B-marked", null]);
      assert.equal(seen.length, 2);
    });
  });

  test("a probe reply that is not the prediction stops before the next request", async () => {
    await withControl(script([predicted(mx.B.rawCid, DICOM)]), async (port, seen) => {
      const r = await mediaFirst(port, first, mx, bx.Marked, new Work());
      assert.deepEqual([r.stopped, r.bMarked, r.marked], ["B", null, null]);
      assert.equal(seen.length, 1);
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("second account", () => {
  const staged = predicted(bx.Large.rawCid, STAGED_PDF);
  const matching = predicted(bx.Large.rawCid, OCTET_STREAM);
  const conflict = (stored: string): Responder =>
    json("400 Bad Request", JSON.stringify({ error: "InvalidMimeType", message: mimeMessage(stored, OCTET_STREAM) }));

  test("a matching upload followed by InvalidMimeType leaves no delivered member", async () => {
    await withControl(script([staged, matching], conflict(STAGED_PDF)), async (port, seen) => {
      const before = requestLog.length;
      const r = await mediaSecond(port, second, bx.Large, new Work());
      assert.equal(r.stopped, null);
      assert.ok(asPredicted(r.staged, bx.Large.rawCid) && r.staged.requestType === STAGED_PDF && r.staged.account === "second");
      const large = r.large!;
      assert.ok(asPredicted(large.observation!, bx.Large.rawCid) && large.observation!.requestType === OCTET_STREAM);
      const w = large.write.writes[0]!;
      assert.ok(w.kind === "blob" && w.delivery.upload.status === "matched");
      assert.ok(mimeConflict(large.ack, STAGED_PDF, OCTET_STREAM));
      assert.deepEqual([large.write.status, large.write.writes.length, large.delivered], ["stopped", 1, []]);
      // The second account's own session for both uploads and its create, in order.
      assert.deepEqual(shape(seen), [
        ["POST", UPLOAD, "control-second", STAGED_PDF],
        ["POST", UPLOAD, "control-second", OCTET_STREAM],
        ["POST", CREATE, "control-second", "application/json"],
      ]);
      assert.ok(seen[0]!.body.equals(bx.Large.bytes) && seen[1]!.body.equals(bx.Large.bytes));
      // The submitted record and path: the prepared record at Large's key in the second repository.
      const create = JSON.parse(seen[2]!.body.toString("utf8"));
      assert.deepEqual([create.repo, create.collection, create.rkey, create.validate], [SECOND, COLLECTION, bx.Large.key, undefined]);
      assert.ok(seen[2]!.body.toString("utf8").endsWith(`"record":${text(bx.Large.json)}}`));
      assert.ok(!seen[2]!.body.toString("utf8").includes(STAGED_PDF), "the staged type never enters a record");
      assert.deepEqual(
        requestLog.slice(before).map((l) => [l.operation, l.member, l.account, l.contentType, l.ceiling, l.status, l.outcome]),
        [
          ["com.atproto.repo.uploadBlob", "Large", "second", STAGED_PDF, MAX_BODY, 200, "ok"],
          ["com.atproto.repo.uploadBlob", "Large", "second", OCTET_STREAM, MAX_BODY, 200, "ok"],
          ["com.atproto.repo.createRecord", "Large", "second", "application/json", MAX_BODY, 400, "status"],
        ],
      );
    });
  });

  test("staging and creating use the same bytes even if the caller overwrites its buffer", async () => {
    await withControl(script([staged, matching], conflict(STAGED_PDF)), async (port, seen) => {
      const bytes = Buffer.from(bx.Large.bytes);
      const result = mediaSecond(port, second, { ...bx.Large, bytes }, new Work());
      bytes.set(bx.Marked.bytes);
      const r = await result;
      assert.ok(seen[0]!.body.equals(bx.Large.bytes), "staged Large");
      assert.ok(seen[1]!.body.equals(bx.Large.bytes), "uploaded Large");
      assert.ok(mimeConflict(r.large!.ack, STAGED_PDF, OCTET_STREAM));
    });
  });

  for (const [change, error, supplied] of [
    ["only the error name", "InvalidRequest", OCTET_STREAM],
    ["only the supplied type", "InvalidMimeType", "image/png"],
  ] as const) {
    test(`changing ${change} rules out the observed conflict`, async () => {
      const response = json("400 Bad Request", JSON.stringify({ error, message: mimeMessage(STAGED_PDF, supplied) }));
      await withControl(script([staged, matching], response), async (port) => {
        const r = await mediaSecond(port, second, bx.Large, new Work());
        assert.equal(r.large!.ack?.status, "unresolved");
        assert.equal(mimeConflict(r.large!.ack, STAGED_PDF, OCTET_STREAM), false);
        assert.deepEqual(r.large!.delivered, []);
      });
    });
  }

  test("a generic 400 is not the observed conflict", async () => {
    const generic = json("400 Bad Request", '{"error":"InvalidRequest","message":"Invalid record"}');
    await withControl(script([staged, matching], generic), async (port, seen) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      assert.equal(r.large!.ack?.status, "unresolved");
      assert.equal(mimeConflict(r.large!.ack, STAGED_PDF, OCTET_STREAM), false);
      assert.deepEqual(r.large!.delivered, []);
      assert.equal(seen.length, 3);
    });
  });

  test("InvalidMimeType naming a wrong stored type is not the observed conflict", async () => {
    await withControl(script([staged, matching], conflict("image/png")), async (port) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      assert.equal(mimeConflict(r.large!.ack, STAGED_PDF, OCTET_STREAM), false);
      assert.deepEqual(r.large!.delivered, []);
    });
  });

  test("a changed second upload descriptor prevents even the create", async () => {
    await withControl(script([staged, predicted(bx.Large.rawCid, STAGED_PDF)]), async (port, seen) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const w = r.large!.write.writes[0]!;
      assert.ok(w.kind === "blob" && w.delivery.upload.status === "refused" && w.delivery.ack === null);
      assert.deepEqual([r.large!.ack, r.large!.delivered], [null, []]);
      assert.deepEqual(seen.map((s) => s.path), [UPLOAD, UPLOAD]);
    });
  });

  test("a staged reply that is not the prediction stops before the writer", async () => {
    await withControl(script([matching]), async (port, seen) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      assert.deepEqual([r.stopped, r.large], ["staged Large", null]);
      assert.equal(seen.length, 1);
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("the second account's report", () => {
  const staged = predicted(bx.Large.rawCid, STAGED_PDF);
  const matching = predicted(bx.Large.rawCid, OCTET_STREAM);

  test("a changed second descriptor: the create row has no request type, HTTP status or outcome", async () => {
    await withControl(script([staged, predicted(bx.Large.rawCid, STAGED_PDF)]), async (port) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const row = createRow(r.large);
      assert.deepEqual(
        [row.requestType, row.status, row.httpStatus, row.outcome, row.error, row.sent, row.received, row.delivered],
        [null, "not sent", null, null, null, null, null, []],
      );
      assert.match(String(row.resolution), /^not sent/);
    });
  });

  test("an acknowledged create is reported as acknowledged, never unresolved", async () => {
    const acknowledged = json("200 OK", ack(SECOND, bx.Large));
    await withControl(script([staged, matching], acknowledged), async (port) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const row = createRow(r.large);
      assert.deepEqual([row.requestType, row.status, row.httpStatus, row.outcome, row.error, row.delivered], ["application/json", "acknowledged", 200, "ok", null, ["Large"]]);
      assert.doesNotMatch(String(row.resolution), /unresolved/);
    });
  });

  test("a local upload-reply limit is this reader's stop, not an HTTP refusal: no create", async () => {
    const oversized = matching + " ".repeat(600_000);
    await withControl(script([staged, oversized]), async (port, seen) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const w = r.large!.write.writes[0]!;
      assert.ok(w.kind === "blob" && w.delivery.upload.status === "unresolved" && w.delivery.upload.reason === "host-limit");
      const o = r.large!.observation!;
      assert.deepEqual([o.httpStatus, o.outcome, o.received], [200, "local-limit", oversized.length]);
      const row = createRow(r.large);
      assert.deepEqual([row.status, row.httpStatus, row.requestType], ["not sent", null, null]);
      assert.deepEqual(seen.map((x) => x.path), [UPLOAD, UPLOAD]);
    });
  });

  test("an HTTP refusal of the upload keeps its status outcome", async () => {
    const refusing: Responder = (seen, socket) => {
      if (seen.contentType === STAGED_PDF) return json("200 OK", staged)(seen, socket);
      return json("400 Bad Request", '{"error":"InvalidRequest"}')(seen, socket);
    };
    await withControl(refusing, async (port) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const o = r.large!.observation!;
      assert.deepEqual([o.httpStatus, o.outcome], [400, "status"]);
      assert.equal(createRow(r.large).status, "not sent");
    });
  });

  test("the real conflict row keeps the 400, the error, the message and both types", async () => {
    const conflict = json("400 Bad Request", JSON.stringify({ error: "InvalidMimeType", message: mimeMessage(STAGED_PDF, OCTET_STREAM) }));
    await withControl(script([staged, matching], conflict), async (port) => {
      const r = await mediaSecond(port, second, bx.Large, new Work());
      const row = createRow(r.large);
      assert.deepEqual(
        [row.requestType, row.status, row.httpStatus, row.outcome, row.error, row.storedType, row.suppliedType, row.delivered],
        ["application/json", "unresolved", 400, "status", "InvalidMimeType", STAGED_PDF, OCTET_STREAM, []],
      );
      assert.equal(row.message, mimeMessage(STAGED_PDF, OCTET_STREAM));
      assert.match(String(row.resolution), /^unresolved/);
    });
  });
});
