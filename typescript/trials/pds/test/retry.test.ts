// The controls of docs/alg2/2-9-inline-retry.md through the trial's own publisher, reconciliation
// read and retry gate (src/reconcile.ts) against two local control servers of control.ts: one
// receives the writes, the other serves the reads that the binding names for the same DID. Run on
// Node 24.14.0 with at most four workers, in a fresh network namespace (test/controls.sh).
//
// 1. An uncertain create of A, settled at a second service: every row of the retry table of
//    vectors/alg2/at-records.md §4, failed resolution, an invalid inner record, a duplicate wrapper
//    value, a local record limit and caller buffer reuse. A complete status failure stays distinct
//    from a dropped connection.
// 2. A withheld matching acknowledgment followed by a failed read.
// 3. After a successful recovery: an occupied-key error followed by RecordNotFound, a failed read,
//    another occupant and exact A. Only the last gives a file.
// 4. The retry gate: zero writes for every missing or stale premise and for a settled read; one
//    exact create for an unresolved attempt with both premises, then at most one read.
// 5. Unequal member bytes at the intended record CID, through the same decision as a real read.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkIsolation } from "../src/isolation.ts";
import { checkDescriptorFixture, checkFixture, K, type Member } from "../src/fixture.ts";
import { requestLog } from "../src/http.ts";
import {
  Clock,
  decide,
  gate,
  intend,
  publish,
  reconcile,
  retry,
  stipulate,
  type Binding,
  type Intended,
  type Premises,
  type Settlement,
} from "../src/reconcile.ts";
import { readRecord, recover, type Read, type Session } from "../src/xrpc.ts";
import { checkJsonCarrier, COLLECTION, inspectCarried, readRecordReply, Work } from "../src/witness.ts";
import { JSON_HEADERS, startControl, whole, type Control, type Responder, type Seen } from "./control.ts";

assert.ok((await checkIsolation()).ok, "controls require isolated loopback");
const fx = checkFixture();
const dx = checkDescriptorFixture(fx);
const FIRST = "did:plc:controlfirstaaaaaaaaaaaa";
const SECOND = "did:plc:controlsecondaaaaaaaaaaa";
const session: Session = { account: "first", handle: "first.control.test", did: FIRST, token: "control-first" };
const CREATE = "/xrpc/com.atproto.repo.createRecord";
const text = (bytes: Uint8Array): string => Buffer.from(bytes).toString("utf8");
const json = (status: string, body: string): Responder => (_, s) => s.end(whole(status, JSON_HEADERS, body));

/** A getRecord reply: uri, cid, then the record value. */
const reply = (did: string, key: string, cid: string, value: string): string =>
  `{"uri":"at://${did}/${COLLECTION}/${key}","cid":"${cid}","value":${value}}`;
const exactA = reply(FIRST, fx.A.key, fx.A.cid, text(fx.A.json));
/** A in another permitted JSON spelling: members reordered, whitespace, an escaped name. */
const respelledA = (() => {
  const value = JSON.parse(text(fx.A.json)) as { data: { $bytes: string } };
  return reply(FIRST, fx.A.key, fx.A.cid, ` { "\\u0024type" : "${COLLECTION}" ,\n "data" : { "$bytes" : "${value.data.$bytes}" } } `);
})();
const ack = (did: string, m: Member): string =>
  JSON.stringify({ uri: `at://${did}/${COLLECTION}/${m.key}`, cid: m.cid, commit: { cid: m.cid, rev: "3control" }, validationStatus: "unknown" });
const occupied = json("500 Internal Server Error", '{"error":"InternalServerError","message":"Internal Server Error"}');
const notFound = json("400 Bad Request", '{"error":"RecordNotFound","message":"Could not locate record"}');
const dropped: Responder = (_, s) => s.destroy();

