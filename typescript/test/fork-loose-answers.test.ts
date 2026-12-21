// Slice 4.27 (docs/alg2/4-27-loose.md), evidence 2: Loose offline from verified Connect with neither,
// either and both additional inputs, their arrival, assignment, permission, pins and members varied
// one at a time. The whole callback log of each run is written by hand first
// (./fork-loose-fixture.ts expectedLog).
//
// Callbacks (brief, evidence 2): 23 pins and 23 answers in every run reaching 37, since exploration
// finishes at e and s. The 21 reused questions take 42 lookups. An additional question takes two
// when its observation is established and one otherwise: 90 with neither, 91 with one, 92 with both.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest, basisRequests } from "../src/basis.ts";
import { encodeFile } from "../src/file.ts";
import type { Decision } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { replayRecordBasis } from "../src/retain.ts";
import { encodeValue, encodeValuePair } from "../src/value.ts";
import { questionParts } from "./retain-fixture.ts";
import {
  type Changes, choices, claimOf, connectRun, deliver, EMPTY_RESPONSE, EXTRA, expectedLog, extraFile, extraMembers, extraUse, FILES, grantFor, GRANTS, handTable, hex,
  columns, J, K, permissions, pinRows, positionIn, REFUSAL, REFUSAL_PUBLISHED, sha, SHARED_EMPTY, type Supply, type Tool, TOOLS, unassigned, unhex,
} from "./fork-loose-fixture.ts";
import { type Delivery, type Fork, forkOffline, ForkWork, type Logged } from "./fork-loose-recipient.ts";
import { exportWith } from "./reuse-fixture.ts";
import { ReuseWork, verifyReceived } from "./reuse-recipient.ts";

const CONNECT_FILE = (() => {
  const r = exportWith(connectRun().record).r;
  if (!r.ok) throw new Error("Connect unavailable");
  return r.bytes;
})();
const E = ["from-E", extraFile("E")] as const;
const S = ["from-S", extraFile("S")] as const;
const FULL: Supply = { handle: "", without: null };
const full = (tool: Tool): Supply => ({ ...FULL, handle: `from-${tool}` });

/** One attempt and its work. */
function attempt(extras: Parameters<typeof deliver>[1], x: Changes = {}, order: (d: Delivery[]) => Delivery[] = (d) => d) {
  const work = new ForkWork();
  return { fork: forkOffline(order(deliver(CONNECT_FILE, extras)), choices(x), work), work };
}
const totals = (f: Fork) => (["pins", "answer", "lookup"] as const).map((k) => f.run!.log.filter((l) => l.kind === k).length);
/** The components of the additional questions not established, in the order of their first failure. */
const missed = (f: Fork) => {
  const extra = new Set(TOOLS.map((t) => extraMembers(t)[5]!).map(hex));
  return [...new Set(f.run!.log.filter((l) => l.q !== null && extra.has(l.q) && (l.refused !== null || l.missing.length > 0)).map((l) => l.component))];
};

/** The whole refusal of §8: its bytes and site, nothing retained, and Connect still verifiable. */
function refused(f: Fork, supply: Record<Tool, Supply>, lookups: number, first: readonly Tool[]) {
  checkStop(f, 37, expectedLog(supply));
  assert.deepEqual(totals(f), [23, 23, lookups]);
  assert.deepEqual(missed(f), first);
}

