// The control table of docs/alg2/2-6-signed-blob.md, "Transfer limits and controls", through the
// trial's own client paths (deliverBlob, describeBlob, fetchBlob, readBlobRecord) against the
// local control server of control.ts. Run on Node 24.14.0 with at most four workers, in a fresh
// network namespace (test/controls.sh).
//
// Every failed read keeps the earlier Proof pending: no body, no signer, author null, no file.

import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkBlobFixture, checkFixture, K, rawCid, SIZE_32770_CID, type Member } from "../src/fixture.ts";
import { MAX_BLOB_BODY, requestLog } from "../src/http.ts";
import { createRecord, deliverBlob, readBlobRecord, readRecord, recover, selectBlob, type Read, type Session } from "../src/xrpc.ts";
import { checkJsonCarrier, COLLECTION } from "../src/witness.ts";
import { chunk, chunkedHead, JSON_HEADERS, LAST_CHUNK, startControl, whole, type Responder, type Seen } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const bx = checkBlobFixture(fx);
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const session: Session = { account: "control", handle: "control.test", did: FIRST, token: "control-token" };
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");
const LARGE_RAW = rawCid(bx.Large.key);
const MARKED_RAW = rawCid(bx.Marked.key);
const OCTETS = { "Content-Type": "application/octet-stream" };
const UPLOAD = "/xrpc/com.atproto.repo.uploadBlob";
const CREATE = "/xrpc/com.atproto.repo.createRecord";
const GET_BLOB = `/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(FIRST)}&cid=${LARGE_RAW}`;

// ---------------------------------------------------------------------------------------------
// Scripted replies

/** The four descriptor fields as raw JSON members, in the order given. */
const FIELDS = {
  type: '"$type":"blob"',
  ref: `"ref":{"$link":"${LARGE_RAW}"}`,
  mime: '"mimeType":"application/octet-stream"',
  size: '"size":32769',
} as const;
const descriptor = (...members: string[]): string => `{${members.join(",")}}`;
const CORRECT = descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime, FIELDS.size);
const uploaded = (blob: string): string => `{"blob":${blob}}`;

/** A getRecord reply in the PDS's shape: uri, cid, then the record value. */
const reply = (value: string, cid: string, did = FIRST, key = bx.Large.key): string =>
  `{"uri":"at://${did}/${COLLECTION}/${key}","cid":"${cid}","value":${value}}`;
const ack = (m: Member): string =>
  JSON.stringify({ uri: `at://${FIRST}/${COLLECTION}/${m.key}`, cid: m.cid, commit: { cid: m.cid, rev: "3control" }, validationStatus: "unknown" });
const PROOF_REPLY = reply(text(bx.Proof.json), bx.Proof.cid, FIRST, bx.Proof.key);
const LARGE_REPLY = reply(text(bx.Large.json), bx.Large.cid);

const json = (status: string, body: string): Responder => (_, s) => s.end(whole(status, JSON_HEADERS, body));
const octets = (body: Uint8Array, headers: Record<string, string> = OCTETS): Responder => (_, s) =>
  s.end(whole("200 OK", headers, Buffer.from(body)));
const LARGE_BLOB = octets(bx.Large.bytes);

interface Routes {
  upload?: Responder;
  large?: Responder;
  blob?: Responder;
}

/** Routes the trial's paths: uploadBlob, createRecord, getRecord by key, getBlob. */
function routes(r: Routes): Responder {
  return (seen, socket) => {
    const url = new URL(seen.path, "http://127.0.0.1");
    if (url.pathname === UPLOAD) return (r.upload ?? json("200 OK", uploaded(CORRECT)))(seen, socket);
    if (url.pathname === CREATE) return json("200 OK", ack(bx.Large))(seen, socket);
    if (url.pathname === "/xrpc/com.atproto.sync.getBlob") return (r.blob ?? LARGE_BLOB)(seen, socket);
    if (url.pathname === "/xrpc/com.atproto.repo.getRecord") {
      const key = url.searchParams.get("rkey");
      if (key === bx.Proof.key) return json("200 OK", PROOF_REPLY)(seen, socket);
      if (key === bx.Large.key) return (r.large ?? json("200 OK", LARGE_REPLY))(seen, socket);
    }
    socket.end(whole("400 Bad Request", JSON_HEADERS, '{"error":"RecordNotFound","message":"no"}'));
  };
}

async function withControl<T>(respond: Responder, run: (port: number, seen: Seen[]) => Promise<T>): Promise<T> {
  const control = await startControl(respond);
  try {
    return await run(control.port, control.seen);
  } finally {
    await control.close();
  }
}

