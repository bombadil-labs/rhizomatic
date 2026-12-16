// The controls of docs/alg2/2-10-blob-repair.md through the trial's own repair sequence, fresh
// read and dispatch check (src/repair.ts) against the local control server of control.ts. Run on
// Node 24.14.0 with at most four workers, in a fresh network namespace (test/controls.sh).
//
// Every scripted server answers a bounded number of requests and then drops each connection, so a
// faulty repair cannot loop. Each test counts the actual requests and checks method, path, query,
// account, body type, upload bytes and order.
//
// 1. The repair cases of vectors/alg2/at-records.md, "An unavailable blob at Large's key", with no
//    harness intervention: a healthy first download, a successful repair, the failures after a
//    matching upload and a later restoration by another party.
// 2. The first read decides the offer: both conflicts, a failed read, a local limit and each
//    missing-blob response, exact or not.
// 3. The dispatch check: zero writes for every missing or ended condition, one exact upload
//    otherwise, whatever the caller does with its buffer.
// 4. Unequal member bytes at the intended record CID, through the same decision as a real read.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkBlobFixture, checkFixture, K, SIZE_32770_CID, type BlobMember } from "../src/fixture.ts";
import { OCTET_STREAM } from "../src/http.ts";
import { expectedUploadReply } from "../src/media.ts";
import type { Binding } from "../src/reconcile.ts";
import {
  admit,
  intendBlob,
  judgeDownload,
  judgeRecord,
  readBlobOnce,
  repairBlob,
  type IntendedBlob,
  type IntentState,
  type RepairAttempt,
  type RepairPermission,
} from "../src/repair.ts";
import { readRecord, recover, type Read, type Session } from "../src/xrpc.ts";
import { checkJsonCarrier, COLLECTION, readRecordReply } from "../src/witness.ts";
import { JSON_HEADERS, startControl, whole, type Control, type Responder, type Seen } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const bx = checkBlobFixture(fx);
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const first: Session = { account: "first", handle: "first.control.test", did: FIRST, token: "control-first" };
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");
const LARGE_RAW = bx.Large.rawCid;
const UPLOAD = "/xrpc/com.atproto.repo.uploadBlob";
const RECORD_PATH = `/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(FIRST)}&collection=${COLLECTION}&rkey=${bx.Large.key}`;
const BLOB_PATH = `/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(FIRST)}&cid=${LARGE_RAW}`;

// ---------------------------------------------------------------------------------------------
// Scripted replies

const json = (status: string, body: string, headers: Record<string, string> = JSON_HEADERS): Responder => (_, s) => s.end(whole(status, headers, body));
const octets = (body: Uint8Array): Responder => (_, s) => s.end(whole("200 OK", { "Content-Type": OCTET_STREAM }, Buffer.from(body)));
const dropped: Responder = (_, s) => s.destroy();
/** A getRecord reply in the service's shape: uri, cid, then the record value. */
const reply = (value: string, cid: string): string => `{"uri":"at://${FIRST}/${COLLECTION}/${bx.Large.key}","cid":"${cid}","value":${value}}`;
const size32770 = text(bx.Large.json).replace('"size":32769', '"size":32770');

const RECORD = json("200 OK", reply(text(bx.Large.json), bx.Large.cid));
const RECORD_32770 = json("200 OK", reply(size32770, SIZE_32770_CID));
const RECORD_MARKED = json("200 OK", reply(text(bx.Marked.json), bx.Marked.cid));
const RECORD_INVALID = json("200 OK", reply(text(bx.Large.json).replace(/}$/, ',"extra":1}'), bx.Large.cid));
const RECORD_LIMIT = json("200 OK", reply(text(bx.Large.json).replace(/}$/, `${" ".repeat(600_000)}}`), bx.Large.cid));
const NOT_FOUND = json("400 Bad Request", '{"error":"RecordNotFound","message":"Could not locate record"}');
const missing = (error: string, message?: string, status = "400 Bad Request", headers = JSON_HEADERS): Responder =>
  json(status, JSON.stringify(message === undefined ? { error } : { error, message }), headers);