function checkStop(f: Fork, site: 3 | 27 | 37, expected: Logged[]) {
  assert.equal(f.prior!.stage, "verified");
  assert.deepEqual([f.stage, f.reason], ["refused", "incomplete"]);
  assert.deepEqual(f.run!.log, expected);
  const { result, meter } = f.run!;
  assert.ok(!result.outcome.ok);
  assert.deepEqual(result.outcome.site, [["instructions", site]]);
  if (site === 37) {
    const bytes = resultBytes(encodeObservation(result.outcome.observation));
    assert.deepEqual([hex(bytes), bytes.length, sha(bytes)], [REFUSAL, ...REFUSAL_PUBLISHED]);
  }
  assert.deepEqual([result.basis, result.links, result.record, f.record], [null, null, null, null]);
  assert.deepEqual([meter.produce.bases, meter.assemblies, meter.records], [0, 0, 0]);
  const again = verifyReceived(f.prior!.verified!.received, claimOf("connect"), new ReuseWork());
  assert.equal(again.stage, "verified", "Connect remains verifiable");
}
function succeeded(f: Fork) {
  assert.deepEqual([f.stage, f.reason], ["success", ""]);
  assert.deepEqual(totals(f), [23, 23, 46]);
  const x = exportWith(f.record!).r;
  assert.ok(x.ok);
  assert.deepEqual([x.bytes.length, sha(x.bytes)], [FILES.loose.octets, FILES.loose.digest]);
}

describe("evidence 2: neither, either and both additional inputs", () => {
  test("the refusal by hand: 66 octets at the published digest", () => {
    assert.deepEqual([unhex(REFUSAL).length, sha(unhex(REFUSAL))], [...REFUSAL_PUBLISHED]);
  });

  test("neither: first uses 17 and 18 miss at E then S; the run still asks both tools at e and at s; 90 callbacks", () => {
    const none = { refused: "no source" };
    for (const supplements of [GRANTS(), []]) {
      const { fork } = attempt([], { supplements });
      refused(fork, { E: none, S: none }, 44, ["E", "S"]);
      const pins = fork.run!.log.filter((l) => l.kind === "pins");
      const missing = pins.flatMap((l, i) => (l.refused === null ? [] : [[i, l.component, l.q!.length / 2, sha(unhex(l.q!))]]));
      assert.deepEqual(missing, [[17, "E", 119, EXTRA.E.q], [18, "S", 119, EXTRA.S.q]], "the full requests of the actual run");
      assert.deepEqual(pins.slice(19).map((l) => [l.component, l.entry]), [["E", 10], ["S", 16], ["E", 11], ["S", 17]], "exploration goes on at e, then s");
      assert.deepEqual(TOOLS.map((t) => positionIn(handTable("loose"), extraUse(t))), [10, 17], "their places in Loose's table");
    }
  });

  test("only E: only S misses; only S: only E misses; 91 callbacks each", () => {
    refused(attempt([E]).fork, { E: full("E"), S: { refused: "no source" } }, 45, ["S"]);
    refused(attempt([S]).fork, { E: { refused: "no source" }, S: full("S") }, 45, ["E"]);
  });

  test("both: 92 callbacks and Loose's file; reversed arrival with the assignments kept gives the same bytes and log", () => {
    for (const order of [(d: Delivery[]) => d, (d: Delivery[]) => d.reverse()]) {
      const { fork } = attempt([E, S], {}, order);
      succeeded(fork);
      assert.deepEqual(fork.run!.log, expectedLog({ E: full("E"), S: full("S") }));
    }
  });

  test("the routes are closed after a success and after a refusal; every permission was asked once, in order", () => {
    const decided: Decision[] = [];
    for (const extras of [[E, S], [E]]) {
      decided.length = 0;
      const { fork } = attempt(extras, { decided });
      assert.deepEqual(decided, permissions("loose"));
      for (const column of fork.run!.table) {
        assert.throws(() => column.lookup(new Uint8Array(32)), /closed/);
        assert.throws(() => column.pins(null as never), /closed/);
        assert.throws(() => (column.answer as (q: unknown) => unknown)(null), /closed/);
      }
    }
  });
});

