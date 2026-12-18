// Slice 4.10 (docs/alg2/4-10-produce-basis.md), evidence 1: vectors/alg2/basis.md §§11–12 from
// signed deliveries. Every expected length, digest, permutation, count and concatenation below is
// the published one, copied from the vectors before any witness call; member 52 is cut from the
// committed withdrawal file by the 4.9 walker; each produced item is rebuilt from inspection by the
// hand encoder of ./basis-fixture.ts and both projections are compared with the local results.
//
// The opening questions of the brief.
// Why does changing a limit that nobody tested change one explanation and leave another alone?
//   Gate (./produce-arguments.test.ts): with on false or A empty the comparison never runs, yet the
//   static rule demands limit, so kept's Basis carries it and changes; input exports a directly and
//   no demanded instruction mentions limit, so input's Basis omits it and stays fixed.
// Which two uses lead to table position 7 at Withdraw? Run entry 6: the strict read of b in M at
//   instruction 18 and the correction's target lookup at instruction 24 (below).
// If a recipient has Connect's 21 responses at 01, which two empty answers does Loose still need?
//   I(b) in E and in S, at Loose's table positions 10 and 17 (below). Neither follows from the other.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisRequest, basisRequests, BasisWork, decodeBasis, projectBasis } from "../src/basis.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runShared, runStepInstruction, runStepInstance, runInstance } from "../src/program.ts";
import { sharedEntryFields, sharedUses } from "../src/shared.ts";
import { encodeRequest } from "../src/request.ts";
import { encodeValuePair } from "../src/value.ts";
import { linkEntry, linkPosition, ProduceWork } from "../src/produce.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { selectionOf, choiceOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, keyOfUse, at as askAt, I as incomingOf, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import { entryHex, inspectedSpec, MEMBER_52, withdrawalMember } from "./basis-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { againstRunner, checkItem, entriesOf, produce, runOf, site, type Inputs } from "./produce-fixture.ts";

// ---------------------------------------------------------------------------------------------
// §11 by hand: the published table