const MISSING = missing("InvalidRequest", "Blob not found");
const BLOB_NOT_FOUND = missing("BlobNotFound", "Blob not found");
const UPLOADED = json("200 OK", Buffer.from(expectedUploadReply(LARGE_RAW, OCTET_STREAM, 32_769)).toString("utf8"));
const LARGE = octets(bx.Large.bytes);
const MARKED = octets(bx.Marked.bytes);

interface Script {
  readonly records?: readonly Responder[];
  readonly blobs?: readonly Responder[];
  readonly uploads?: readonly Responder[];
  /** The most requests this server answers. Every later connection is dropped. */
  readonly limit?: number;
}

/** Routes getRecord, getBlob and uploadBlob to their scripted answers in turn. Anything else, or past the limit, drops. */
function scripted(script: Script): Responder {
  const turns = { record: 0, blob: 0, upload: 0 };
  let total = 0;
  return (seen, socket) => {
    total += 1;
    if (total > (script.limit ?? 8)) return dropped(seen, socket);
    const route = op(seen);
    const list = route === "record" ? script.records : route === "blob" ? script.blobs : route === "upload" ? script.uploads : undefined;
    if (list === undefined || route === "other") return dropped(seen, socket);
    return (list[turns[route]++] ?? dropped)(seen, socket);
  };
}

function op(seen: Seen): "record" | "blob" | "upload" | "other" {
  if (seen.method === "GET" && seen.path === RECORD_PATH) return "record";
  if (seen.method === "GET" && seen.path === BLOB_PATH) return "blob";
  if (seen.method === "POST" && seen.path === UPLOAD) return "upload";
  return "other";
}

/** Each request: method, exact path and query, account by dummy label, body type. No credential on a read. */
function assertRequests(seen: Seen[], expected: readonly ("record" | "blob" | "upload")[]): void {
  assert.deepEqual(seen.map(op), expected);
  for (const s of seen) {
    if (op(s) === "upload") {
      assert.deepEqual([s.session, s.contentType, s.declared], ["control-first", OCTET_STREAM, 32_769]);
      assert.ok(s.body.equals(bx.Large.bytes), "the exact Large octets");
    } else {
      assert.deepEqual([s.authorization, s.session, s.contentType, s.body.length], [false, null, null, 0]);
    }
  }
}

const uploads = (seen: Seen[]): number => seen.filter((s) => op(s) === "upload").length;

/** Continuing permission for Large at FIRST, the given service and the first account. */
function permit(port: number, state: () => IntentState = () => ({ permission: "continuing", removal: "none" }), member: BlobMember = bx.Large, did = FIRST): RepairPermission {
  const intended = intendBlob(did, member);
  return {
    did, collection: COLLECTION, key: intended.key, cid: intended.cid, rawCid: intended.rawCid, sha256: intended.sha256,
    service: port, account: "first", state,
  };
}

interface Options {
  readonly session?: Session;
  readonly resolve?: (port: number) => Binding;
  readonly permission?: (port: number) => RepairPermission;
  readonly intended?: IntendedBlob;
  /** After the attempt, while the server still runs. */
  readonly after?: (c: Control, attempt: RepairAttempt) => Promise<void>;
}

/** One repair sequence against one scripted service. */
async function attempt(script: Script, options: Options = {}): Promise<{ attempt: RepairAttempt; seen: Seen[] }> {
  const control = await startControl(scripted(script));
  try {
    const resolve = options.resolve?.(control.port) ?? ((did: string) => (did === FIRST ? control.port : null));
    const result = await repairBlob(resolve, options.session ?? first, options.intended ?? intendBlob(FIRST, bx.Large), options.permission?.(control.port) ?? permit(control.port));
    await options.after?.(control, result);
    // Anything a faulty sequence might still send has time to arrive.
    await new Promise((r) => setTimeout(r, 50));
    return { attempt: result, seen: [...control.seen] };
  } finally {
    await control.close();
  }
}

// An admitted Proof, held before any repair, from its own service.
const admittedProof: Read = await (async () => {
  const control = await startControl(json("200 OK", `{"uri":"at://${FIRST}/${COLLECTION}/${bx.Proof.key}","cid":"${bx.Proof.cid}","value":${text(bx.Proof.json)}}`));
  try {
    return await readRecord(control.port, FIRST, bx.Proof.key);
  } finally {
    await control.close();
  }
})();
assert.ok(admittedProof.ok && admittedProof.kind === "proof");

