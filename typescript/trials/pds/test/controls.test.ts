// The control table of docs/alg2/2-5-local-pds.md, "HTTP boundary", through the trial's own client
// against the local control server of control.ts. Run on Node 24.14.0 with at most four workers.
//
// The two long cases wait for the real 10-second deadline: the deadline is absolute, so a test
// that shortened it would not show that.

import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkFixture, K, type Member } from "../src/fixture.ts";
import { DEADLINE_MS, MAX_BODY, MAX_HEADERS, request } from "../src/http.ts";
import { createRecord, readRecord, recover, type Read, type Session } from "../src/xrpc.ts";
import { COLLECTION } from "../src/witness.ts";
import { chunk, chunkedHead, JSON_HEADERS, LAST_CHUNK, startControl, whole, type Responder } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const session = (did: string): Session => ({ account: "control", handle: "control.test", did, token: "control-token" });
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");

/** A getRecord reply in the shape the PDS returned: uri, cid, then the record value. */
const reply = (did: string, m: Member, value = text(m.json)): string =>
  `{"uri":"at://${did}/${COLLECTION}/${m.key}","cid":"${m.cid}","value":${value}}`;

const ack = (did: string, m: Member, cid = m.cid, key = m.key): string =>
  JSON.stringify({ uri: `at://${did}/${COLLECTION}/${key}`, cid, commit: { cid: m.cid, rev: "3control" }, validationStatus: "unknown" });

/** Serves fixed replies by DID and key; anything else is a 400 RecordNotFound. */
function records(table: Record<string, Responder | string>): Responder {
  return (seen, socket) => {
    const url = new URL(seen.path, "http://127.0.0.1");
    const entry = table[`${url.searchParams.get("repo")} ${url.searchParams.get("rkey")}`];
    if (typeof entry === "function") return entry(seen, socket);
    if (entry === undefined) {
      socket.end(whole("400 Bad Request", JSON_HEADERS, '{"error":"RecordNotFound","message":"no"}'));
      return;
    }
    socket.end(whole("200 OK", JSON_HEADERS, entry));
  };
}

async function withControl<T>(respond: Responder, run: (port: number, seen: () => number) => Promise<T>): Promise<T> {
  const control = await startControl(respond);
  try {
    return await run(control.port, () => control.seen.length);
  } finally {
    await control.close();
  }
}

/** A failed read with no delivery, at the given stage and reason. */
function failed(read: Read, stage: string, reason?: string): void {
  assert.equal(read.ok, false);
  if (read.ok) return;
  assert.equal(read.stage, stage);
  if (reason !== undefined) assert.equal(read.reason, reason);
  assert.equal("member" in read, false);
}

describe("create acknowledgments", () => {
  test("the exact URI and CID count as an acknowledgment", async () => {
    await withControl(
      (_, s) => s.end(whole("200 OK", JSON_HEADERS, ack(FIRST, fx.A))),
      async (port, count) => {
        const result = await createRecord(port, session(FIRST), fx.A);
        assert.equal(result.status, "acknowledged");
        assert.equal(count(), 1);
      },
    );
  });

  test("an acknowledgment with the wrong URI is an unresolved write, not retried", async () => {
    await withControl(
      (_, s) => s.end(whole("200 OK", JSON_HEADERS, ack(FIRST, fx.A, fx.A.cid, fx.P.key))),
      async (port, count) => {
        const result = await createRecord(port, session(FIRST), fx.A);
        assert.deepEqual([result.status, result.status === "unresolved" && result.reason], ["unresolved", "wrong-uri"]);
        assert.equal(count(), 1);
      },
    );
  });

  test("an acknowledgment with the wrong CID is an unresolved write, not retried", async () => {
    await withControl(
      (_, s) => s.end(whole("200 OK", JSON_HEADERS, ack(FIRST, fx.A, fx.P.cid))),
      async (port, count) => {
        const result = await createRecord(port, session(FIRST), fx.A);
        assert.deepEqual([result.status, result.status === "unresolved" && result.reason], ["unresolved", "wrong-cid"]);
        assert.equal(count(), 1);
      },
    );
  });
});