describe("evidence 2: six empty answers in Connect are six other questions", () => {
  test("Connect entries 2, 3, 10, 11, 16, 17 and Loose entries 2, 3, 11, 12, 18, 19: distinct requests, one 86-octet pair", () => {
    const { fork } = attempt([E, S]);
    const connect = fork.prior!.verified!.items.basis;
    const loose = replayRecordBasis(fork.record!);
    const q = new Set<string>();
    for (const [w, basis] of [["connect", connect], ["loose", loose]] as const) {
      const table = handTable(w);
      assert.equal(basisRequests(basis), table.length);
      SHARED_EMPTY[w].forEach((p, i) => {
        const e = basisRequest(basis, p);
        assert.deepEqual([e.name, e.index, hex(encodeValuePair(e.key).bytes)], [table[p]!.comp, "incoming", questionParts(table[p]!.q).key], `${w} ${p}`);
        assert.ok(e.response.form === "rows");
        const standalone = encodeValue(e.response.rows).bytes;
        assert.deepEqual([standalone.length, sha(standalone), encodeValuePair(e.response.rows).bytes.length], [...EMPTY_RESPONSE, 86], `${w} ${p}`);
        assert.equal(table[p]!.q, handTable("connect")[SHARED_EMPTY.connect[i]!]!.q, "the same question in both tables");
        q.add(table[p]!.q);
      });
    }
    assert.equal(q.size, 6);
    for (const t of TOOLS) {
      const [response, , , , , request] = extraMembers(t);
      assert.equal(sha(response!), EMPTY_RESPONSE[1], "the bytes Loose needs are already in Connect");
      assert.ok(!q.has(hex(request!)), "its question is not");
    }
  });
});

describe("reuse under the new reader's own choices", () => {
  // A rejected source gives no rows, body or proof. The pin stays the reader's, so its observation
  // is looked up once. No receipt lookup follows. The exact request is unchanged (04 §2).
  function rejected(entry: number, reason: string, pin?: string): Logged[] {
    const { comp, q, ev } = handTable("connect")[entry]!;
    return (["pins", "answer", "lookup"] as const).map((kind) => ({
      kind, component: comp, q, arg: kind === "lookup" ? pin ?? sha(ev.o) : q,
      source: null, refused: reason, entry: null, response: null, bodies: [], proofs: [], missing: [],
    }));
  }

  test("another binding: changing only E's trust choice stops reuse at 27, while S still answers", () => {
    const changed = columns().map((c) => c.name === "E" ? { ...c, trust: { ...c.trust, choice: Uint8Array.of(2) } } : c);
    const { fork } = attempt([E, S], { run: { columns: changed } });
    // Nine C requests take 36 callbacks. At 27 the batch asks E and S for incoming at R
    // (entries 9 and 15), pins first, then answers, then lookups. Only S supplies a receipt.
    const complete = expectedLog({ E: full("E"), S: full("S") });
    const [pin, answer, lookup] = rejected(9, "another binding");
    const support = complete.filter((x) => x.entry === 15);
    checkStop(fork, 27, [...complete.slice(0, 36), pin!, support[0]!, answer!, support[1]!, lookup!, ...support.slice(2)]);
    assert.deepEqual(totals(fork), [11, 11, 21]);
  });

  test("another authority: changing just the issuer or observer stops the first catalog read", () => {
    for (const run of [{ issuer: unhex(J) }, { observer: unhex(K) }]) {
      checkStop(attempt([E, S], { run }).fork, 3, rejected(4, "another authority"));
    }
  });

  test("another observation: change only the new reader's pin for the catalog destination", () => {
    const rows = pinRows("loose");
    assert.equal(rows[0]![1], handTable("connect")[4]!.q);
    rows[0]![2] = EXTRA.E.observation;
    checkStop(attempt([E, S], { pins: rows }).fork, 3, rejected(4, "another observation", EXTRA.E.observation));
  });
});

