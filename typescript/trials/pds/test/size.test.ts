// The control table of docs/alg2/2-7-server-size.md through the trial's own client paths (recover,
// writeSelection, deliverBlob, readBlobRecord) against the local control server of control.ts.
// Run on Node 24.14.0 with at most four workers, in a fresh network namespace (test/controls.sh).
//
// 1. Keep the selection intact: four selections. Each keeps the verified K and the true author
//    flag. Only the repost of A exports, and it exports exactly the 278 octets.
// 2. One selection writer: [Inline, Maximum, Over] sends nothing; [Inline, Maximum] sends exactly
//    create, upload, create. Counted at the server.
// 3. Upload outcomes: only a complete HTTP 413 is a size refusal. A reset, or a 413 cut short, is an
//    interrupted upload. None allows a create.
// 4. Maximum downloads: the ceiling is the selected member's exact length, 8,388,608 octets.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkBlobFixture, checkFixture, checkSizeFixture, K, rawCid, type Member } from "../src/fixture.ts";
import { requestLog } from "../src/http.ts";
import {
  deliverBlob,
  readBlobRecord,
  readRecord,
  recover,
  selectBlob,
  writeSelection,
  type Recovery,
  type Session,
  type Upload,
} from "../src/xrpc.ts";
import { COLLECTION, prepareJsonRecord } from "../src/witness.ts";
import { chunk, chunkedHead, JSON_HEADERS, LAST_CHUNK, startControl, whole, type ControlOptions, type Responder, type Seen } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const bx = checkBlobFixture(fx);
const sx = checkSizeFixture(fx);
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const session: Session = { account: "control", handle: "control.test", did: FIRST, token: "control-token" };
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");
const OCTETS = { "Content-Type": "application/octet-stream" };
const UPLOAD = "/xrpc/com.atproto.repo.uploadBlob";
const CREATE = "/xrpc/com.atproto.repo.createRecord";
const GET_RECORD = "/xrpc/com.atproto.repo.getRecord";
const GET_BLOB = "/xrpc/com.atproto.sync.getBlob";
const MAXIMUM_RAW = rawCid(sx.Maximum.key);

/** P with its last bit flipped: a shaped proof naming A that fails against A, at its own key and CID. */
const flippedBytes = new Uint8Array(fx.P.bytes);
flippedBytes[flippedBytes.length - 1]! ^= 0x01;
const preparedFlip = prepareJsonRecord(flippedBytes);
assert.ok(preparedFlip.ok && preparedFlip.blob === null);
const FLIPPED: Member = {
  name: "P flipped",
  bytes: flippedBytes,
  key: preparedFlip.key,
  cid: preparedFlip.cid,
  record: preparedFlip.record,
  json: preparedFlip.json,
};
assert.notEqual(FLIPPED.key, fx.P.key);

// ---------------------------------------------------------------------------------------------
// Scripted replies

const reply = (did: string, m: { key: string; cid: string; json: Uint8Array }): string =>
  `{"uri":"at://${did}/${COLLECTION}/${m.key}","cid":"${m.cid}","value":${text(m.json)}}`;
const ack = (m: Member): string =>
  JSON.stringify({ uri: `at://${FIRST}/${COLLECTION}/${m.key}`, cid: m.cid, commit: { cid: m.cid, rev: "3control" }, validationStatus: "unknown" });
const json = (status: string, body: string): Responder => (_, s) => s.end(whole(status, JSON_HEADERS, body));
const octets = (body: Uint8Array): Responder => (_, s) => s.end(whole("200 OK", OCTETS, Buffer.from(body)));
const MAXIMUM_UPLOADED = `{"blob":{"$type":"blob","ref":{"$link":"${MAXIMUM_RAW}"},"mimeType":"application/octet-stream","size":8388608}}`;
const MISSING = json("400 Bad Request", '{"error":"BlobNotFound","message":"Blob not found"}');
const TOO_LARGE = '{"error":"PayloadTooLarge","message":"request entity too large"}';

interface Routes {
  /** Responders by "did key" for getRecord. */
  records?: Record<string, Responder>;
  /** Responders for getBlob by raw CID; a list answers successive requests in turn. */
  blobs?: Record<string, Responder | Responder[]>;
  upload?: Responder;
}