const ELEVEN: Record<"One" | "Two", Record<Snapshot, readonly [number, string]>> = {
  One: {
    start: [5806, "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c"],
    withdraw: [7480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
    restore: [9244, "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81"],
  },
  Two: {
    start: [5770, "529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d"],
    withdraw: [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"],
    restore: [9208, "8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9"],
  },
};
const ENTRIES: Record<Snapshot, readonly [entries: number, rows: number, empty: number, octets: number, digest: string]> = {
  start: [14, 13, 4, 4774, "01f74884b2c612b5e57c2cd6bddcf4dc4d9e4846efbb8bb5caa5c2c3d4b38d69"],
  withdraw: [21, 16, 8, 6589, "1250e216d3568741528c67c999257ba0ff011bc268f998f2998b9ed56599164a"],
  restore: [27, 19, 11, 8211, "b6a0b94697fd3bf57242b2babc7a2522bd3fc2d00fbca886d66eb3f151a9e8e3"],
};
/** For each distinct run entry in first-use order at Withdraw, its zero-based table position. */
const PERMUTATION = [18, 20, 19, 6, 13, 14, 7, 8, 15, 16, 10, 2, 9, 1, 17, 5, 0, 11, 3, 12, 4];

const ONE = hex(ONE_BYTES);
const TWO = hex(TWO_BYTES);
const lab = (name: "One" | "Two", snap: Snapshot, withhold?: number[]): Inputs => ({
  selection: () => (name === "Two" ? selectionOf(TWO, [hex(POLICY)]) : selectionOf(ONE, [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)])),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"], level: "replay",
  table: (log) => labTableOf(labOf(snap, withhold === undefined ? {} : { withhold }), log as Call[]),
  assignments: bindOf(),
});

/** Rows and emptiness of each strict response, from the hand encoder's view of the inspected item. */
function tableStats(b: ReturnType<typeof checkItem>) {
  const spec = inspectedSpec(b);
  const entries = spec.requests.map(entryHex).map(clean);
  let rows = 0;
  let empty = 0;
  for (let i = 0; i < basisRequests(b); i += 1) {
    const r = basisRequest(b, i).response;
    assert.equal(r.form, "rows");
    // The payload of a Set: its element count is the head of the payload array (all tables here are small).
    const pairHex = clean(spec.requests[i]!.response);
    const n = (pairHex.length > 0) ? rowsOf(pairHex) : 0;
    rows += n;
    if (n === 0) empty += 1;
  }
  const joined = entries.join("");
  return { entries, count: entries.length, rows, empty, octets: joined.length / 2, digest: sha(joined) };
}
/** The element count of a strict response pair: the payload array head after the type item. */
function rowsOf(pairHex: string): number {
  const bytes = unhex(pairHex);
  // [type, payload]: skip the pair head, then the whole type item, then read the payload head.
  let at = 1;
  at = skip(bytes, at);
  const h = bytes[at]!;
  const info = h & 31;
  return info < 24 ? info : info === 24 ? bytes[at + 1]! : (bytes[at + 1]! << 8) | bytes[at + 2]!;
}
function skip(b: Uint8Array, at: number): number {
  const h = b[at]!;
  const major = h >> 5;
  const info = h & 31;
  let n = info;
  let next = at + 1;
  if (info === 24) { n = b[next]!; next += 1; } else if (info === 25) { n = (b[next]! << 8) | b[next + 1]!; next += 2; } else if (info === 26) {
    n = ((b[next]! << 24) >>> 0) + (b[next + 1]! << 16) + (b[next + 2]! << 8) + b[next + 3]!;
    next += 4;
  }
  if (major === 2 || major === 3) return next + n;
  if (major === 4) {
    let x = next;
    for (let i = 0; i < n; i += 1) x = skip(b, x);
    return x;
  }
  if (major === 6) return skip(b, next);
  return next;
}

describe("§11: One and Two at Start, Withdraw and Restore", () => {
  test("each of the six items: the published length and digest, decoded, rebuilt by hand, both projections; the same run as the existing runner", () => {
    for (const name of ["One", "Two"] as const) {
      for (const snap of ["start", "withdraw", "restore"] as const) {
        const o = lab(name, snap);
        const p = produce(o);
        const [octets, digest] = ELEVEN[name][snap];
        checkItem(p.r, octets, digest);
        againstRunner(o, p);
      }
    }
  });

  test("One at Withdraw reproduces member 52 of the withdrawal file byte for byte", () => {
    const m = withdrawalMember(52);
    assert.deepEqual([m.length, sha(m)], [MEMBER_52.octets, MEMBER_52.digest]);
    const { r } = produce(lab("One", "withdraw"));
    assert.equal(hex(basisBytes(r.basis!)), hex(m));
  });

  test("the entry arrays at each snapshot: entries, rows, empty responses, octets and SHA-256; Start from Withdraw by hand", () => {
    const stats = (snap: Snapshot) => tableStats(checkItem(produce(lab("One", snap)).r, ...ELEVEN.One[snap]));
    const all = { start: stats("start"), withdraw: stats("withdraw"), restore: stats("restore") };
    for (const snap of ["start", "withdraw", "restore"] as const) {
      const s = all[snap];
      assert.deepEqual([s.count, s.rows, s.empty, s.octets, s.digest], ENTRIES[snap], snap);
    }
    // Two's tables equal One's at each snapshot: the readers ask identical questions.
    for (const snap of ["start", "withdraw", "restore"] as const) {
      assert.deepEqual(tableStats(checkItem(produce(lab("Two", snap)).r, ...ELEVEN.Two[snap])).entries, all[snap].entries, snap);
    }
    // At Start remove entries 0, 1, 4, 5, 9, 12 and 17 of Withdraw and empty the response at 10.
    const w = inspectedSpec(checkItem(produce(lab("One", "withdraw")).r, ...ELEVEN.One.withdraw)).requests;
    const drop = new Set([0, 1, 4, 5, 9, 12, 17]);
    const startFromWithdraw = w.flatMap((e, i) => {
      if (drop.has(i)) return [];
      if (i !== 10) return [clean(entryHex(e))];
      const pairHex = clean(e.response);
      const bytes = unhex(pairHex);
      const typeEnd = skip(bytes, 1);
      return [clean(entryHex({ ...e, response: hex(bytes.subarray(0, typeEnd)) + "80" }))];
    });
    assert.deepEqual(startFromWithdraw, all.start.entries);
  });

  test("the permutation at Withdraw both ways; position 7 is run entry 6 with two uses at 18 and 24; 4 against 12", () => {
    const { r } = produce(lab("One", "withdraw"));
    const b = checkItem(r, ...ELEVEN.One.withdraw);
    const links = r.links!;
    const meter = new ProduceWork();
    assert.deepEqual(PERMUTATION.map((_, e) => linkPosition(links, e, meter)), PERMUTATION);
    const inverse: number[] = [];
    PERMUTATION.forEach((p, e) => { inverse[p] = e; });
    assert.deepEqual(inverse.map((_, p) => linkEntry(links, p, meter)), inverse);
    // One position examined per lookup.
    assert.deepEqual([meter.lookups, meter.positions], [42, 42]);
    const run = runOf(r);
    const shared = runShared(run);
    // Follow every use of every position: its step, kind, instance and site name the same question.
    for (let p = 0; p < 21; p += 1) {
      const e = linkEntry(links, p);
      const f = sharedEntryFields(shared, e);
      const uses = sharedUses(shared, e);
      assert.ok(uses.length >= 1);
      for (const u of uses) {
        // Every use is at the root or in the policy entered at instruction 1.
        assert.ok(["[]", "[1]"].includes(JSON.stringify(runInstance(run, runStepInstance(run, u.step)).path)));
        assert.ok(runStepInstruction(run, u.step) >= 0);
      }
      assert.equal(basisRequest(b, p).name, f.name);
    }
    const sitesOf = (p: number) => sharedUses(shared, linkEntry(links, p)).map((u) => [runStepInstruction(run, u.step), u.kind]);
    assert.equal(linkEntry(links, 7), 6);
    assert.deepEqual(sitesOf(7).map(([i]) => i), [18, 24]);
    assert.deepEqual(sharedUses(shared, 6).map((u) => runInstance(run, runStepInstance(run, u.step)).path), [[], []]);
    assert.equal(sitesOf(7)[0]![1], "read");
    assert.notEqual(sitesOf(7)[1]![1], "read");
    // Position 4 is the archive question at n: A's incoming negates, the last new entry (question 17).
    assert.equal(linkEntry(links, 4), 20);
    const q4 = basisRequest(b, 4);
    const q12 = basisRequest(b, 12);
    assert.deepEqual([q4.name, q4.index], ["A", "incoming"]);
    const commitment = (q: typeof q4) => (q.response.form === "rows" ? hex(q.response.commitment) : "");
    assert.equal(commitment(q4), commitment(q12), "both commit to the same empty set");
    assert.equal(commitment(q4), "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768");
    // Position 12 answers another question with the same empty commitment.
    assert.notDeepEqual([q12.name, q12.index, hex(encodeValuePair(q12.key).bytes)], [q4.name, q4.index, hex(encodeValuePair(q4.key).bytes)]);
  });

  test("withhold question 17 at Withdraw: incomplete at instructions[24] under either reader; the missing request is position 4's; no Basis attempt", () => {
    const success = produce(lab("One", "withdraw"));
    const run = runOf(success.r);
    const missing = hex(encodeRequest(sharedEntryFields(runShared(run), linkEntry(success.r.links!, 4)).request));
    for (const name of ["One", "Two"] as const) {
      const o = lab(name, "withdraw", [17]);
      const meter = new ProduceWork();
      const p = produce(o, meter);
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",24]]`);
      assert.deepEqual([p.r.basis, p.r.links, "run" in p.r.outcome], [null, null, false]);
      const refusal = clean(ar(tx("rhizomatic.result"), "02", tx("preview.1"), tx("refusal"), tx("incomplete"), ar(ar(tx("instructions"), "1818"))));
      assert.equal(hex(resultBytes(encodeObservation(p.r.outcome.observation))), refusal);
      // The callbacks equal the existing runner's and the successful run's up to the withheld answer.
      againstRunner(o, p);
      const answers = (p.log as Call[]).filter((c) => c.kind === "answer");
      assert.equal(answers[answers.length - 1]!.arg, missing, "the last answer asked is the withheld question");
      // No Basis attempt: nothing prepared, ordered, sized, written or read.
      assert.deepEqual([meter.bases, meter.entries, meter.pairs, meter.sizedOctets, meter.writtenOctets, meter.basis.items, meter.links],
        [0, 0, 0, 0, 0, 0, 0]);
    }
  });

  test("at Restore both readers support both verdicts again and the archive supplies m at n: questions 21–26 join the table", () => {
    for (const name of ["One", "Two"] as const) {
      const { r } = produce(lab(name, "restore"));
      const b = checkItem(r, ...ELEVEN[name].restore);
      // Start and Restore agree at Candidates.
      const start = produce(lab(name, "start")).r;
      assert.equal(hex(resultBytes(projectBasis(b, "candidates"))), hex(resultBytes(projectBasis(start.basis!, "candidates"))));
      assert.equal(basisRequests(b), 27);
      // Every run entry is reached through its links and all its uses.
      const run = runOf(r);
      const entries = entriesOf(run);
      let uses = 0;
      for (let p = 0; p < 27; p += 1) uses += entries[linkEntry(r.links!, p)]!.uses.length;
      assert.equal(uses, entries.reduce((x, e) => x + e.uses.length, 0));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §12 Connect and Loose

const TWELVE = {
  connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e", 21, 24, 9],
  connect05: [8505, "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1", 25, 31, 10],
  loose01: [7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438", 23, 24, 11],
} as const;
const tool = (which: "connect01" | "connect05" | "loose01", withhold: ReadonlySet<string> = new Set()): Inputs => {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const root = which === "loose01" ? LOOSE : CONNECT;
  const uses = () => (which === "loose01" ? looseUses(c) : usesOf(c));
  return {
    selection: () => selectionOf(root, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
    table: (log) => looseTable(labFor(c, uses(), withhold), log as Call[]), assignments: connectBind(),
  };
};

describe("§12: which two empty answers did Loose need?", () => {
  test("Connect at 01 and 05 and Loose at 01: published lengths, digests, entries, rows and empty responses; the same runs as the existing runner", () => {
    for (const which of ["connect01", "connect05", "loose01"] as const) {
      const o = tool(which);
      const p = produce(o);
      const [octets, digest, entries, rows, empty] = TWELVE[which];
      const b = checkItem(p.r, octets, digest);
      const s = tableStats(b);
      assert.deepEqual([s.count, s.rows, s.empty], [entries, rows, empty], which);
      againstRunner(o, p);
      // All three arguments travel; no publication or restriction does.
      const spec = inspectedSpec(b);
      assert.deepEqual([spec.args.map(([i]) => Number(i)), spec.publications.length, spec.restrictions.length], [[0, 1, 2], 0, 0]);
    }
  });

  test("Loose adds I(b) in E and S at positions 10 and 17; dropping just those leaves Connect's entries byte for byte", () => {
    const connect = tableStats(checkItem(produce(tool("connect01")).r, ...TWELVE.connect01.slice(0, 2) as [number, string]));
    const { r } = produce(tool("loose01"));
    const loose = checkItem(r, ...TWELVE.loose01.slice(0, 2) as [number, string]);
    const spec = inspectedSpec(loose);
    for (const [p, name] of [[10, "E"], [17, "S"]] as const) {
      const q = basisRequest(loose, p);
      assert.deepEqual([q.name, q.index, rowsOf(clean(spec.requests[p]!.response))], [name, "incoming", 0]);
    }
    const kept = spec.requests.filter((_, i) => i !== 10 && i !== 17).map((e) => clean(entryHex(e)));
    assert.deepEqual(kept, connect.entries);
    // The two empty responses answer the same key in different components: neither follows from the other.
    assert.equal(spec.requests[10]!.key, spec.requests[17]!.key);
    assert.equal(spec.requests[10]!.response, spec.requests[17]!.response);
  });

  test("withhold either I(b) alone: Loose refuses incomplete at instructions[37]; no Basis attempt", () => {
    const c = CASE["01"];
    for (const comp of ["E", "S"] as const) {
      const w = new Set([keyOfUse(c, { site: 37, ask: askAt(comp, incomingOf("b")) })]);
      const o = tool("loose01", w);
      const meter = new ProduceWork();
      const p = produce(o, meter);
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",37]]`, comp);
      againstRunner(o, p);
      assert.deepEqual([p.r.basis, meter.bases, meter.entries, meter.basis.items], [null, 0, 0, 0]);
    }
  });

  test("Connect at 05 has Loose's Answer at 01 but different contributors and a different Basis", () => {
    const c5 = produce(tool("connect05")).r.basis!;
    const l1 = produce(tool("loose01")).r.basis!;
    assert.equal(hex(resultBytes(projectBasis(c5, "answer"))), hex(resultBytes(projectBasis(l1, "answer"))));
    assert.notEqual(hex(resultBytes(projectBasis(c5, "candidates"))), hex(resultBytes(projectBasis(l1, "candidates"))));
    assert.notEqual(hex(basisBytes(c5)), hex(basisBytes(l1)));
  });

  test("each produced item passes the default reader at its digest with a fresh meter", () => {
    for (const which of ["connect01", "connect05", "loose01"] as const) {
      const b = produce(tool(which)).r.basis!;
      const m = new BasisWork();
      const bytes = basisBytes(b);
      const d = decodeBasis(bytes, unhex(sha(hex(bytes))), m);
      assert.ok(d.ok);
      assert.equal(m.hashes, 1 + TWELVE[which][2]);
    }
  });
});


// ---------------------------------------------------------------------------------------------
// Restore: both decisions of the correction at 24, traced through the table and the run

import { runCorrection } from "../src/program.ts";
import { inspectValue } from "../src/value.ts";

describe("§11 at Restore: both decisions traced through the run", () => {
  test("each decision's target is an incoming question answered by its source, and its source an endpoint read, all at instruction 24", () => {
    const { r } = produce(lab("One", "restore"));
    const b = checkItem(r, ...ELEVEN.One.restore);
    const run = runOf(r);
    const shared = runShared(run);
    const c = runCorrection(run, 0, 24);
    assert.ok(c.executed);
    const decisions = inspectValue(c.ports[2]!.value).value as unknown as [string, { kind: string; value?: unknown; address?: Uint8Array }][][];
    // Two decisions: n suppresses mb (ineffective: n is itself suppressed) and m suppresses n (effective).
    assert.equal(decisions.length, 2);
    const refOf = (row: (typeof decisions)[number], f: string) => hex(row.find(([k]) => k === f)![1].address!);
    assert.deepEqual(decisions.map((d) => d.find(([k]) => k === "effective")![1].value), [false, true]);
    const keyRef = (p: number, field: string) => {
      const k = inspectValue(basisRequest(b, p).key).value as unknown as [string, { address?: Uint8Array }][];
      const f = k.find(([n]) => n === field);
      return f === undefined || f[1].address === undefined ? null : hex(f[1].address);
    };
    const usesAt24 = (p: number) => sharedUses(shared, linkEntry(r.links!, p)).filter((u) => runStepInstruction(run, u.step) === 24).map((u) => u.kind);
    for (const d of decisions) {
      const source = refOf(d, "source");
      const target = refOf(d, "target");
      const incoming = Array.from({ length: basisRequests(b) }, (_, p) => p)
        .filter((p) => basisRequest(b, p).index === "incoming" && keyRef(p, "target") === target);
      assert.deepEqual(incoming.map((p) => basisRequest(b, p).name), ["A", "M"]);
      // Some component's incoming answer holds the source's negation of the target.
      const answered = incoming.filter((p) => {
        const rr = basisRequest(b, p).response;
        return rr.form === "rows" && (inspectValue(rr.rows).value as unknown[]).length > 0;
      });
      assert.ok(answered.length >= 1);
      for (const p of incoming) assert.ok(usesAt24(p).includes("incoming"), `incoming at ${p}`);
      const bodies = Array.from({ length: basisRequests(b) }, (_, p) => p)
        .filter((p) => basisRequest(b, p).index === "body" && keyRef(p, "ref") === source);
      assert.ok(bodies.length >= 1);
      assert.ok(bodies.some((p) => usesAt24(p).includes("endpoint")), `the source ${source.slice(0, 8)} is read as an endpoint at 24`);
    }
  });
});