describe("evidence 2: each grant names one delivery, one component and one question", () => {
  test("a second E delivery under its own handle, assigned to S: wrong q for S alone; E's own delivery still serves E", () => {
    const { fork, work } = attempt([E, ["from-E-again", E[1]]], { supplements: [grantFor("E", "from-E"), grantFor("S", "from-E-again")] });
    const [a, b] = ["from-E", "from-E-again"].map((h) => hex(fork.arrivals.get(h)!.received!.digest));
    assert.equal(a, b, "one digest under two handles");
    refused(fork, { E: full("E"), S: { refused: "wrong q" } }, 45, ["S"]);
    assert.deepEqual([work.files, work.octets], [3, 35_824 + 2 * 1_187]);
  });

  test("the two deliveries swapped between the grants, the requests kept: wrong q for both, E first", () => {
    const { fork } = attempt([E, S], { supplements: [grantFor("E", "from-S"), grantFor("S", "from-E")] });
    refused(fork, { E: { refused: "wrong q" }, S: { refused: "wrong q" } }, 44, ["E", "S"]);
  });

  for (const tool of TOOLS) {
    test(`${tool} cannot take a matching request from an unassigned delivery`, () => {
      const other = tool === "E" ? "S" : "E";
      for (const { extras, supplements, reason, bothMissing } of unassigned(tool)) {
        const { fork } = attempt(extras, { supplements });
        const denied = { refused: reason };
        const second = bothMissing ? { refused: "no source" } : full(other);
        const supply = tool === "E" ? { E: denied, S: second } : { E: second, S: denied };
        refused(fork, supply, bothMissing ? 44 : 45, bothMissing ? ["E", "S"] : [tool]);
      }
    });
  }

  test("both correct deliveries, one grant denied: denied for that tool alone", () => {
    refused(attempt([E, S], { supplements: [grantFor("E", "from-E", false), grantFor("S", "from-S")] }).fork, { E: { refused: "denied" }, S: full("S") }, 45, ["E"]);
    refused(attempt([E, S], { supplements: [grantFor("E", "from-E"), grantFor("S", "from-S", false)] }).fork, { E: full("E"), S: { refused: "denied" } }, 45, ["S"]);
  });

  test("a denied grant is checked before looking for its absent delivery", () => {
    const { fork } = attempt([S], { supplements: [grantFor("E", "absent", false), grantFor("S", "from-S")] });
    refused(fork, { E: { refused: "denied" }, S: full("S") }, 45, ["E"]);
  });

  test("the assigned file must name just one request even if the right one is present", () => {
    const extra = encodeFile([...extraMembers("E"), extraMembers("S")[5]!]).bytes;
    refused(attempt([["from-E", extra], S]).fork, { E: { refused: "several requests" }, S: full("S") }, 45, ["E"]);
  });

  test("the new run denied: verified Connect, no route opened and no callback, whether by the fork grant or by the execution permission", () => {
    const { fork, work } = attempt([E, S], { grant: null });
    assert.deepEqual([fork.stage, fork.reason, fork.prior!.stage, fork.run], ["grant", "the new run is not authorized", "verified", null]);
    assert.deepEqual([work.callbacks, work.permissions, work.grantIndexes], [{ pins: 0, answer: 0, lookup: 0 }, 0, 0]);
    const seen: Decision[] = [];
    const other = attempt([E, S], { run: { decide: (d) => { seen.push(d); return d.kind !== "execution"; } } });
    assert.deepEqual([other.fork.stage, other.fork.reason], ["refused", "invalid-binding"]);
    assert.deepEqual(seen, permissions("loose").slice(0, 1));
    assert.deepEqual([other.fork.run!.log, other.work.callbacks], [[], { pins: 0, answer: 0, lookup: 0 }]);
  });

  test("a grant for another program or for another Replay's answers starts nothing", () => {
    const grant = choices().grant!;
    for (const [x, reason] of [[{ ...grant, program: choices().claim.pins[0]! }, "another program is authorized"],
      [{ ...grant, reuse: unhex(FILES.loose.items[5]![1]) }, "reuse is granted for another Replay"]] as const) {
      const { fork, work } = attempt([E, S], { grant: x });
      assert.deepEqual([fork.stage, fork.reason, fork.run, work.callbacks.pins], ["grant", reason, null, 0]);
    }
  });
});