/** Proof with this read: Proof stays pending, nothing exports, and nothing fills the gap. */
function pending(read: Read): void {
  assert.equal(read.ok, false);
  const r = recover([admittedProof, read], bx.Large.key);
  assert.deepEqual(
    { body: r.body, signers: r.signers, author: r.author, pending: r.pending, file: r.file, gaps: r.gaps },
    { body: false, signers: [], author: null, pending: 1, file: null, gaps: 1 },
  );
}

/** Proof with this read: K alone, author true, the exact 32,970-octet file. */
function exportsFile(read: Read): void {
  assert.ok(read.ok);
  const r = recover([admittedProof, read], bx.Large.key);
  assert.deepEqual(r.file, bx.file);
  assert.equal(r.file?.length, 32_970);
  assert.deepEqual([r.signers, r.author, r.exportStatus], [[K], true, "exact"]);
}

// ---------------------------------------------------------------------------------------------

describe("repair cases", () => {
  test("a healthy first download is used as it stands: no upload", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD], blobs: [LARGE] });
    assertRequests(seen, ["record", "blob"]);
    assert.deepEqual([a.outcome, a.stage, a.offer, a.dispatch, a.upload, a.second], ["satisfied", "first-read", null, null, null, null]);
    exportsFile(a.read);
  });

  for (const [name, missed] of [["InvalidRequest with message Blob not found", MISSING], ["BlobNotFound", BLOB_NOT_FOUND]] as const) {
    test(`a successful repair after ${name}, with no harness intervention: one exact upload, then one read recovers Large`, async () => {
      const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [missed, LARGE], uploads: [UPLOADED] });
      assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
      assert.deepEqual([a.outcome, a.stage, a.offer, a.upload?.status, a.second?.outcome], ["satisfied", "second-read", name === "BlobNotFound" ? "BlobNotFound" : "InvalidRequest", "matched", "satisfied"]);
      exportsFile(a.read);
      // The first read's failure stays as it was: it supplies nothing.
      pending(a.first.read);
      assert.equal(a.inclusion, "unproven");
    });
  }

  test("a matching upload, the same verified record, the download still unavailable: unresolved, Proof pending", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [MISSING, MISSING], uploads: [UPLOADED] });
    assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
    assert.deepEqual([a.outcome, a.stage, a.reason, a.upload?.status, a.second?.missing, a.second?.cid], ["unresolved", "second-read", "status", "matched", "InvalidRequest", bx.Large.cid]);
    pending(a.read);
    pending(a.first.read);
  });

  test("a second missing blob permits no second upload: one upload, two reads", async () => {
    // The script would answer a faulty second upload and read, so a repeat shows in the count.
    const { seen } = await attempt({ records: [RECORD, RECORD, RECORD], blobs: [MISSING, MISSING, LARGE], uploads: [UPLOADED, UPLOADED], limit: 8 });
    assert.equal(uploads(seen), 1);
    assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
  });

  const changed: [string, string][] = [
    ["a changed mimeType", Buffer.from(expectedUploadReply(LARGE_RAW, "application/dicom", 32_769)).toString("utf8")],
    ["a changed size", Buffer.from(expectedUploadReply(LARGE_RAW, OCTET_STREAM, 32_770)).toString("utf8")],
    ["another raw CID", Buffer.from(expectedUploadReply(bx.Marked.rawCid, OCTET_STREAM, 32_769)).toString("utf8")],
  ];
  for (const [name, body] of changed) {
    test(`an authorized identical upload returns ${name}: unresolved, no further request`, async () => {
      const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [MISSING, LARGE], uploads: [json("200 OK", body)] });
      assertRequests(seen, ["record", "blob", "upload"]);
      assert.deepEqual([a.outcome, a.stage, a.upload?.status, a.second], ["unresolved", "upload", "refused", null]);
      pending(a.read);
    });
  }

  test("a complete 400 refusal of the upload permits no further request", async () => {
    const refusal = missing("InvalidRequest", "Upload refused");
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [MISSING, LARGE], uploads: [refusal] });
    assertRequests(seen, ["record", "blob", "upload"]);
    assert.deepEqual([a.outcome, a.stage, a.upload?.status, a.second], ["unresolved", "upload", "unresolved", null]);
    assert.ok(a.upload !== null && a.upload.status === "unresolved" && a.upload.httpStatus === 400);
    pending(a.read);
  });

  test("a lost upload response permits no further request", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [MISSING, LARGE], uploads: [dropped] });
    assertRequests(seen, ["record", "blob", "upload"]);
    assert.deepEqual([a.outcome, a.stage, a.upload?.status, a.second], ["unresolved", "upload", "interrupted", null]);
    pending(a.read);
  });

  for (const [name, record, stage, reason] of [
    ["RecordNotFound", NOT_FOUND, "transport", "status"],
    ["no response", dropped, "transport", null],
    ["an invalid record", RECORD_INVALID, "record", "invalid-record"],
  ] as const) {
    test(`after a matching upload, ${name} at the fresh read: unresolved, no blob request`, async () => {
      const { attempt: a, seen } = await attempt({ records: [RECORD, record], blobs: [MISSING, LARGE], uploads: [UPLOADED] });
      assertRequests(seen, ["record", "blob", "upload", "record"]);
      assert.deepEqual([a.outcome, a.stage, a.second?.stage, a.second?.download], ["unresolved", "second-read", stage, null]);
      if (reason !== null) assert.equal(a.second?.reason, reason);
      pending(a.read);
    });
  }

  test("after a matching upload, a local record limit leaves the read unfinished: unresolved, no blob request", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD_LIMIT], blobs: [MISSING, LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record", "blob", "upload", "record"]);
    assert.deepEqual([a.outcome, a.second?.stage, a.second?.reason, a.second?.record.httpStatus], ["unresolved", "limit", "local-limit", 200]);
    pending(a.read);
  });

  test("after a matching upload, the size 32770 descriptor at Large's key: conflict, blob-unavailable kept, no blob request", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD_32770], blobs: [MISSING, LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record", "blob", "upload", "record"]);
    assert.deepEqual([a.outcome, a.stage, a.second?.cid, a.second?.later], ["conflict", "second-read", SIZE_32770_CID, "blob-unavailable"]);
    pending(a.read);
  });

  test("after a matching upload, Marked's record at Large's key: conflict, member-mismatch kept, no blob request", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD_MARKED], blobs: [MISSING, LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record", "blob", "upload", "record"]);
    assert.deepEqual([a.outcome, a.stage, a.second?.cid, a.second?.later], ["conflict", "second-read", bx.Marked.cid, "member-mismatch"]);
    pending(a.read);
  });

  test("after a matching upload, Marked in the download: blob-mismatch, no retry", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD, RECORD], blobs: [MISSING, MARKED, LARGE], uploads: [UPLOADED, UPLOADED] });
    assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
    assert.deepEqual([a.outcome, a.second?.stage, a.second?.reason, a.second?.missing], ["unresolved", "blob", "blob-mismatch", null]);
    pending(a.read);
  });

  test("access restored by another party: a later fresh read supplies Large, the attempt stays unresolved", async () => {
    let recorded = "";
    let later: Read | null = null;
    const { attempt: a, seen } = await attempt(
      { records: [RECORD, RECORD, RECORD], blobs: [MISSING, MISSING, LARGE], uploads: [UPLOADED] },
      {
        after: async (c, done) => {
          recorded = JSON.stringify(done);
          // No permission object at all: a new read.
          const read = await readBlobOnce((did) => (did === FIRST ? c.port : null), intendBlob(FIRST, bx.Large));
          assert.equal(read.outcome, "satisfied");
          later = read.read;
        },
      },
    );
    assertRequests(seen, ["record", "blob", "upload", "record", "blob", "record", "blob"]);
    exportsFile(later!);
    assert.deepEqual([a.outcome, a.stage], ["unresolved", "second-read"]);
    assert.equal(JSON.stringify(a), recorded);
    assert.ok(Object.isFrozen(a) && Object.isFrozen(a.first) && Object.isFrozen(a.second) && Object.isFrozen(a.first.download));
    assert.throws(() => {
      (a as { outcome: string }).outcome = "satisfied";
    }, TypeError);
    pending(a.read);
  });
});