describe("body bounds", () => {
  const padded = (extra: number): Buffer => {
    const body = Buffer.from(reply(FIRST, fx.A), "utf8");
    return Buffer.concat([body, Buffer.alloc(MAX_BODY - body.length + extra, 0x20)]);
  };
  const chunked = (body: Buffer): Responder => (_, s) => {
    s.write(chunkedHead());
    for (let at = 0; at < body.length; at += 65_536) s.write(chunk(body.subarray(at, at + 65_536)));
    s.end(LAST_CHUNK);
  };

  test("a valid reply chunked without a length, padded to exactly the limit, admits the same member", async () => {
    await withControl(chunked(padded(0)), async (port) => {
      const read = await readRecord(port, FIRST, fx.A.key);
      assert.equal(read.ok, true);
      if (!read.ok) return;
      assert.equal(read.replyOctets, MAX_BODY);
      assert.deepEqual(read.member, fx.A.bytes);
      assert.equal(read.cid, fx.A.cid);
    });
  });

  test("one more octet with its length declared stops before the body", async () => {
    const body = padded(1);
    await withControl(
      (_, s) => s.end(whole("200 OK", JSON_HEADERS, body)),
      async (port) => failed(await readRecord(port, FIRST, fx.A.key), "transport", "declared-too-large"),
    );
  });

  test("an oversized declared length stops without reading a body", async () => {
    await withControl(
      (_, s) => s.end(whole("200 OK", { ...JSON_HEADERS, "Content-Length": String(8 * MAX_BODY) }, "{}")),
      async (port) => failed(await readRecord(port, FIRST, fx.A.key), "transport", "declared-too-large"),
    );
  });

  test("one more octet chunked without a length stops without a delivery", async () => {
    await withControl(chunked(padded(1)), async (port) =>
      failed(await readRecord(port, FIRST, fx.A.key), "transport", "body-overflow"),
    );
  });

  test("one more octet delimited by connection close stops without a delivery", async () => {
    const body = padded(1);
    await withControl(
      (_, s) => {
        s.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n");
        s.end(body);
      },
      async (port) => failed(await readRecord(port, FIRST, fx.A.key), "transport", "body-overflow"),
    );
  });
});

describe("raw HTTP response boundaries", () => {
  const valid = reply(FIRST, fx.A);
  const prefix = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n";
  const suffix = "Connection: close\r\n\r\n";
  const head = (size: number) => {
    const base = prefix + "X: ";
    return base + " ".repeat(size - base.length - suffix.length - 3) + "x\r\n" + suffix;
  };

  test("exactly 16 KiB, with the final CRLF split over writes", async () => {
    const bytes = head(MAX_HEADERS);
    await withControl((_, s) => {
      s.write(bytes.slice(0, -1));
      setImmediate(() => s.end(bytes.slice(-1) + valid));
    }, async (port) => {
      const read = await readRecord(port, FIRST, fx.A.key);
      assert.ok(read.ok);
      assert.deepEqual(read.member, fx.A.bytes);
    });
  });

  const cases = [
    ["one byte over, including status line and blank line", head(MAX_HEADERS + 1), "header-overflow"],
    ["leading spaces in field value", prefix + "X:" + " ".repeat(900_000) + "a\r\n" + suffix, "header-overflow"],
    ["blank preamble before an oversized head", "\r\n\r\n" + head(MAX_HEADERS + 1), "invalid-head"],
    ["many short fields", prefix + "a:\r\n".repeat(10_000) + suffix, "header-overflow"],
    ["interim responses before a valid reply", "HTTP/1.1 103 Early Hints\r\n\r\n".repeat(5) + prefix + suffix, "interim"],
  ] as const;
  for (const [name, bytes, reason] of cases) {
    test(name, async () => {
      await withControl((_, s) => s.end(bytes + valid), async (port) => {
        failed(await readRecord(port, FIRST, fx.A.key), "transport", reason);
      });
    });
  }

  test("unannounced trailers cannot supply a delivery", async () => {
    await withControl((_, s) => {
      s.write(chunkedHead());
      s.write(chunk(Buffer.from(valid)));
      s.end("0\r\nX:" + " ".repeat(200_000) + "a\r\n\r\n");
    }, async (port) => failed(await readRecord(port, FIRST, fx.A.key), "transport", "trailers"));
  });

  test("a transfer coding before chunked is refused", async () => {
    await withControl((_, s) => {
      s.write(chunkedHead().toString().replace("chunked", "gzip, chunked"));
      s.write(chunk(Buffer.from(valid)));
      s.end(LAST_CHUNK);
    }, async (port) => failed(await readRecord(port, FIRST, fx.A.key), "transport", "transfer-encoding"));
  });
});