const blobRequests = (seen: Seen[]): Seen[] => seen.filter((s) => s.path.startsWith("/xrpc/com.atproto.sync.getBlob"));
const creates = (seen: Seen[]): Seen[] => seen.filter((s) => s.path === CREATE);

/** Proof with this read: Proof stays pending, nothing exports. */
function stillPending(proof: Read, read: Read): void {
  const r = recover([proof, read], bx.Large.key);
  assert.deepEqual(
    { body: r.body, signers: r.signers, author: r.author, pending: r.pending, file: r.file },
    { body: false, signers: [], author: null, pending: 1, file: null },
  );
}

/** Proof, then Large, through the client paths. */
async function proofThenLarge(port: number): Promise<{ proof: Read; large: Read }> {
  const proof = await readRecord(port, FIRST, bx.Proof.key);
  assert.equal(proof.ok && proof.kind, "proof");
  const large = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
  return { proof, large };
}

function failedAt(read: Read, stage: string, reason: string): void {
  assert.equal(read.ok, false);
  if (read.ok) return;
  assert.deepEqual([read.stage, read.reason], [stage, reason]);
  assert.equal("member" in read, false);
}

// ---------------------------------------------------------------------------------------------

test("failed record writes and reads keep the measured error body length", async () => {
  const body = '{"error":"NotFound"}';
  await withControl(json("404 Not Found", body), async (port, seen) => {
    const ack = await createRecord(port, session, bx.Proof);
    const proof = await readRecord(port, FIRST, bx.Proof.key);
    const large = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
    assert.equal(ack.status, "unresolved");
    failedAt(proof, "transport", "status");
    failedAt(large, "transport", "status");
    assert.deepEqual([ack.received, proof.replyOctets, large.replyOctets], [20, 20, 20]);
    assert.equal(seen.length, 3);
    assert.equal(blobRequests(seen).length, 0);
  });
});

describe("upload descriptor", () => {
  test("a correct descriptor with reordered fields allows one create for Large", async () => {
    const reordered = uploaded(descriptor(FIELDS.size, FIELDS.mime, FIELDS.ref, FIELDS.type));
    await withControl(routes({ upload: json("200 OK", reordered) }), async (port, seen) => {
      const result = await deliverBlob(port, session, bx.Large);
      assert.equal(result.upload.status, "matched");
      assert.equal(result.ack?.status, "acknowledged");
      assert.deepEqual(
        seen.map((s) => [s.method, s.path, s.authorization, s.contentType]),
        [
          ["POST", UPLOAD, true, "application/octet-stream"],
          ["POST", CREATE, true, "application/json"],
        ],
      );
      // Exactly the 32,769 original octets, then exactly the prepared record.
      assert.ok(seen[0]!.body.equals(bx.Large.bytes));
      assert.ok(seen[1]!.body.toString("utf8").endsWith(`"record":${text(bx.Large.json)}}`));
    });
  });

  const refused: [string, Responder, string, string][] = [
    ["the upload fails", json("500 Internal Server Error", '{"error":"InternalServerError"}'), "unresolved", "transport"],
    ["the link is changed", json("200 OK", uploaded(descriptor(FIELDS.type, `"ref":{"$link":"${MARKED_RAW}"}`, FIELDS.mime, FIELDS.size))), "refused", "record-mismatch"],
    ["the size is changed", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime, '"size":32770'))), "refused", "record-mismatch"],
    ["the mimeType is changed", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, '"mimeType":"image/png"', FIELDS.size))), "refused", "invalid-record"],
    ["the $type is changed", json("200 OK", uploaded(descriptor('"$type":"blub"', FIELDS.ref, FIELDS.mime, FIELDS.size))), "refused", "invalid-record"],
    ["$type is omitted", json("200 OK", uploaded(descriptor(FIELDS.ref, FIELDS.mime, FIELDS.size))), "refused", "invalid-record"],
    ["ref is omitted", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.mime, FIELDS.size))), "refused", "invalid-record"],
    ["mimeType is omitted", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.size))), "refused", "invalid-record"],
    ["size is omitted", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime))), "refused", "invalid-record"],
    ["a field is added beside blob", json("200 OK", `{"blob":${CORRECT},"extra":1}`), "refused", "invalid-record"],
    ["a field is added inside blob", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime, FIELDS.size, '"extra":1'))), "refused", "invalid-record"],
    ["size is duplicated", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime, FIELDS.size, FIELDS.size))), "refused", "invalid-record"],
    ["size is written 32769.0", json("200 OK", uploaded(descriptor(FIELDS.type, FIELDS.ref, FIELDS.mime, '"size":32769.0'))), "refused", "invalid-record"],
    ["the reply holds no blob", json("200 OK", "{}"), "refused", "invalid-record"],
  ];
  for (const [name, respond, status, reason] of refused) {
    test(`${name}: no create for Large`, async () => {
      await withControl(routes({ upload: respond }), async (port, seen) => {
        const result = await deliverBlob(port, session, bx.Large);
        assert.deepEqual([result.upload.status, "reason" in result.upload && result.upload.reason], [status, reason]);
        assert.equal(result.ack, null);
        assert.deepEqual(seen.map((s) => s.path), [UPLOAD]);
      });
    });
  }

  test("a correct reply padded with 600,000 spaces stops on the host limit: unresolved, no create, no refusal", async () => {
    const padded = uploaded(CORRECT) + " ".repeat(600_000);
    await withControl(routes({ upload: json("200 OK", padded) }), async (port, seen) => {
      const result = await deliverBlob(port, session, bx.Large);
      assert.deepEqual([result.upload.status, "reason" in result.upload && result.upload.reason], ["unresolved", "host-limit"]);
      assert.equal(result.ack, null);
      assert.equal(creates(seen).length, 0);
    });
  });
});