/** The exact create body the trial's writer sends for A in the first repository. */
const createBody = `{"repo":"${FIRST}","collection":"${COLLECTION}","rkey":"${fx.A.key}","record":${text(fx.A.json)}}`;
/** The exact reconciliation query: DID, collection and key, no CID. */
const readPath = `/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(FIRST)}&collection=${COLLECTION}&rkey=${fx.A.key}`;

/** Two control servers: writes go to `writer`; the binding resolves FIRST to `reader`. */
async function withServices<T>(
  write: Responder,
  read: Responder,
  run: (s: { writer: Control; reader: Control; resolve: Binding }) => Promise<T>,
): Promise<T> {
  const writer = await startControl(write);
  const reader = await startControl(read);
  try {
    const resolve: Binding = (did) => (did === FIRST ? reader.port : null);
    const result = await run({ writer, reader, resolve });
    await new Promise((r) => setTimeout(r, 50));
    return result;
  } finally {
    await writer.close();
    await reader.close();
  }
}

/** Serves the given responders in turn, then refuses with a 400 RecordNotFound. */
function inTurn(...responders: Responder[]): Responder {
  let n = 0;
  return (seen, socket) => (responders[n++] ?? notFound)(seen, socket);
}

/** The read the server saw: method, exact path and query, no credential, no body. */
function assertRead(seen: Seen): void {
  assert.deepEqual([seen.method, seen.path, seen.authorization, seen.session, seen.contentType, seen.body.length], ["GET", readPath, false, null, null, 0]);
}

/** The create the server saw: method, path, dummy session, JSON and the exact body. */
function assertCreate(seen: Seen): void {
  assert.deepEqual([seen.method, seen.path, seen.session, seen.contentType], ["POST", CREATE, "control-first", "application/json"]);
  assert.equal(seen.body.toString("utf8"), createBody);
}

// An admitted P, held before any A attempt, from its own service.
const admittedP: Read = await (async () => {
  const control = await startControl(json("200 OK", reply(FIRST, fx.P.key, fx.P.cid, text(fx.P.json))));
  try {
    return await readRecord(control.port, FIRST, fx.P.key);
  } finally {
    await control.close();
  }
})();
assert.ok(admittedP.ok && admittedP.kind === "proof");

/** P together with what this attempt supplies. */
const withP = (settlement: Settlement) => recover([admittedP, settlement.read], fx.A.key);

/** No A from this attempt: P stays pending with its evidence, and nothing exports. */
function noA(settlement: Settlement): void {
  assert.notEqual(settlement.outcome, "satisfied");
  assert.equal(settlement.read.ok, false);
  const r = withP(settlement);
  assert.deepEqual(
    { body: r.body, signers: r.signers, author: r.author, pending: r.pending, file: r.file, gaps: r.gaps },
    { body: false, signers: [], author: null, pending: 1, file: null, gaps: 1 },
  );
  assert.deepEqual(r.sources.map((s) => [s.did, s.key, s.cid]), [[FIRST, fx.P.key, fx.P.cid]]);
}

/** The exact signed claim from P and this attempt's read. */
function exportsClaim(settlement: Settlement): void {
  assert.equal(settlement.outcome, "satisfied");
  const r = withP(settlement);
  assert.deepEqual(r.file, fx.claim);
  assert.equal(r.file?.length, 278);
  assert.deepEqual([r.signers, r.author, r.exportStatus], [[K], true, "exact"]);
}

/** One uncertain create of A, dropped after its body arrived, settled at the reader. */
async function uncertain(read: Responder, resolve?: Binding) {
  return withServices(dropped, read, async (s) => {
    const published = await publish(s.writer.port, resolve ?? s.resolve, session, intend(FIRST, fx.A), new Clock());
    assert.equal(s.writer.seen.length, 1);
    assertCreate(s.writer.seen[0]!);
    assert.equal(published.attempt.view.status, "uncertain");
    assert.equal(published.attempt.ack?.status, "unresolved");
    return { ...published, settlement: published.settlement!, reads: s.reader.seen };
  });
}

// ---------------------------------------------------------------------------------------------