function routes(r: Routes): Responder {
  const counts = new Map<string, number>();
  return (seen, socket) => {
    const url = new URL(seen.path, "http://127.0.0.1");
    if (url.pathname === UPLOAD) return (r.upload ?? json("200 OK", MAXIMUM_UPLOADED))(seen, socket);
    if (url.pathname === CREATE) {
      const key = JSON.parse(seen.body.toString("utf8")).rkey as string;
      const member = [sx.Inline, sx.Maximum].find((m) => m.key === key)!;
      return json("200 OK", ack(member))(seen, socket);
    }
    if (url.pathname === GET_RECORD) {
      const entry = r.records?.[`${url.searchParams.get("repo")} ${url.searchParams.get("rkey")}`];
      if (entry !== undefined) return entry(seen, socket);
    }
    if (url.pathname === GET_BLOB) {
      const cid = url.searchParams.get("cid")!;
      const entry = r.blobs?.[cid];
      const n = counts.get(cid) ?? 0;
      counts.set(cid, n + 1);
      if (Array.isArray(entry) && entry[n] !== undefined) return entry[n]!(seen, socket);
      if (typeof entry === "function") return entry(seen, socket);
    }
    socket.end(whole("400 Bad Request", JSON_HEADERS, '{"error":"RecordNotFound","message":"no"}'));
  };
}

async function withControl<T>(respond: Responder, run: (port: number, seen: Seen[]) => Promise<T>, options?: ControlOptions): Promise<T> {
  const control = await startControl(respond, options);
  try {
    return await run(control.port, control.seen);
  } finally {
    await control.close();
  }
}

const recordAt = (did: string, m: { key: string; cid: string; json: Uint8Array }): Record<string, Responder> => ({
  [`${did} ${m.key}`]: json("200 OK", reply(did, m)),
});

/** The evidence that recovery reports whether or not an exact export exists. */
const evidence = (r: Recovery) => ({
  gaps: r.gaps,
  sources: r.sources.length,
  members: r.members,
  signers: r.signers,
  author: r.author,
  exportStatus: r.exportStatus,
  file: r.file === null ? null : r.file.length,
});

// ---------------------------------------------------------------------------------------------