describe("record before download", () => {
  test("the carrier reports blob-unavailable without bytes for Large's descriptor and the size 32770 descriptor", () => {
    const size32770 = text(bx.Large.json).replace('"size":32769', '"size":32770');
    for (const [value, cid] of [[text(bx.Large.json), bx.Large.cid], [size32770, SIZE_32770_CID]] as const) {
      const result = checkJsonCarrier({ did: FIRST, collection: COLLECTION, key: bx.Large.key, record: Buffer.from(value), cid });
      assert.deepEqual(result, { ok: false, reason: "blob-unavailable" });
    }
  });

  const size32770 = text(bx.Large.json).replace('"size":32769', '"size":32770');
  const cases: [string, string, string, string][] = [
    ["a wrong getRecord URI", reply(text(bx.Large.json), bx.Large.cid, SECOND), "reply", "unavailable"],
    ["an invalid descriptor", reply(text(bx.Large.json).replace("application/octet-stream", "image/png"), bx.Large.cid), "record", "invalid-record"],
    ["a wrong advertised CID", reply(text(bx.Large.json), bx.Marked.cid), "record", "record-mismatch"],
    ["a valid record for a different member under Large's key", reply(text(bx.Marked.json), bx.Marked.cid), "record", "member-mismatch"],
    ["a self-consistent descriptor with size 32770 and its own CID", reply(size32770, SIZE_32770_CID), "selection", "not-selected"],
  ];
  for (const [name, body, stage, reason] of cases) {
    test(`${name}: no blob request`, async () => {
      await withControl(routes({ large: json("200 OK", body) }), async (port, seen) => {
        const { proof, large } = await proofThenLarge(port);
        failedAt(large, stage, reason);
        assert.equal(blobRequests(seen).length, 0);
        stillPending(proof, large);
      });
    });
  }
});