describe("transport failures supply no delivery and no follow-up request", () => {
  const valid = reply(FIRST, fx.A);
  const cases: [string, Responder, string][] = [
    [
      "short body against its declared length",
      (_, s) => s.end(whole("200 OK", { ...JSON_HEADERS, "Content-Length": String(valid.length + 10) }, valid)),
      "incomplete",
    ],
    [
      "redirect to a valid reply",
      (_, s) => s.end(whole("302 Found", { Location: "/xrpc/com.atproto.repo.getRecord?x=1", ...JSON_HEADERS }, valid)),
      "status",
    ],
    ["wrong media type", (_, s) => s.end(whole("200 OK", { "Content-Type": "text/plain" }, valid)), "media-type"],
    [
      "unmatched quote in the charset",
      (_, s) => s.end(whole("200 OK", { "Content-Type": 'application/json; charset="utf-8' }, valid)),
      "media-type",
    ],
    [
      "two conflicting Content-Type fields",
      (_, s) => s.end(whole("200 OK", { ...JSON_HEADERS, "content-type": "text/plain" }, valid)),
      "media-type",
    ],
    [
      "a content encoding after 1000 short headers within the byte limit",
      (_, s) => {
        const extra = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`X${i}`, "a"]));
        s.end(whole("200 OK", { ...JSON_HEADERS, ...extra, "Content-Encoding": "gzip" }, valid));
      },
      "content-encoding",
    ],
    [
      "compressed response",
      (_, s) => s.end(whole("200 OK", { ...JSON_HEADERS, "Content-Encoding": "gzip" }, gzipSync(valid))),
      "content-encoding",
    ],
    ["non-200 with valid bytes", (_, s) => s.end(whole("203 Non-Authoritative Information", JSON_HEADERS, valid)), "status"],
    [
      "response headers above 16 KiB",
      (_, s) => s.end(whole("200 OK", { ...JSON_HEADERS, "X-Fill": "x".repeat(17_000) }, valid)),
      "header-overflow",
    ],
  ];
  for (const [name, respond, failure] of cases) {
    test(name, async () => {
      await withControl(respond, async (port, count) => {
        failed(await readRecord(port, FIRST, fx.A.key), "transport", failure);
        await new Promise((resolve) => setTimeout(resolve, 100));
        assert.equal(count(), 1);
      });
    });
  }

  test("a body that keeps dripping past the absolute deadline", { timeout: 30_000 }, async () => {
    let timer: NodeJS.Timeout | undefined;
    await withControl(
      (_, s) => {
        s.write(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${MAX_BODY}\r\n\r\n`);
        timer = setInterval(() => s.write(" "), 200);
        s.on("close", () => clearInterval(timer));
      },
      async (port, count) => {
        const start = Date.now();
        failed(await readRecord(port, FIRST, fx.A.key), "transport", "deadline");
        const elapsed = Date.now() - start;
        assert.ok(elapsed >= DEADLINE_MS - 50 && elapsed < DEADLINE_MS + 2_000, `elapsed ${elapsed}`);
        assert.equal(count(), 1);
      },
    );
    clearInterval(timer);
  });

  test("no response at all times out", { timeout: 30_000 }, async () => {
    await withControl(
      () => undefined,
      async (port, count) => {
        failed(await readRecord(port, FIRST, fx.A.key), "transport", "deadline");
        assert.equal(count(), 1);
      },
    );
  });

  test("the transport itself refuses a 200 that is not JSON on any path", async () => {
    await withControl(
      (_, s) => s.end(whole("200 OK", { "Content-Type": "application/jsonx" }, "{}")),
      async (port) => {
        const result = await request({ port, method: "GET", path: "/xrpc/_health" });
        assert.deepEqual([result.ok, !result.ok && result.failure], [false, "media-type"]);
      },
    );
  });
});

describe("reply and record checks", () => {
  test("a repeated value field leaves the reply unavailable", async () => {
    const twice = reply(FIRST, fx.A).replace(/}$/, `,"value":${text(fx.A.json)}}`);
    await withControl(records({ [`${FIRST} ${fx.A.key}`]: twice }), async (port) =>
      failed(await readRecord(port, FIRST, fx.A.key), "reply", "unavailable"),
    );
  });

  test("a wrong URI leaves the reply unavailable", async () => {
    await withControl(records({ [`${FIRST} ${fx.A.key}`]: reply(SECOND, fx.A) }), async (port) =>
      failed(await readRecord(port, FIRST, fx.A.key), "reply", "unavailable"),
    );
  });

  test("a duplicate data field inside the record is refused as invalid-record", async () => {
    const value = text(fx.A.json).replace('"data":', `"data":{"$bytes":"AA=="},"data":`);
    await withControl(records({ [`${FIRST} ${fx.A.key}`]: reply(FIRST, fx.A, value) }), async (port) =>
      failed(await readRecord(port, FIRST, fx.A.key), "record", "invalid-record"),
    );
  });
});

describe("recovery keeps gaps open", () => {
  const ok = (did: string, m: Member): string => reply(did, m);
  const broken: Responder = (_, s) => s.end(whole("500 Internal Server Error", JSON_HEADERS, '{"error":"InternalServerError"}'));

  test("P alone while the required A read fails: P stays pending and nothing exports", async () => {
    await withControl(records({ [`${FIRST} ${fx.P.key}`]: ok(FIRST, fx.P), [`${FIRST} ${fx.A.key}`]: broken }), async (port) => {
      const p = await readRecord(port, FIRST, fx.P.key);
      const a = await readRecord(port, FIRST, fx.A.key);
      assert.equal(p.ok, true);
      failed(a, "transport", "status");
      const result = recover([p, a], fx.A.key);
      assert.deepEqual(
        { body: result.body, signers: result.signers, author: result.author, pending: result.pending, file: result.file, gaps: result.gaps },
        { body: false, signers: [], author: null, pending: 1, file: null, gaps: 1 },
      );
      assert.deepEqual(result.sources.map((s) => s.did), [FIRST]);
    });
  });

  test("after a complete first recovery, a failed repost read leaves P + repost pending", async () => {
    await withControl(
      records({
        [`${FIRST} ${fx.P.key}`]: ok(FIRST, fx.P),
        [`${FIRST} ${fx.A.key}`]: ok(FIRST, fx.A),
        [`${SECOND} ${fx.A.key}`]: broken,
      }),
      async (port) => {
        const p = await readRecord(port, FIRST, fx.P.key);
        const a1 = await readRecord(port, FIRST, fx.A.key);
        const first = recover([p, a1], fx.A.key);
        assert.deepEqual(first.file, fx.claim);
        assert.deepEqual(first.signers, [K]);
        const a2 = await readRecord(port, SECOND, fx.A.key);
        failed(a2, "transport", "status");
        const second = recover([p, a2], fx.A.key);
        assert.deepEqual(
          { body: second.body, signers: second.signers, author: second.author, pending: second.pending, file: second.file },
          { body: false, signers: [], author: null, pending: 1, file: null },
        );
      },
    );
  });
});