describe("keep the selection intact", () => {
  test("A, P and P with its last bit flipped: K verified, author true, no signed export", async () => {
    const records = { ...recordAt(FIRST, fx.A), ...recordAt(FIRST, fx.P), ...recordAt(FIRST, FLIPPED) };
    await withControl(routes({ records }), async (port, seen) => {
      const a = await readRecord(port, FIRST, fx.A.key);
      const p = await readRecord(port, FIRST, fx.P.key);
      const flipped = await readRecord(port, FIRST, FLIPPED.key);
      // The flipped proof is admitted at its own recomputed key and CID.
      assert.ok(flipped.ok && flipped.kind === "proof" && flipped.cid === FLIPPED.cid && flipped.key === FLIPPED.key);
      const r = recover([a, p, flipped], fx.A.key);
      assert.deepEqual(evidence(r), { gaps: 0, sources: 3, members: 3, signers: [K], author: true, exportStatus: "not-the-selection", file: null });
      assert.deepEqual([r.verified, r.failed], [1, 1]);
      // An independent selection of the good pair still exports the exact 278 octets.
      const pair = recover([a, p], fx.A.key);
      assert.deepEqual(pair.file, fx.claim);
      assert.equal(pair.exportStatus, "exact");
      assert.equal(seen.length, 3);
    });
  });

  test("A, P and the proof for Large: K verified, author true, no signed export", async () => {
    const records = { ...recordAt(FIRST, fx.A), ...recordAt(FIRST, fx.P), ...recordAt(FIRST, bx.Proof) };
    await withControl(routes({ records }), async (port) => {
      const reads = [await readRecord(port, FIRST, fx.A.key), await readRecord(port, FIRST, fx.P.key), await readRecord(port, FIRST, bx.Proof.key)];
      const r = recover(reads, fx.A.key);
      assert.deepEqual(evidence(r), { gaps: 0, sources: 3, members: 3, signers: [K], author: true, exportStatus: "not-the-selection", file: null });
      assert.deepEqual([r.verified, r.failed], [1, 0]);
    });
  });

  test("A, P and Large itself: K verified, author true, no signed export", async () => {
    const records = { ...recordAt(FIRST, fx.A), ...recordAt(FIRST, fx.P), ...recordAt(FIRST, bx.Large) };
    await withControl(routes({ records, blobs: { [rawCid(bx.Large.key)]: octets(bx.Large.bytes) } }), async (port) => {
      const large = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
      assert.ok(large.ok && large.kind === "body");
      const r = recover([await readRecord(port, FIRST, fx.A.key), await readRecord(port, FIRST, fx.P.key), large], fx.A.key);
      assert.deepEqual(evidence(r), { gaps: 0, sources: 3, members: 3, signers: [K], author: true, exportStatus: "not-the-selection", file: null });
    });
  });

  test("A, P and A from the second repository: exactly the 278 octets", async () => {
    const records = { ...recordAt(FIRST, fx.A), ...recordAt(FIRST, fx.P), ...recordAt(SECOND, fx.A) };
    await withControl(routes({ records }), async (port) => {
      const a2 = await readRecord(port, SECOND, fx.A.key);
      const r = recover([await readRecord(port, FIRST, fx.A.key), await readRecord(port, FIRST, fx.P.key), a2], fx.A.key);
      // Repeated reads count as sources; the identical member counts once in the file.
      assert.deepEqual(evidence(r), { gaps: 0, sources: 3, members: 2, signers: [K], author: true, exportStatus: "exact", file: 278 });
      assert.deepEqual(r.file, fx.claim);
      assert.deepEqual(r.sources.map((s) => s.did), [FIRST, FIRST, SECOND]);
    });
  });

  test("Proof, good Large and a failed second read of Large: one gap, no signed export", async () => {
    const records = { ...recordAt(FIRST, bx.Proof), ...recordAt(FIRST, bx.Large) };
    const blobs = { [rawCid(bx.Large.key)]: [octets(bx.Large.bytes), MISSING] };
    await withControl(routes({ records, blobs }), async (port, seen) => {
      const proof = await readRecord(port, FIRST, bx.Proof.key);
      const good = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
      const failed = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
      assert.ok(good.ok);
      assert.ok(!failed.ok && failed.stage === "download");
      const r = recover([proof, good, failed], bx.Large.key);
      assert.deepEqual(evidence(r), { gaps: 1, sources: 2, members: 2, signers: [K], author: true, exportStatus: "gaps", file: null });
      // The good pair alone still exports.
      assert.deepEqual(recover([proof, good], bx.Large.key).file, bx.file);
      assert.equal(seen.filter((s) => s.path.startsWith(GET_BLOB)).length, 2);
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("one selection writer", () => {
  test("the transport counts a request as soon as it starts", async () => {
    await withControl(routes({}), async (port) => {
      const before = requestLog.length;
      const writing = writeSelection(port, session, [sx.Inline]);
      const started = requestLog.length - before;
      const result = await writing;
      assert.equal(result.status, "written");
      assert.equal(started, 1);
      assert.equal(requestLog.length - before, 1);
      assert.equal(requestLog[before]?.outcome, "ok");
    });
  });

  test("[Inline, Maximum, Over] is unavailable before any request", async () => {
    await withControl(routes({}), async (_port, seen) => {
      const before = requestLog.length;
      const result = await writeSelection(_port, session, [sx.Inline, sx.Maximum, sx.Over]);
      assert.deepEqual(
        [result.status, result.status === "unavailable" && result.member, result.status === "unavailable" && result.reason, result.writes.length],
        ["unavailable", "Over", "unavailable", 0],
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.equal(seen.length, 0, "no request reached the server");
      assert.equal(requestLog.length, before, "no request left the client");
    });
  });

  test("[Inline, Maximum] sends exactly create, upload, create", async () => {
    await withControl(routes({}), async (port, seen) => {
      // Preparation finishes before the first acknowledgment. Change the caller's
      // buffer while Inline is in flight. Only the planned blob may leave the client.
      const bytes = sx.Maximum.bytes.slice();
      const writing = writeSelection(port, session, [sx.Inline, { name: "Maximum", bytes }]);
      bytes[128]! ^= 1;
      const result = await writing;
      assert.ok(seen[1]?.body.equals(sx.Maximum.bytes), "upload must use the prepared bytes");
      assert.equal(result.status, "written");
      assert.deepEqual(
        seen.map((s) => [s.method, s.path, s.authorization, s.contentType]),
        [
          ["POST", CREATE, true, "application/json"],
          ["POST", UPLOAD, true, "application/octet-stream"],
          ["POST", CREATE, true, "application/json"],
        ],
      );
      assert.ok(seen[0]!.body.toString("utf8").endsWith(`"record":${text(sx.Inline.json)}}`));
      assert.equal(seen[1]!.read.octets, 8_388_608);
      assert.ok(seen[2]!.body.toString("utf8").endsWith(`"record":${text(sx.Maximum.json)}}`));
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("upload outcomes", () => {
  const early: ControlOptions = { early: (_, path) => path === UPLOAD };
  const upload = async (respond: Responder, options?: ControlOptions): Promise<{ upload: Upload; seen: Seen[] }> =>
    withControl(
      routes({ upload: respond }),
      async (port, seen) => {
        const result = await deliverBlob(port, session, sx.Maximum);
        assert.equal(result.ack, null, "no create");
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.deepEqual(seen.map((s) => s.path), [UPLOAD], "no create and no follow-up");
        return { upload: result.upload, seen };
      },
      options,
    );

  test("a complete 413 after the whole body is a size refusal: no create", async () => {
    const { upload: u, seen } = await upload(json("413 Payload Too Large", TOO_LARGE));
    assert.deepEqual(u, { status: "size-refused", httpStatus: 413, error: "PayloadTooLarge", message: "request entity too large", sent: 8_388_608, received: TOO_LARGE.length });
    assert.equal(seen[0]!.read.octets, 8_388_608);
  });

  test("a 413 sent when the head arrives, body unread, is a size refusal: no create", async () => {
    const { upload: u, seen } = await upload((_, s) => {
      // Stop reading and answer at once. The connection stays open: the client closes it.
      s.pause();
      s.write(whole("413 Payload Too Large", JSON_HEADERS, TOO_LARGE));
    }, early);
    assert.equal(u.status, "size-refused");
    // The request declared 8,388,608 octets. The server read far fewer: the client cannot know how many.
    assert.equal(u.sent, 8_388_608);
    assert.equal(seen[0]!.declared, 8_388_608);
    assert.ok(seen[0]!.read.octets < 8_388_608, `server read ${seen[0]!.read.octets}`);
    console.log(`# 413 at head: declared ${seen[0]!.declared}, server read ${seen[0]!.read.octets}`);
  });

  test("a connection reset before any response is an interrupted upload, not a size refusal: no create", async () => {
    const { upload: u } = await upload((_, s) => s.resetAndDestroy(), early);
    assert.equal(u.status, "interrupted");
    if (u.status !== "interrupted") return;
    assert.deepEqual([u.failure, u.httpStatus, u.received], ["connection", null, null]);
    assert.ok(u.code === "ECONNRESET" || u.code === "EPIPE", `code ${u.code}`);
  });

  test("a 413 cut short after its head is an interrupted upload, not a size refusal: no create", async () => {
    const { upload: u } = await upload((_, s) => {
      s.pause();
      s.write(`HTTP/1.1 413 Payload Too Large\r\nContent-Type: application/json\r\nContent-Length: ${TOO_LARGE.length}\r\n\r\n${TOO_LARGE.slice(0, 10)}`);
      setTimeout(() => s.resetAndDestroy(), 50);
    }, early);
    assert.equal(u.status, "interrupted");
    if (u.status !== "interrupted") return;
    assert.deepEqual([u.failure, u.httpStatus], ["incomplete", 413]);
  });

  test("another failed status is neither a size refusal nor an interruption: no create", async () => {
    const { upload: u } = await upload(json("500 Internal Server Error", '{"error":"InternalServerError"}'));
    assert.deepEqual([u.status, u.status === "unresolved" && u.reason, u.status === "unresolved" && u.httpStatus], ["unresolved", "transport", 500]);
  });

  test("a 413 followed at once by a reset, 20 times: each is a complete 413 or an interruption, never a create", async () => {
    const tally = { "size-refused": 0, interrupted: 0 } as Record<string, number>;
    for (let i = 0; i < 20; i += 1) {
      const { upload: u } = await upload((_, s) => {
        s.write(whole("413 Payload Too Large", JSON_HEADERS, TOO_LARGE));
        s.resetAndDestroy();
      }, early);
      assert.ok(u.status === "size-refused" || u.status === "interrupted", u.status);
      // A size refusal always holds the complete 413 body; an interruption never claims one.
      if (u.status === "size-refused") assert.deepEqual([u.error, u.received], ["PayloadTooLarge", TOO_LARGE.length]);
      tally[u.status] = (tally[u.status] ?? 0) + 1;
    }
    console.log(`# 413 then reset: ${JSON.stringify(tally)}`);
  });
});

// ---------------------------------------------------------------------------------------------

describe("Maximum downloads", () => {
  const records = recordAt(FIRST, sx.Maximum);
  const MAX = sx.Maximum.bytes;
  const chunked = (body: Uint8Array): Responder => (_, s) => {
    s.write(chunkedHead("200 OK", "application/octet-stream"));
    for (let at = 0; at < body.length; at += 65_536) s.write(chunk(Buffer.from(body.subarray(at, at + 65_536))));
    s.end(LAST_CHUNK);
  };
  const blobRequests = (seen: Seen[]): number => seen.filter((s) => s.path.startsWith(GET_BLOB)).length;

  test("a complete chunked Maximum passes with one getBlob and a ceiling of 8,388,608", async () => {
    await withControl(routes({ records, blobs: { [MAXIMUM_RAW]: chunked(MAX) } }), async (port, seen) => {
      const before = requestLog.length;
      const read = await readBlobRecord(port, FIRST, sx.Maximum.key, selectBlob(sx.Maximum));
      assert.ok(read.ok && read.kind === "body");
      assert.ok(Buffer.from(read.member).equals(MAX), "Maximum differs from the selected bytes");
      assert.deepEqual(read.blob && [read.blob.did, read.blob.cid, read.blob.octets], [FIRST, MAXIMUM_RAW, 8_388_608]);
      assert.deepEqual(
        seen.map((s) => [s.method, s.path]),
        [
          ["GET", `${GET_RECORD}?repo=${encodeURIComponent(FIRST)}&collection=${COLLECTION}&rkey=${sx.Maximum.key}`],
          ["GET", `${GET_BLOB}?did=${encodeURIComponent(FIRST)}&cid=${MAXIMUM_RAW}`],
        ],
      );
      assert.deepEqual(
        requestLog.slice(before).map((l) => [l.operation, l.member, l.ceiling]),
        [
          ["com.atproto.repo.getRecord", "Maximum", 1_048_576],
          ["com.atproto.sync.getBlob", "Maximum", 8_388_608],
        ],
      );
      // A body alone: no signer, author false, no signed export.
      const r = recover([read], sx.Maximum.key);
      assert.deepEqual([r.body, r.signers, r.author, r.exportStatus, r.file], [true, [], false, "no-author", null]);
    });
  });

  const changed = new Uint8Array(MAX);
  changed[4_000_000] = 0x79;
  const failures: [string, Responder, string, string][] = [
    ["one byte over, declared", octets(Buffer.concat([MAX, Buffer.from("x")])), "download", "declared-too-large"],
    [
      "one byte over, separately chunked",
      (_, s) => {
        s.write(chunkedHead("200 OK", "application/octet-stream"));
        s.write(chunk(Buffer.from(MAX)));
        s.write(chunk(Buffer.from("x")));
        s.end(LAST_CHUNK);
      },
      "download",
      "body-overflow",
    ],
    ["a complete body one byte short", octets(MAX.subarray(0, MAX.length - 1)), "blob", "blob-mismatch"],
    ["one changed byte at the same length", octets(changed), "blob", "blob-mismatch"],
  ];
  for (const [name, respond, stage, reason] of failures) {
    test(`Maximum: ${name} gives ${reason}, no admitted body and no follow-up`, async () => {
      await withControl(routes({ records, blobs: { [MAXIMUM_RAW]: respond } }), async (port, seen) => {
        const read = await readBlobRecord(port, FIRST, sx.Maximum.key, selectBlob(sx.Maximum));
        assert.equal(read.ok, false);
        if (read.ok) return;
        assert.deepEqual([read.stage, read.reason, "member" in read], [stage, reason, false]);
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(blobRequests(seen), 1);
        assert.equal(seen.length, 2);
        // No fallback to the known bytes: the selection holds no body.
        const r = recover([read], sx.Maximum.key);
        assert.deepEqual([r.body, r.gaps, r.file], [false, 1, null]);
      });
    });
  }

  test("Large keeps its own ceiling of 32,769 octets", async () => {
    await withControl(routes({ records: recordAt(FIRST, bx.Large), blobs: { [rawCid(bx.Large.key)]: octets(bx.Large.bytes) } }), async (port) => {
      const before = requestLog.length;
      const read = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
      assert.ok(read.ok);
      assert.deepEqual(requestLog.slice(before).map((l) => [l.operation, l.ceiling]).at(-1), ["com.atproto.sync.getBlob", 32_769]);
    });
  });
});