describe("download", () => {
  test("the exact blob sent in chunks without a length gives the same verified file", async () => {
    const chunked: Responder = (_, s) => {
      s.write(chunkedHead("200 OK", "application/octet-stream"));
      for (let at = 0; at < bx.Large.bytes.length; at += 4096) s.write(chunk(Buffer.from(bx.Large.bytes.subarray(at, at + 4096))));
      s.end(LAST_CHUNK);
    };
    await withControl(routes({ blob: chunked }), async (port, seen) => {
      const { proof, large } = await proofThenLarge(port);
      assert.ok(large.ok);
      assert.deepEqual(large.blob && [large.blob.did, large.blob.cid, large.blob.octets], [FIRST, LARGE_RAW, 32_769]);
      const r = recover([proof, large], bx.Large.key);
      assert.deepEqual(r.file, bx.file);
      assert.deepEqual([r.signers, r.author], [[K], true]);
      // Reordered and repeated admitted results give the same file, with no further request.
      assert.deepEqual(recover([large, proof, large], bx.Large.key).file, bx.file);
      assert.deepEqual(
        seen.map((s) => [s.method, s.path, s.authorization]),
        [
          ["GET", `/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(FIRST)}&collection=${COLLECTION}&rkey=${bx.Proof.key}`, false],
          ["GET", `/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(FIRST)}&collection=${COLLECTION}&rkey=${bx.Large.key}`, false],
          ["GET", GET_BLOB, false],
        ],
      );
    });
  });

  const failures: [string, Responder, string, string][] = [
    ["HTTP 307 to the blob", (_, s) => s.end(whole("307 Temporary Redirect", { Location: GET_BLOB, ...OCTETS }, Buffer.from(bx.Large.bytes))), "download", "status"],
    ["a missing blob as HTTP 400 BlobNotFound", json("400 Bad Request", '{"error":"BlobNotFound","message":"Blob not found"}'), "download", "status"],
    ["a missing blob as HTTP 404", json("404 Not Found", '{"error":"NotFound","message":"Not Found"}'), "download", "status"],
    ["a JSON media type", octets(bx.Large.bytes, JSON_HEADERS), "download", "media-type"],
    ["a media type parameter", octets(bx.Large.bytes, { "Content-Type": "application/octet-stream; charset=binary" }), "download", "media-type"],
    ["two Content-Type fields", octets(bx.Large.bytes, { ...OCTETS, "content-type": "application/octet-stream" }), "download", "media-type"],
    ["a compressed response", octets(gzipSync(bx.Large.bytes), { ...OCTETS, "Content-Encoding": "gzip" }), "download", "content-encoding"],
    [
      "an interrupted stream",
      (_, s) => {
        s.write(`HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: ${bx.Large.bytes.length}\r\n\r\n`);
        s.write(Buffer.from(bx.Large.bytes.subarray(0, 16_384)));
        setTimeout(() => s.destroy(), 50);
      },
      "download",
      "incomplete",
    ],
    ["one byte over, declared", octets(Buffer.concat([bx.Large.bytes, Buffer.from("x")])), "download", "declared-too-large"],
    [
      "one byte over, separately chunked",
      (_, s) => {
        s.write(chunkedHead("200 OK", "application/octet-stream"));
        s.write(chunk(Buffer.from(bx.Large.bytes)));
        s.write(chunk(Buffer.from("x")));
        s.end(LAST_CHUNK);
      },
      "download",
      "body-overflow",
    ],
    ["a complete 32,768-octet prefix", octets(bx.Large.bytes.subarray(0, 32_768)), "blob", "blob-mismatch"],
    ["Marked in place of Large at the same length", octets(bx.Marked.bytes), "blob", "blob-mismatch"],
  ];
  for (const [name, respond, stage, reason] of failures) {
    test(`${name}: ${stage === "download" ? "transport failure, no follow-up" : reason}`, async () => {
      await withControl(routes({ blob: respond }), async (port, seen) => {
        const { proof, large } = await proofThenLarge(port);
        failedAt(large, stage, reason);
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(blobRequests(seen).length, 1);
        assert.equal(seen.length, 3);
        stillPending(proof, large);
      });
    });
  }

  test("the bound is Large's own 32,769 octets inclusive, below the 8,388,608 cap", async () => {
    assert.equal(MAX_BLOB_BODY, 8_388_608);
    await withControl(routes({}), async (port) => {
      const before = requestLog.length;
      assert.ok((await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large))).ok);
      assert.deepEqual(requestLog.slice(before).map((l) => [l.operation, l.ceiling]).at(-1), ["com.atproto.sync.getBlob", 32_769]);
    });
  });
});

describe("after a successful recovery", () => {
  /** The first getBlob gets Large, the second gets `then`. */
  const second = (then: Responder): Responder => {
    let n = 0;
    return (seen, socket) => (n++ === 0 ? LARGE_BLOB : then)(seen, socket);
  };
  const missing = json("400 Bad Request", '{"error":"BlobNotFound","message":"Blob not found"}');

  for (const [name, then, stage, reason] of [
    ["a failed download leaves Proof pending", missing, "download", "status"],
    ["a completed Marked body leaves Proof pending", octets(bx.Marked.bytes), "blob", "blob-mismatch"],
  ] as const) {
    test(name, async () => {
      await withControl(routes({ blob: second(then) }), async (port, seen) => {
        const { proof, large } = await proofThenLarge(port);
        assert.deepEqual(recover([proof, large], bx.Large.key).file, bx.file);
        const again = await readBlobRecord(port, FIRST, bx.Large.key, selectBlob(bx.Large));
        failedAt(again, stage, reason);
        assert.equal(blobRequests(seen).length, 2);
        stillPending(proof, again);
      });
    });
  }
});