describe("evidence 2: the recipient's pins, and what a partial delivery leaves", () => {
  test("only the two new pins swapped: each permitted source lacks the expected observation; both lookups miss; 90 callbacks", () => {
    const rows = pinRows("loose").map(([n, q, o]) => [n, q, o === EXTRA.E.observation ? EXTRA.S.observation : o === EXTRA.S.observation ? EXTRA.E.observation : o] as const);
    assert.equal(rows.filter((x, i) => x[2] !== pinRows("loose")[i]![2]).length, 2);
    const { fork, work } = attempt([E, S], { pins: rows as never });
    refused(fork, { E: { handle: "from-E", pin: EXTRA.S.observation }, S: { handle: "from-S", pin: EXTRA.E.observation } }, 44, ["E", "S"]);
    assert.equal(work.supplied.supplement, 2, "both responses were handed over; neither was established");
  });

  // By hand: without the observation or J's proof nothing names the receipt, so one lookup fewer.
  // Without the request the bodies arrived all the same, and nothing of the delivery is used.
  const LOST: readonly (readonly [member: string, lookups: number])[] =
    [["the response", 46], ["J's proof", 45], ["K's proof", 46], ["J's observation", 45], ["K's receipt", 46], ["the request", 45]];
  for (const tool of TOOLS) {
    test(`${tool} cannot borrow the exact proof or body from the other tool's delivery`, () => {
      const other = tool === "E" ? "S" : "E";
      for (const m of [1, 2, 3, 4]) {
        const members = extraMembers(tool);
        const moved = members[m]!;
        assert.ok(Buffer.compare(extraMembers(other)[0]!, moved) < 0, "the other response stays at member zero");
        const cut = encodeFile(members.filter((_, i) => i !== m)).bytes;
        const enlarged = encodeFile([...extraMembers(other), moved]).bytes;
        const { fork } = attempt([[`from-${tool}`, cut], [`from-${other}`, enlarged]]);
        const missing = { handle: `from-${tool}`, without: m };
        const intact = { handle: `from-${other}`, without: null, inserted: moved };
        const supply = tool === "E" ? { E: missing, S: intact } : { E: intact, S: missing };
        refused(fork, supply, LOST[m]![1], [tool]);
        assert.equal(fork.arrivals.get(intact.handle)!.received!.members, 7);
      }
    });

    test(`${tool}'s file without each of its members in turn, the other tool intact: what was supplied, and the refusal`, () => {
      LOST.forEach(([name, lookups], m) => {
        const cut = encodeFile(extraMembers(tool).filter((_, i) => i !== m)).bytes;
        const { fork } = attempt([E, S].map(([h, b]) => (h === `from-${tool}` ? [h, cut] as const : [h, b] as const)));
        const lost: Supply = m === 5 ? { refused: "no supplied request" } : { handle: `from-${tool}`, without: m };
        refused(fork, { E: full("E"), S: full("S"), [tool]: lost }, lookups, [tool]);
        const arrival = fork.arrivals.get(`from-${tool}`)!;
        const bodies = arrival.received!.members - arrival.roles.requests.length - arrival.roles.values.length - [...arrival.roles.proofs.values()].flat().length;
        assert.deepEqual([arrival.received!.members, bodies], [5, m === 3 || m === 4 ? 1 : 2], `without ${name}: what arrived`);
        const mine = fork.run!.log.filter((l) => l.component === tool && l.q === hex(extraMembers(tool)[5]!));
        const supplied = [mine.some((l) => l.response !== null), mine.flatMap((l) => l.bodies).length, mine.flatMap((l) => l.proofs).length];
        const expected = [[false, 2, 2], [true, 1, 0], [true, 2, 1], [true, 0, 1], [true, 1, 2], [false, 0, 0]];
        assert.deepEqual(supplied, expected[m], `without ${name}: what was supplied`);
      });
    });
  }
});
