// Slice 4.17 (docs/alg2/4-17-retain-replay.md), evidence 4 and 5: host boundaries, failures that
// decide first, and each ceiling of the two new items fitted and crossed by one. Every size, count
// and unit below is derived by hand from the published items or the 01 §1 widths before the run.
// Lowered ceilings are private: they reach the driver only through a direct import.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { assembleReplay, loweredRetain, retainMeter } from "../src/internal/retain.ts";
import { coverageAuthorities } from "../src/internal/decisions.ts";
import { REPLAY_LIMITS } from "../src/internal/replay.ts";
import { ROOT_LIMITS } from "../src/internal/root.ts";
import { decodeReplayItem, replayItemBytes, ReplayWork } from "../src/replay.ts";
import { ProduceWork, runBasis } from "../src/produce.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  isReplayRecord, replayRecordEntry, replayRecordEvaluation, replayRecordOccurrences, replayRecordProof, ReplayRecord, RetainWork, runReplay,
} from "../src/retain.ts";
import { type Value } from "../src/value.ts";
import type { Decision } from "../src/program.ts";
import { ar, bs, clean, HEADER_T, hex, J, K, qHex, REF_KEY_T, refKey, response, sha, tx, unhex } from "./hand.ts";
import { column, pinOf, stipulated, store, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { author } from "./hand.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { P as P_BYTES } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { evaluationHex, TWO_EVALUATION_PUBLISHED, TWO_SPEC, X } from "./replay-fixture.ts";
import { checkRecord, emptyContext, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { drive, four, lowered, nineSpec, numInputs, numberRecord, p1, rColumn, rInputs, two, X2 } from "./retain-cases.ts";

const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

// ---------------------------------------------------------------------------------------------
// Evidence 5: each ceiling fitted and crossed by one

describe("ceilings of the two new items, fitted and crossed by one", () => {
  test("evaluation octets: §2's 577 fit, 576 stop before any buffer; the meter carries on", () => {
    const fit = drive(two(), lowered({ octets: 577 }));
    assert.ok(fit.r.outcome.ok);
    const m = new RetainWork();
    assert.throws(() => drive(two(), lowered({ octets: 576 }), m), { name: ExecutionLimit.name, message: /evaluation exceeds 576 octets/ });
    // The Basis was produced; the evaluation stopped while sized: nothing written, read, hashed or sealed.
    assert.deepEqual([m.produce.bases, m.assemblies, m.items, m.writtenOctets, m.reader.items, m.reader.hashes, m.records], [1, 1, 0, 0, 0, 0, 0]);
    assert.ok(m.sizedOctets > 0 && m.sizedOctets <= 577);
    // Reuse the meter: a fresh allowance, accumulated counts.
    checkRecord({ ...drive(two(), REPLAY_LIMITS, m), seen: [] } as never, { evaluation: TWO_EVALUATION_PUBLISHED });
    assert.deepEqual([m.executions, m.records, m.items, m.reader.hashes], [2, 1, 2, 2]);
  });

  test("Replay octets: §1 at 98 fits both items; at 97 the evaluation (76) is sealed, the Replay is neither written nor hashed", () => {
    assert.ok(drive(p1(), lowered({ octets: 98 })).r.outcome.ok);
    const m = new RetainWork();
    assert.throws(() => drive(p1(), lowered({ octets: 97 }), m), ExecutionLimit);
    assert.deepEqual([m.assemblies, m.items, m.writtenOctets, m.reader.items, m.reader.hashes, m.reader.hashedOctets, m.records], [2, 1, 76, 1, 1, 76, 0]);
  });

  test("revisions: §9's two names fit at 2 and stop at 1 before sizing", () => {
    assert.ok(drive(four(), lowered({ revisions: 2 })).r.outcome.ok);
    const m = new RetainWork();
    assert.throws(() => drive(four(), lowered({ revisions: 1 }), m), /revisions/);
    assert.deepEqual([m.columns, m.names, m.sizedOctets, m.entries], [2, 0, 0, 0]);
  });

  test("requests: two fit, one stops before any entry is read", () => {
    assert.ok(drive(four(), lowered({ requests: 2 })).r.outcome.ok);
    const m = new RetainWork();
    assert.throws(() => drive(four(), lowered({ requests: 1 }), m), /requests/);
    assert.deepEqual([m.names, m.entries, m.authorities], [2, 0, 0]);
  });

  test("authorities: two per request fit, one stops at the first; four in total fit, three stop in the last request", () => {
    assert.ok(drive(four(), lowered({ authorities: 2 })).r.outcome.ok);
    const a = new RetainWork();
    assert.throws(() => drive(four(), lowered({ authorities: 1 }), a), /authorities/);
    assert.deepEqual([a.entries, a.authorities], [1, 0]);
    assert.ok(drive(four(), lowered({ authorityAppearances: 4 })).r.outcome.ok);
    const t = new RetainWork();
    assert.throws(() => drive(four(), lowered({ authorityAppearances: 3 }), t), /authority appearances/);
    // The first request fit with two; the second (last) crossed with two more.
    assert.deepEqual([t.entries, t.authorities, t.appearances], [2, 2, 0]);
  });

  test("authentications: six appearances fit at four distinct proofs; three stop after ordering, before sizing", () => {
    const m = new RetainWork();
    assert.ok(drive(four(), lowered({ authentications: 4 }), m).r.outcome.ok);
    assert.deepEqual([m.appearances, m.proofs], [6, 4]);
    const x = new RetainWork();
    assert.throws(() => drive(four(), lowered({ authentications: 3 }), x), /authentications/);
    assert.deepEqual([x.appearances, x.proofs, x.sizedOctets, x.items], [6, 0, 0, 0]);
  });

  test("key nodes across keys: §9's two keys fit at their sum, stop one below", () => {
    // Each key {ref: Ref} expands to record type, one field type, record payload and one Ref: four nodes, by the 4.16 reader too.
    const w = new ReplayWork();
    assert.ok(decodeReplayItem("evaluation", unhex(evaluationHex(nineSpec("z,aa", true, [X], [X2]))), undefined, w).ok);
    assert.equal(w.keyNodes, 8);
    assert.ok(drive(four(), lowered({ keyNodes: 8 })).r.outcome.ok);
    const m = new RetainWork();
    assert.throws(() => drive(four(), lowered({ keyNodes: 7 }), m), { name: ExecutionLimit.name, message: /evaluation key aggregate exceeds 7/ });
    assert.deepEqual([m.items, m.writtenOctets], [0, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// One fraction budget across the context and a Number Target key


describe("one fresh fraction budget for the context and every key", () => {
  test("by hand: Number 2 in the key costs 1 × 1; 2^8176 / (2^8192 + 1) costs 1,023 × 1,025: exactly 1,048,576 together", () => {
    assert.equal(1 + 1023 * 1025, 1_048_576);
    const exact = numberRecord(1n << 8176n, (1n << 8192n) + 1n);
    const m = new RetainWork();
    const p = retain(numInputs(() => exact), m);
    assert.ok(p.r.outcome.ok, site(p.r.outcome as never));
    assert.equal(m.fractions, 1_048_576);
    // The default 4.16 reader spends the same on the evaluation.
    const w = new ReplayWork();
    assert.ok(decodeReplayItem("evaluation", replayItemBytes(replayRecordEvaluation(p.r.record!)), undefined, w).ok);
    assert.equal(w.fractions, 1_048_576);
    // Neither the root nor the Basis spent this budget: each has its own.
    assert.ok(m.produce.fractions < 1_048_576);
  });
  test("one unit more: 1,024 × 1,024 in the context with the key's 1 stops; nothing written or hashed; the meter carries on", () => {
    const over = numberRecord(1n << 8184n, (1n << 8184n) + 1n);
    const m = new RetainWork();
    assert.throws(() => retain(numInputs(() => over), m), /fraction/);
    assert.deepEqual([m.items, m.writtenOctets, m.reader.hashes, m.records], [0, 0, 0, 0]);
    // The context alone fits (1,048,576 units), and the run reuses the meter.
    const alone = retain({ ...p1(), context: () => over }, m);
    assert.ok(alone.r.outcome.ok);
    assert.equal(m.records, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Growth

describe("work grows as N log N in names and proofs and once per name in revision octets", () => {
  const namesOf = (k: number, prefix: string) => Array.from({ length: k }, (_, i) => `${prefix}${String(k - 1 - i).padStart(3, "0")}`);
  const manyNames = (names: readonly string[], revision = "01") => rInputs((log) => names.flatMap((n) => rColumn(n)(log).map((c) => ({ ...c, revision: unhex(revision) }))),
    [["s", names.map((_, i) => i)]]);
  test("long common prefixes: name comparisons and octets within the merge bound; proofs: 2k appearances, 2 distinct", () => {
    for (const k of [2, 8, 32]) {
      const names = namesOf(k, "x".repeat(200));
      const m = new RetainWork();
      const p = retain(manyNames(names), m);
      assert.ok(p.r.outcome.ok);
      const B = names.reduce((t, n) => t + n.length, 0);
      const rounds = Math.ceil(Math.log2(k));
      // Ordering plus one adjacent equality check per neighbour.
      assert.ok(m.nameComparisons <= k * rounds + (k - 1), `${k}: ${m.nameComparisons}`);
      assert.ok(m.nameCompared <= (k + B) * rounds + B, `${k}: ${m.nameCompared}`);
      assert.deepEqual([m.names, m.entries, m.appearances, m.proofs], [k, k, 2 * k, 2]);
      const N = 2 * k;
      assert.ok(m.proofComparisons <= N * Math.ceil(Math.log2(N)) + (N - 1));
      assert.ok(m.proofCompared <= (N + 167 * N) * Math.ceil(Math.log2(N)) + 167 * N);
    }
  });
  test("a long revision shared by many uses is copied once per name", () => {
    // One name at a 4,096-octet revision answers k distinct empty body questions.
    const long = "ab".repeat(4096);
    for (const k of [1, 4, 16]) {
      const refs = Array.from({ length: k }, (_, i) => sha(new TextEncoder().encode(`row ${i}`))).sort();
      const empty = clean(response(REF_KEY_T, HEADER_T, []));
      const o: RetainInputs = {
        selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(ar(ar("0d", ar("0e", ar(ar(tx("ref"), "06")))), ar(...refs.map((r) => ar(bs(r))))))]],
        answers: ["o"], assignments: [["s", [0]]],
        table: (log) => {
          const s = store();
          for (const r of refs) {
            const q = clean(qHex("53", long, "50", null, "body", REF_KEY_T, refKey(r)));
            const ev = stipulated(q, empty);
            s.pins.set(q, () => [pinOf(K, J, ev.pin)]);
            s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
            s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
            s.answers.set(q, () => ({ response: unhex(empty), candidates: [] }));
          }
          return [declared(column("only", { source: "53", revision: long, boundary: "50" }, s, log as Call[]))];
        },
      };
      const m = new RetainWork();
      const p = retain(o, m);
      assert.ok(p.r.outcome.ok, site(p.r.outcome as never));
      assert.deepEqual([m.names, m.entries, m.revisionOctets, m.appearances, m.proofs], [1, k, 4096, 2 * k, 2 * k]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: host boundaries and the failure that decides

describe("host boundaries", () => {
  test("the level: only \"replay\" passes, at its usual position after the candidates and before the table", () => {
    for (const level of ["basis", "answer", "candidates", undefined]) {
      const table = new Proxy([], { get() { throw new Error("the table was read"); } });
      assert.throws(() => runReplay(selectionOf(R_PROGRAM, []), [["r", pairValue(Q_ARG)]], ["o"], [], level as never, false, null, table as never, [], [],
        () => true, emptyContext()), TypeError);
    }
    // runBasis never issues a Replay record, even at Replay.
    const b = runBasis(selectionOf(hex(P_BYTES), []), [["r", pairValue(R_ARG)]], ["keep"], [], "replay", false, null, [], [], [], () => true);
    assert.ok(b.outcome.ok);
    assert.equal("record" in b, false);
  });

  test("the context: after the meter, selection and batch, before any argument; a named record only; Bytes kept opaque", () => {
    const args = new Proxy([], { get() { throw new Error("the arguments were read"); } });
    const tuple = valueOf(ar(ar("0f", ar("00")), ar("f5")));
    const proxied = new Proxy(emptyContext(), {});
    for (const bad of [tuple, {}, null, undefined, proxied, "record"]) {
      assert.throws(() => runReplay(selectionOf(R_PROGRAM, []), args as never, ["o"], [], "replay", false, null, [], [], [], () => true, bad as never), TypeError);
    }
    // A bad meter or selection decides before the context.
    assert.throws(() => runReplay(selectionOf(R_PROGRAM, []), args as never, ["o"], [], "replay", false, null, [], [], [], () => true, tuple, new ProduceWork() as never),
      /RetainWork/);
    assert.throws(() => runReplay({} as never, args as never, ["o"], [], "replay", false, null, [], [], [], () => true, tuple), /Selection/i);
    // An application/cbor field holding h'ff' travels verbatim.
    const opaque = ar(ar("0e", ar(ar(tx("reviewed"), "03"))), ar(ar(tx("application/cbor"), bs("ff"))));
    const p = retain({ ...two(), context: () => valueOf(opaque) });
    checkRecord(p, { evaluation: evaluationHex({ ...TWO_SPEC, context: opaque }) });
  });

  test("permission denied solely on the level refuses at the root; the same decision at Basis passes", () => {
    const deny = (d: Decision) => !(d.kind === "execution" && d.level === "replay");
    const p = retain({ ...two(), decide: deny });
    assert.equal(site(p.r.outcome as never), "invalid-binding []");
    assert.deepEqual([p.r.record, p.meter.assemblies, p.meter.produce.bases], [null, 0, 0]);
  });

  test("a root crossing stops before any route is read; a route exception propagates by identity; a refusal beats zero allowances", () => {
    const armed: string[] = [];
    const quietTable = (log: unknown[]) => rColumn("L")(log).map((c) => new Proxy(c, {
      get(t, k) {
        if (k === "pins" || k === "lookup" || k === "answer") armed.push(String(k));
        return Reflect.get(t, k);
      },
    }));
    const m = new RetainWork();
    assert.throws(() => drive({ ...two(), table: quietTable }, REPLAY_LIMITS, m, { ...ROOT_LIMITS, octets: 100 }), ExecutionLimit);
    assert.deepEqual([armed, m.produce.bases, m.assemblies], [[], 0, 0]);
    const boom = new Error("boom");
    const throwing = (log: unknown[]) => rColumn("L")(log).map((c) => ({ ...c, pins: () => { throw boom; } }));
    assert.throws(() => retain({ ...two(), table: throwing }), (e) => e === boom);
    const zero = lowered({ octets: 0, revisions: 0, requests: 0, authorities: 0, authorityAppearances: 0, authentications: 0, keyNodes: 0 });
    const refused = drive(rInputs(rColumn("L", { cProofs: [] })), zero);
    assert.equal(site(refused.r.outcome as never), `incomplete [["instructions",0]]`);
    assert.equal(refused.meter.assemblies, 0);
  });

  test("changing inputs: the arguments, labels and column bytes the caller changes during the run never reach the items", () => {
    const args: [string, Value][] = [["r", pairValue(Q_ARG)]];
    const answers = ["o"];
    const cols = rColumn("L")([]);
    const p = retain({
      ...two(), args: () => args, answers, table: () => cols,
      decide: () => {
        args.length = 0;
        answers.length = 0;
        (cols[0]!.revision as Uint8Array).fill(0x77);
        (cols[0]!.source as Uint8Array).fill(0x77);
        return true;
      },
    });
    checkRecord(p, { evaluation: TWO_EVALUATION_PUBLISHED });
  });

  test("positions, forged, proxied and wrong-kind handles and meters; fresh copies", () => {
    const p = retain(four());
    const rec = p.r.record!;
    assert.ok(isReplayRecord(rec));
    for (const bad of [-1, 2, 0.5, "0", NaN]) assert.throws(() => replayRecordEntry(rec, bad as never), RangeError);
    for (const bad of [-1, 4, 1.5]) assert.throws(() => replayRecordOccurrences(rec, bad as never), RangeError);
    assert.throws(() => replayRecordProof(rec, 0, 2, "observation", 0), RangeError);
    assert.throws(() => replayRecordProof(rec, 0, 1, "receipt", 1), RangeError);
    assert.throws(() => replayRecordProof(rec, 0, 0, "receipt", 0), RangeError); // J is silent
    assert.throws(() => replayRecordProof(rec, 0, 0, "proof" as never, 0), TypeError);
    for (const forged of [{}, new Proxy(rec, {}), Object.create(ReplayRecord.prototype), p.r.basis, p.r.links, null]) {
      assert.throws(() => replayRecordEntry(forged as never, 0), TypeError);
      assert.equal(isReplayRecord(forged), false);
    }
    assert.throws(() => replayRecordEntry(rec, 0, new Proxy(new RetainWork(), {})), TypeError);
    assert.throws(() => replayRecordEntry(rec, 0, new ProduceWork() as never), TypeError);
    // Fresh records and arrays each time; changing them changes nothing later.
    const a = replayRecordOccurrences(rec, 0);
    (a as unknown[]).push("x");
    (a[0] as { request: number }).request = 9;
    assert.notEqual(replayRecordOccurrences(rec, 0), a);
    assert.equal(replayRecordOccurrences(rec, 0)[0]!.request, 0);
    const e = replayRecordEntry(rec, 0);
    (e as { entry: number }).entry = 7;
    (e.demand as { mode: string }).mode = "probe";
    assert.deepEqual([replayRecordEntry(rec, 0).entry, replayRecordEntry(rec, 0).demand.mode], [1, "strict"]);
    assert.equal(replayRecordEntry(rec, 0).demand.coverage, replayRecordEntry(rec, 0).demand.coverage, "sealed handles are shared");
    // A lookup examines a bounded number of positions.
    const m = new RetainWork();
    replayRecordProof(rec, 1, 1, "receipt", 0, m);
    replayRecordEntry(rec, 1, m);
    assert.deepEqual([m.lookups, m.positions], [2, 5]);
  });

  test("direct helper imports confer nothing: no key, no constructor, no raised ceiling", () => {
    const p = retain(two());
    const untouched = new Proxy({}, { get() { throw new Error("private parts read without the key"); } });
    const meter = new RetainWork();
    assert.throws(() => assembleReplay(Symbol("calls"), untouched as never, REPLAY_LIMITS, meter), TypeError);
    assert.equal(meter.assemblies, 0);
    assert.throws(() => retainMeter(undefined, new RetainWork()), TypeError);
    assert.throws(() => coverageAuthorities(undefined, replayRecordEntry(p.r.record!, 0).demand.coverage), TypeError);
    assert.throws(() => new (ReplayRecord as unknown as new (t: symbol, s: unknown) => unknown)(Symbol("replay record"), {}), TypeError);
    assert.throws(() => loweredRetain({ ...REPLAY_LIMITS, octets: REPLAY_LIMITS.octets + 1 }), TypeError);
    assert.throws(() => drive(two(), { ...REPLAY_LIMITS, requests: 2048 }), TypeError);
    // A raised ceiling is refused before any callback.
    let asked = 0;
    assert.throws(() => drive({ ...two(), decide: () => (asked++, true) }, { ...REPLAY_LIMITS, requests: 2048 }), TypeError);
    assert.equal(asked, 0);
  });

  test("reentry from a decision and from a route on one meter: fresh allowances, accumulated counts", () => {
    const m = new RetainWork();
    let nested = 0;
    const outer = retain({
      ...two(), decide: () => {
        if (nested === 0) {
          nested += 1;
          checkRecord(retain(two(), m) as never, { evaluation: TWO_EVALUATION_PUBLISHED });
        }
        return true;
      },
    }, m);
    checkRecord(outer, { evaluation: TWO_EVALUATION_PUBLISHED });
    let inRoute = 0;
    const routed = (log: unknown[]) => rColumn("L")(log).map((c) => {
      const pins = c.pins as (x: unknown) => unknown;
      return {
        ...c, pins: (q: unknown) => {
          if (inRoute++ === 0) assert.ok(retain(p1(), m).r.outcome.ok);
          return pins(q);
        },
      };
    });
    checkRecord(retain({ ...two(), table: routed as never }, m), { evaluation: TWO_EVALUATION_PUBLISHED });
    assert.deepEqual([m.executions, m.records], [4, 4]);
  });

  test("each changed source module loads first in a fresh process and the entry still runs", () => {
    for (const first of ["retain", "internal/retain", "internal/calls", "internal/produce", "internal/program", "internal/decisions", "request", "value"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = (name) => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { RetainWork, replayRecordProof } = await load("retain");
        const { assembleReplay } = await load("internal/retain");
        try { assembleReplay(undefined, {}, {}, new RetainWork()); process.exit(3); } catch (e) { if (!(e instanceof TypeError)) process.exit(4); }
        const { retain } = await import(${JSON.stringify(new URL("./retain-fixture.ts", import.meta.url))});
        const { four } = await import(${JSON.stringify(new URL("./retain-cases.ts", import.meta.url))});
        if (replayRecordProof(retain(four()).r.record, 0, 1, "receipt", 0) !== 2) process.exit(5);
      `], { encoding: "utf8", timeout: 60_000 });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