describe("an uncertain create of A, read at a second service", () => {
  test("the create body arrives, the connection closes without a response: an uncertain write", async () => {
    const r = await uncertain(json("200 OK", exactA));
    const view = r.attempt.view;
    assert.ok(view.status === "uncertain" && view.reason === "transport" && view.httpStatus === null && view.error === null);
    assert.ok(view.status === "uncertain" && (view.failure === "connection" || view.failure === "incomplete"));
  });

  test("A with its own CID in another permitted spelling: satisfied, P verifies K, the exact 278 octets", async () => {
    const r = await uncertain(json("200 OK", respelledA));
    assert.equal(r.reads.length, 1);
    assertRead(r.reads[0]!);
    assert.deepEqual([r.settlement.outcome, r.settlement.cid, r.settlement.did, r.settlement.key], ["satisfied", fx.A.cid, FIRST, fx.A.key]);
    assert.ok(r.settlement.read.ok && Buffer.from(r.settlement.read.member).equals(fx.A.bytes));
    exportsClaim(r.settlement);
  });

  test("P's record and CID at A's URI: another occupant, member-mismatch kept", async () => {
    const r = await uncertain(json("200 OK", reply(FIRST, fx.A.key, fx.P.cid, text(fx.P.json))));
    assert.deepEqual([r.settlement.outcome, r.settlement.cid, r.settlement.later], ["conflict", fx.P.cid, "member-mismatch"]);
    noA(r.settlement);
  });

  test("a descriptor at A's key with its own record CID: another occupant, blob-unavailable, no download", async () => {
    const r = await uncertain(json("200 OK", reply(FIRST, fx.A.key, dx.cid, dx.json)));
    assert.deepEqual([r.settlement.outcome, r.settlement.cid, r.settlement.later], ["conflict", dx.cid, "blob-unavailable"]);
    assert.deepEqual(r.reads.map((s) => s.path), [readPath], "no getBlob");
    noA(r.settlement);
  });

  for (const [name, body] of [
    ["P's record advertised with A's CID", reply(FIRST, fx.A.key, fx.A.cid, text(fx.P.json))],
    ["A advertised with P's CID", reply(FIRST, fx.A.key, fx.P.cid, text(fx.A.json))],
  ] as const) {
    test(`${name}: record-mismatch, unresolved`, async () => {
      const r = await uncertain(json("200 OK", body));
      assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.reason, r.settlement.cid], ["unresolved", "record", "record-mismatch", null]);
      noA(r.settlement);
    });
  }

  test("A and its CID at a repost's URI: wrong location, unresolved", async () => {
    const r = await uncertain(json("200 OK", reply(SECOND, fx.A.key, fx.A.cid, text(fx.A.json))));
    assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.reason], ["unresolved", "reply", "unavailable"]);
    noA(r.settlement);
  });

  test("RecordNotFound: unresolved, the complete status and error name kept, no vacancy", async () => {
    const r = await uncertain(notFound);
    assert.deepEqual(
      [r.settlement.outcome, r.settlement.stage, r.settlement.reason, r.settlement.httpStatus, r.settlement.error],
      ["unresolved", "transport", "status", 400, "RecordNotFound"],
    );
    noA(r.settlement);
  });

  test("no response to the read: unresolved, distinct from a status failure", async () => {
    const r = await uncertain(dropped);
    assert.equal(r.settlement.outcome, "unresolved");
    assert.ok(r.settlement.reason === "connection" || r.settlement.reason === "incomplete", r.settlement.reason);
    assert.deepEqual([r.settlement.httpStatus, r.settlement.error], [null, null]);
    noA(r.settlement);
  });

  test("failed resolution: no read request, unresolved", async () => {
    const r = await uncertain(json("200 OK", exactA), () => null);
    assert.equal(r.reads.length, 0);
    assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.requested], ["unresolved", "service", false]);
    noA(r.settlement);
  });

  test("a duplicate-key error alone, with no read: unresolved", async () => {
    await withServices(occupied, json("200 OK", exactA), async (s) => {
      const published = await publish(s.writer.port, () => null, session, intend(FIRST, fx.A), new Clock());
      const view = published.attempt.view;
      assert.ok(view.status === "uncertain" && view.failure === "status" && view.httpStatus === 500 && view.error === "InternalServerError");
      assert.deepEqual([published.settlement?.outcome, published.settlement?.requested, s.reader.seen.length], ["unresolved", false, 0]);
      noA(published.settlement!);
    });
  });

  test("an invalid inner record: unresolved", async () => {
    const value = text(fx.A.json).replace(/}$/, ',"extra":1}');
    const r = await uncertain(json("200 OK", reply(FIRST, fx.A.key, fx.A.cid, value)));
    assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.reason], ["unresolved", "record", "invalid-record"]);
    noA(r.settlement);
  });

  test("a duplicate wrapper value: unresolved", async () => {
    const r = await uncertain(json("200 OK", exactA.replace(/}$/, `,"value":${text(fx.A.json)}}`)));
    assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.reason], ["unresolved", "reply", "unavailable"]);
    noA(r.settlement);
  });

  test("a local record limit leaves the read unfinished: unresolved", async () => {
    const value = text(fx.A.json).replace(/}$/, `${" ".repeat(600_000)}}`);
    const r = await uncertain(json("200 OK", reply(FIRST, fx.A.key, fx.A.cid, value)));
    assert.deepEqual([r.settlement.outcome, r.settlement.stage, r.settlement.reason, r.settlement.httpStatus], ["unresolved", "limit", "local-limit", 200]);
    noA(r.settlement);
  });

  test("caller buffer reuse cannot change the intended bytes", async () => {
    await withServices(dropped, json("200 OK", exactA), async (s) => {
      const bytes = Buffer.from(fx.A.bytes);
      const intended = intend(FIRST, { ...fx.A, bytes });
      const result = publish(s.writer.port, s.resolve, session, intended, new Clock());
      bytes.fill(0);
      const published = await result;
      assertCreate(s.writer.seen[0]!);
      exportsClaim(published.settlement!);
      assert.ok(Buffer.from(intended.bytes).equals(fx.A.bytes));
    });
  });
});