// ---------------------------------------------------------------------------------------------

describe("the first read decides the offer", () => {
  test("the size 32770 descriptor at the first read: conflict, no download, no upload", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD_32770], blobs: [LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record"]);
    assert.deepEqual([a.outcome, a.stage, a.first.cid, a.first.later, a.offer, a.dispatch], ["conflict", "first-read", SIZE_32770_CID, "blob-unavailable", null, null]);
    pending(a.read);
  });

  test("Marked's record at the first read: conflict, member-mismatch kept, no download, no upload", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD_MARKED], blobs: [LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record"]);
    assert.deepEqual([a.outcome, a.first.cid, a.first.later, a.dispatch], ["conflict", bx.Marked.cid, "member-mismatch", null]);
    pending(a.read);
  });

  test("a failed first record read: unresolved, no download, no upload", async () => {
    const { attempt: a, seen } = await attempt({ records: [NOT_FOUND], blobs: [LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record"]);
    assert.deepEqual([a.outcome, a.first.record.httpStatus, a.first.record.error, a.offer], ["unresolved", 400, "RecordNotFound", null]);
    pending(a.read);
  });

  test("a local record limit at the first read: the unfinished read stays visible, no upload", async () => {
    const { attempt: a, seen } = await attempt({ records: [RECORD_LIMIT], blobs: [LARGE], uploads: [UPLOADED] });
    assertRequests(seen, ["record"]);
    assert.deepEqual([a.outcome, a.first.stage, a.first.reason, a.reason], ["unresolved", "limit", "local-limit", "no repair offered: local-limit"]);
    pending(a.read);
  });

  const truncated: Responder = (_, s) => {
    const body = '{"error":"InvalidRequest","message":"Blob not found"}';
    s.end(Buffer.concat([Buffer.from(`HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: ${body.length + 20}\r\nConnection: close\r\n\r\n`), Buffer.from(body)]));
  };
  const redirect: Responder = (_, s) =>
    s.end(whole("307 Temporary Redirect", { ...JSON_HEADERS, Location: BLOB_PATH }, '{"error":"InvalidRequest","message":"Blob not found"}'));
  const offers: [string, Responder, "InvalidRequest" | "BlobNotFound" | null][] = [
    ["a complete 400 InvalidRequest with message exactly Blob not found", MISSING, "InvalidRequest"],
    ["a complete 400 BlobNotFound", BLOB_NOT_FOUND, "BlobNotFound"],
    ["ambiguous error name", json("400 Bad Request", '{"error":"RepoNotFound","err\\u006fr":"BlobNotFound"}'), null],
    ["ambiguous message", json("400 Bad Request", '{"error":"InvalidRequest","message":"other","message":"Blob not found"}'), null],
    ["unambiguous fields with nested and escaped text", json("400 Bad Request", '{"info":[{"error":"x:y"}],"err\\u006fr":"BlobNotFound","message":"\\"}:"}'), "BlobNotFound"],
    ["a complete 400 BlobNotFound with another message", missing("BlobNotFound", "Could not find blob"), "BlobNotFound"],
    ["InvalidRequest with message Blob not found.", missing("InvalidRequest", "Blob not found."), null],
    ["InvalidRequest with message blob not found", missing("InvalidRequest", "blob not found"), null],
    ["InvalidRequest without a message", missing("InvalidRequest"), null],
    ["an unrelated InvalidRequest", missing("InvalidRequest", 'Error: Params must have the property "cid"'), null],
    ["an unrelated 400", missing("RepoNotFound", "Could not find repo"), null],
    ["a 404 BlobNotFound", missing("BlobNotFound", "Blob not found", "404 Not Found"), null],
    ["a 400 BlobNotFound as text/plain", missing("BlobNotFound", "Blob not found", "400 Bad Request", { "Content-Type": "text/plain" }), null],
    ["a redirect", redirect, null],
    ["a reset", dropped, null],
    ["a truncated 400", truncated, null],
    ["Marked in place of Large", MARKED, null],
    ["Large with one more octet", octets(Buffer.concat([bx.Large.bytes, Buffer.from("x")])), null],
  ];
  for (const [name, answer, offer] of offers) {
    test(`${name} with continuing permission: ${offer === null ? "no upload" : "one exact upload"}`, async () => {
      const { attempt: a, seen } = await attempt({ records: [RECORD, RECORD], blobs: [answer, LARGE], uploads: [UPLOADED] });
      assert.equal(uploads(seen), offer === null ? 0 : 1);
      assert.equal(a.offer, offer);
      if (offer === null) {
        assertRequests(seen, ["record", "blob"]);
        assert.deepEqual([a.outcome, a.stage, a.dispatch, a.upload], ["unresolved", "first-read", null, null]);
        pending(a.read);
      } else {
        assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
        assert.equal(a.outcome, "satisfied");
      }
    });
  }

  test("the evidence of a long message is bounded and its full length kept", async () => {
    const long = `Blob not found${"!".repeat(5_000)}`;
    const { attempt: a } = await attempt({ records: [RECORD], blobs: [missing("InvalidRequest", long)] });
    assert.deepEqual([a.offer, a.first.download?.message?.length, a.first.download?.messageChars], [null, 200, long.length]);
  });
});

// ---------------------------------------------------------------------------------------------

describe("the dispatch check", () => {
  const ended = (): IntentState => ({ permission: "ended", removal: "none" });
  const removed = (): IntentState => ({ permission: "continuing", removal: "known" });
  const script: Script = { records: [RECORD, RECORD], blobs: [MISSING, LARGE], uploads: [UPLOADED] };

  /** Zero uploads, the refusal named, nothing admitted. */
  async function zero(options: Options, reason: string): Promise<void> {
    const { attempt: a, seen } = await attempt(script, options);
    assert.equal(uploads(seen), 0);
    assertRequests(seen, ["record", "blob"]);
    assert.deepEqual([a.outcome, a.stage, a.dispatch, a.upload, a.second], ["unresolved", "dispatch", { allowed: false, reason }, null, null]);
    pending(a.read);
  }

  /** A binding that names the service for the first `n` calls, then `next`. */
  const turns = (n: number, next: (port: number) => number | null) => (port: number): Binding => {
    let calls = 0;
    return (did) => (did !== FIRST ? null : ++calls <= n ? port : next(port));
  };

  test("no binding: no request at all", async () => {
    const { attempt: a, seen } = await attempt(script, { resolve: () => () => null });
    assert.equal(seen.length, 0);
    assert.deepEqual([a.outcome, a.stage, a.first.stage, a.first.record.requested], ["unresolved", "first-read", "service", false]);
    pending(a.read);
  });

  test("the binding missing at dispatch: zero uploads", () => zero({ resolve: turns(1, () => null) }, "no-binding"));
  test("the binding names another service at dispatch: zero uploads", () => zero({ resolve: turns(1, (port) => port + 1) }, "other-service"));
  test("a session for another DID: zero uploads", () => zero({ session: { ...first, did: SECOND } }, "wrong-session"));
  test("another account's session: zero uploads", () => zero({ session: { ...first, account: "second", token: "control-second" } }, "wrong-session"));
  test("permission ended before dispatch: zero uploads", () => zero({ permission: (port) => permit(port, ended) }, "no-permission"));
  test("a known removal at dispatch: zero uploads", () => zero({ permission: (port) => permit(port, removed) }, "removed"));
  test("permission for another DID: zero uploads", () => zero({ permission: (port) => permit(port, undefined, bx.Large, SECOND) }, "other-delivery"));
  test("permission for another member: zero uploads", () => zero({ permission: (port) => permit(port, undefined, bx.Marked) }, "other-delivery"));

  for (const [name, change, reason] of [
    ["permission withdrawn", { permission: "ended", removal: "none" }, "no-permission"],
    ["a removal learned", { permission: "continuing", removal: "known" }, "removed"],
  ] as const) {
    test(`${name} while the first download is outstanding: zero uploads`, async () => {
      let state: IntentState = { permission: "continuing", removal: "none" };
      const withdraw: Responder = (seen, socket) => {
        state = change;
        MISSING(seen, socket);
      };
      const { attempt: a, seen } = await attempt({ ...script, blobs: [withdraw, LARGE] }, { permission: (port) => permit(port, () => state) });
      assertRequests(seen, ["record", "blob"]);
      assert.deepEqual([a.stage, a.dispatch], ["dispatch", { allowed: false, reason }]);
      pending(a.read);
    });
  }

  test("caller buffer reuse cannot change the sent bytes", async () => {
    const buffer = Buffer.from(bx.Large.bytes);
    const intended = intendBlob(FIRST, { ...bx.Large, bytes: buffer });
    buffer.fill(0);
    const reuse: Responder = (seen, socket) => {
      // The caller reuses its buffer and the snapshot's copy while the download is outstanding.
      buffer.fill(1);
      intended.bytes.fill(2);
      MISSING(seen, socket);
    };
    const { attempt: a, seen } = await attempt({ ...script, blobs: [reuse, LARGE] }, { intended });
    // assertRequests checks the exact Large octets on the permitted upload.
    assertRequests(seen, ["record", "blob", "upload", "record", "blob"]);
    assert.equal(a.outcome, "satisfied");
    exportsFile(a.read);
  });

  test("no saved failure authorizes a later send: a new sequence reads again first", async () => {
    const control = await startControl(scripted({ records: [RECORD, RECORD], blobs: [MISSING, LARGE], uploads: [UPLOADED] }));
    try {
      const resolve: Binding = (did) => (did === FIRST ? control.port : null);
      const refused = await repairBlob(resolve, first, intendBlob(FIRST, bx.Large), permit(control.port, ended));
      assert.deepEqual([refused.stage, refused.dispatch], ["dispatch", { allowed: false, reason: "no-permission" }]);
      // Later, with continuing permission: the new read finds Large and nothing is uploaded.
      const later = await repairBlob(resolve, first, intendBlob(FIRST, bx.Large), permit(control.port));
      assert.deepEqual([later.outcome, later.stage, later.upload], ["satisfied", "first-read", null]);
      await new Promise((r) => setTimeout(r, 50));
      assertRequests(control.seen, ["record", "blob", "record", "blob"]);
    } finally {
      await control.close();
    }
  });

  test("the dispatch check reads the intent's state at that moment and sends nothing", () => {
    let calls = 0;
    const intended = intendBlob(FIRST, bx.Large);
    const permission = { ...permit(2583), state: (): IntentState => (calls++, { permission: "continuing", removal: "none" }) };
    assert.deepEqual(admit(intended, permission, first, () => 2583), { allowed: true, port: 2583 });
    assert.equal(calls, 1);
  });
});

// ---------------------------------------------------------------------------------------------

describe("one decision for every blob read", () => {
  test("unequal member bytes at the intended record CID conflict through the same decision", () => {
    const intended = intendBlob(FIRST, bx.Large);
    const body = Buffer.from(reply(text(bx.Large.json), bx.Large.cid));
    const delivered = readRecordReply(FIRST, bx.Large.key, body);
    assert.ok(delivered.ok);
    const judged = judgeRecord(intended, { kind: "record", cid: delivered.delivery.cid, carried: checkJsonCarrier(delivered.delivery), delivery: delivered.delivery, octets: body.length, sha256: "-" });
    assert.ok("fetch" in judged);
    const meta = { contentType: [OCTET_STREAM], contentLength: null, chunked: false };
    const real = judgeDownload(intended, judged.fetch, judged.evidence, { kind: "bytes", bytes: bx.Large.bytes, meta });
    assert.equal(real.outcome, "satisfied");
    // The symbolic case: an intended snapshot with the same key, record CID and raw CID, one octet different.
    const other = new Uint8Array(bx.Large.bytes);
    other[other.length - 1]! ^= 1;
    const symbolic: IntendedBlob = { ...intended, bytes: other };
    const decided = judgeDownload(symbolic, judged.fetch, judged.evidence, { kind: "bytes", bytes: bx.Large.bytes, meta });
    assert.deepEqual([decided.outcome, decided.stage, decided.reason], ["conflict", "bytes", "unequal-bytes"]);
    pending(decided.read);
  });
});