describe("a withheld acknowledgment", () => {
  test("a matching acknowledgment withheld at the client boundary, then a failed read: unresolved, no A", async () => {
    await withServices(json("200 OK", ack(FIRST, fx.A)), occupied, async (s) => {
      const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), new Clock(), new Work(), { withhold: true });
      // The experiment's log holds the matching acknowledgment. The publisher saw none.
      assert.ok(published.attempt.ack?.status === "acknowledged" && published.attempt.ack.cid === fx.A.cid);
      assert.deepEqual(published.attempt.view, { status: "uncertain", reason: "withheld", failure: null, httpStatus: null, error: null });
      const settlement = published.settlement!;
      assert.deepEqual([settlement.outcome, settlement.httpStatus, settlement.error], ["unresolved", 500, "InternalServerError"]);
      assert.equal(s.reader.seen.length, 1);
      noA(settlement);
    });
  });
});

describe("after a successful recovery", () => {
  test("only exact A gives a file: RecordNotFound, a failed read and another occupant give none", async () => {
    const reads = inTurn(json("200 OK", exactA), notFound, occupied, json("200 OK", reply(FIRST, fx.A.key, fx.P.cid, text(fx.P.json))), json("200 OK", exactA));
    await withServices(occupied, reads, async (s) => {
      // The first recovery: an uncertain attempt satisfied by exact A.
      const firstRead = await reconcile(s.resolve, intend(FIRST, fx.A));
      exportsClaim(firstRead);
      const outcomes: string[] = [];
      for (let i = 0; i < 4; i += 1) {
        const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), new Clock());
        const view = published.attempt.view;
        assert.ok(view.status === "uncertain" && view.httpStatus === 500 && view.error === "InternalServerError", "the failed create stays visible");
        const settlement = published.settlement!;
        outcomes.push(`${settlement.outcome} ${settlement.httpStatus}`);
        if (i < 3) noA(settlement);
        else exportsClaim(settlement);
      }
      assert.deepEqual(outcomes, ["unresolved 400", "unresolved 500", "conflict 200", "satisfied 200"]);
      assert.equal(s.writer.seen.length, 4);
      assert.equal(s.reader.seen.length, 5);
      for (const seen of s.reader.seen) assertRead(seen);
      // P's own evidence is untouched by every failure.
      assert.ok(admittedP.ok && Buffer.from(admittedP.member).equals(fx.P.bytes));
    });
  });

  test("an occupied-key error is not success: one fresh read follows and RecordNotFound leaves it unresolved", async () => {
    await withServices(occupied, notFound, async (s) => {
      const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), new Clock());
      assert.equal(s.reader.seen.length, 1);
      assertRead(s.reader.seen[0]!);
      assert.deepEqual([published.settlement?.outcome, published.settlement?.requested, published.settlement?.error], ["unresolved", true, "RecordNotFound"]);
      noA(published.settlement!);
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("the retry gate", () => {
  const path = (key = fx.A.key, did = FIRST) => ({ did, collection: COLLECTION, key });
  const both = (at: number): Premises => ({ permission: "continuing", removal: "none", vacancy: { ...path(), at } });

  /** An attempt whose create was dropped, then a read with the given answer, then the gate. */
  async function attempt(read: Responder, run: (a: { s: { writer: Control; reader: Control; resolve: Binding }; clock: Clock; published: Awaited<ReturnType<typeof publish>> }) => Promise<void>) {
    await withServices(inTurn(dropped, json("200 OK", ack(FIRST, fx.A))), read, async (s) => {
      const clock = new Clock();
      const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), clock);
      await run({ s, clock, published });
    });
  }

  const refusals: [string, Responder, (lastDispatch: number, clock: Clock) => Premises, Uint8Array | null, string][] = [
    ["no vacancy premise", notFound, () => ({ permission: "continuing", removal: "none", vacancy: null }), null, "no-vacancy"],
    ["a vacancy for another path", notFound, (_, c) => ({ permission: "continuing", removal: "none", vacancy: { ...path(fx.P.key), at: c.tick() } }), null, "other-path"],
    ["a vacancy for another DID", notFound, (_, c) => ({ permission: "continuing", removal: "none", vacancy: { ...path(fx.A.key, SECOND), at: c.tick() } }), null, "other-path"],
    ["changed bytes", notFound, (_, c) => both(c.tick()), fx.P.bytes, "changed-bytes"],
    ["no continuing authorization", notFound, (_, c) => ({ ...both(c.tick()), permission: "ended" }), null, "no-permission"],
    ["a known removal", notFound, (_, c) => ({ ...both(c.tick()), removal: "known" }), null, "removed"],
    ["a vacancy predating the uncertain create", notFound, (last) => both(last - 1), null, "stale-vacancy"],
    ["a vacancy equal to the dispatch tick", notFound, (last) => both(last), null, "stale-vacancy"],
    ["a satisfied read with both premises", json("200 OK", exactA), (_, c) => both(c.tick()), null, "satisfied"],
    ["a conflicting read with both premises", json("200 OK", reply(FIRST, fx.A.key, fx.P.cid, text(fx.P.json))), (_, c) => both(c.tick()), null, "conflict"],
  ];
  for (const [name, read, premises, bytes, reason] of refusals) {
    test(`zero writes: ${name}`, async () => {
      await attempt(read, async ({ s, clock, published }) => {
        const before = requestLog.length;
        const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, premises(published.attempt.lastDispatch, clock), bytes ?? fx.A.bytes, clock);
        assert.deepEqual([r.gate, r.result], [{ allowed: false, reason }, null]);
        await new Promise((resolve) => setTimeout(resolve, 50));
        assert.deepEqual([s.writer.seen.length, s.reader.seen.length, requestLog.length - before], [1, 1, 0]);
      });
    });
  }

  test("RecordNotFound after an uncertain create establishes no vacancy: zero writes", async () => {
    await attempt(notFound, async ({ s, clock, published }) => {
      assert.deepEqual([published.settlement?.httpStatus, published.settlement?.error], [400, "RecordNotFound"]);
      const premises: Premises = { permission: "continuing", removal: "none", vacancy: null };
      const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, premises, fx.A.bytes, clock);
      assert.deepEqual([r.gate, r.result], [{ allowed: false, reason: "no-vacancy" }, null]);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(s.writer.seen.length, 1);
    });
  });

  test("an unresolved attempt with both premises: one exact create, acknowledged, and no further request", async () => {
    await attempt(notFound, async ({ s, clock, published }) => {
      const callerBytes = Buffer.from(fx.A.bytes);
      const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, both(clock.tick()), callerBytes, clock);
      assert.deepEqual(r.gate, { allowed: true });
      // The caller reuses its buffer while the create is in flight.
      callerBytes.fill(0);
      const done = await r.result!;
      assert.equal(done.attempt.view.status, "acknowledged");
      assert.equal(done.settlement, null);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(s.writer.seen.length, 2);
      assertCreate(s.writer.seen[1]!);
      assert.ok(s.writer.seen[1]!.body.equals(s.writer.seen[0]!.body), "identical request body octets");
      assert.equal(s.reader.seen.length, 1);
    });
  });

  test("a retry that loses the race reads once and writes nothing more, even when that read fails", async () => {
    await withServices(inTurn(dropped, occupied, occupied), inTurn(notFound, occupied, json("200 OK", exactA)), async (s) => {
      const clock = new Clock();
      const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), clock);
      const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, both(clock.tick()), fx.A.bytes, clock);
      const done = await r.result!;
      const view = done.attempt.view;
      assert.ok(view.status === "uncertain" && view.httpStatus === 500 && view.error === "InternalServerError");
      assert.deepEqual([done.settlement?.outcome, done.settlement?.httpStatus], ["unresolved", 500]);
      noA(done.settlement!);
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert.deepEqual([s.writer.seen.length, s.reader.seen.length], [2, 2]);
      assert.ok(s.writer.seen[1]!.body.equals(s.writer.seen[0]!.body));
    });
  });

  test("a retry that loses the race to exact A is satisfied by its one read, the failed create kept", async () => {
    await withServices(inTurn(dropped, occupied), inTurn(notFound, json("200 OK", exactA)), async (s) => {
      const clock = new Clock();
      const published = await publish(s.writer.port, s.resolve, session, intend(FIRST, fx.A), clock);
      const done = await retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, both(clock.tick()), fx.A.bytes, clock).result!;
      assert.ok(done.attempt.ack?.status === "unresolved" && done.attempt.ack.httpStatus === 500);
      exportsClaim(done.settlement!);
      assert.deepEqual([s.writer.seen.length, s.reader.seen.length], [2, 2]);
    });
  });

  test("one retry is single use even when the first call is still pending", async () => {
    await attempt(notFound, async ({ s, clock, published }) => {
      const premises = both(clock.tick());
      const send = () => retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, premises, fx.A.bytes, clock);
      const first = send();
      const second = send();
      await Promise.all([first.result, second.result]);
      assert.equal(s.writer.seen.length, 2, "one original dispatch and one retry");
      assert.ok(first.gate.allowed && !second.gate.allowed && second.result === null);
    });
  });

  test("an attempt cannot borrow another unresolved read at the same path", async () => {
    await attempt(json("200 OK", exactA), async ({ s, clock, published }) => {
      exportsClaim(published.settlement!);
      const other = stipulate(intend(FIRST, fx.A), clock);
      const r = retry(s.writer.port, s.resolve, session, published.attempt, other.settlement, both(clock.tick()), fx.A.bytes, clock);
      await r.result;
      assert.equal(s.writer.seen.length, 1);
      assert.ok(!r.gate.allowed && r.result === null);
    });
  });

  test("an unresolved retry may not retry again", async () => {
    await withServices(occupied, notFound, async (s) => {
      const clock = new Clock();
      const original = stipulate(intend(FIRST, fx.A), clock);
      const r = retry(s.writer.port, s.resolve, session, original.attempt, original.settlement, both(clock.tick()), fx.A.bytes, clock);
      const done = await r.result!;
      assert.equal(done.settlement?.outcome, "unresolved");
      const another = retry(s.writer.port, s.resolve, session, done.attempt, done.settlement!, both(clock.tick()), fx.A.bytes, clock);
      await another.result;
      assert.deepEqual([s.writer.seen.length, s.reader.seen.length], [1, 1]);
      assert.ok(!another.gate.allowed && another.result === null);
    });
  });

  test("the intended snapshot survives buffer reuse while waiting to dispatch", async () => {
    await attempt(notFound, async ({ s, clock, published }) => {
      const premises = both(clock.tick());
      assert.ok(gate(published.attempt, published.settlement!, premises, fx.A.bytes).allowed);
      published.attempt.intended.json.fill(0);
      published.attempt.intended.bytes.fill(0);
      const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, premises, fx.A.bytes, clock);
      await r.result;
      assertCreate(s.writer.seen[1]!);
    });
  });

  test("known removal before dispatch ends a planned retry", async () => {
    await attempt(notFound, async ({ s, clock, published }) => {
      const premises = both(clock.tick());
      assert.ok(gate(published.attempt, published.settlement!, premises, fx.A.bytes).allowed);
      for (const current of [{ ...premises, removal: "known" } as const, premises]) {
        const r = retry(s.writer.port, s.resolve, session, published.attempt, published.settlement!, current, fx.A.bytes, clock);
        assert.equal(r.result, null);
      }
      assert.equal(s.writer.seen.length, 1);
    });
  });

  test("the gate checks the attempt's own path", () => {
    const clock = new Clock();
    const a = { intended: intend(FIRST, fx.A), lastDispatch: clock.tick(), ack: null, view: { status: "uncertain", reason: "stipulated", failure: null, httpStatus: null, error: null } } as const;
    const settlement = decide(intend(FIRST, fx.P), { kind: "no-service" });
    assert.throws(() => gate(a, settlement, both(clock.tick()), fx.A.bytes), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------

describe("one decision for every read", () => {
  /** The real checks of A's reply, as a reconciliation read makes them. */
  function observed(intended: Intended) {
    const body = Buffer.from(exactA);
    const delivery = readRecordReply(FIRST, intended.key, body);
    assert.ok(delivery.ok);
    const carried = checkJsonCarrier(delivery.delivery);
    const inspected = carried.ok ? inspectCarried(carried, new Work()) : null;
    return { kind: "record" as const, cid: delivery.delivery.cid, carried, inspected, replyOctets: body.length, replySha256: "-", padded: false };
  }

  test("unequal member bytes at the intended record CID conflict through the same decision", () => {
    const intended = intend(FIRST, fx.A);
    const real = observed(intended);
    assert.equal(decide(intended, real).outcome, "satisfied");
    // The symbolic case: the same digest and record CID, one octet of the member different.
    assert.ok(real.inspected?.ok);
    const other = new Uint8Array(real.inspected.member);
    other[other.length - 1]! ^= 1;
    const symbolic = { ...real, inspected: { ...real.inspected, member: other } };
    const settlement = decide(intended, symbolic);
    assert.deepEqual([settlement.outcome, settlement.stage, settlement.reason, settlement.cid], ["conflict", "bytes", "unequal-bytes", fx.A.cid]);
    noA(settlement);
  });
});
