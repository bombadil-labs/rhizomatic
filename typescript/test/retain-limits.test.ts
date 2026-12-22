import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { loweredRetain } from "../src/internal/retain.ts";
import { REPLAY_LIMITS } from "../src/internal/replay.ts";
import { ROOT_LIMITS } from "../src/internal/root.ts";
import { decodeReplayItem, replayItemBytes } from "../src/replay.ts";
import { runBasis } from "../src/produce.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  isReplayRecord, replayRecordEntry, replayRecordEvaluation, replayRecordOccurrences, replayRecordProof, ReplayRecord, runReplay,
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
import { R_PROGRAM, site } from "./produce-fixture.ts";
import { evaluationHex, TWO_EVALUATION_PUBLISHED, TWO_SPEC, X } from "./replay-fixture.ts";
import { checkRecord, emptyContext, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { drive, four, lowered, nineSpec, numInputs, numberRecord, p1, rColumn, rInputs, two, X2 } from "./retain-cases.ts";

describe("ceilings of the two new items, fitted and crossed by one", () => {
  test("evaluation octets: §2's 577 fit, 576 stop before any buffer", () => {
    const fit = drive(two(), lowered({ octets: 577 }));
    assert.ok(fit.r.outcome.ok);
    assert.throws(() => drive(two(), lowered({ octets: 576 })), { name: ExecutionLimit.name, message: /evaluation exceeds 576 octets/ });
    checkRecord({ ...drive(two(), REPLAY_LIMITS), seen: [] } as never, { evaluation: TWO_EVALUATION_PUBLISHED });
  });

  test("Replay octets: §1 at 98 fits both items; at 97 stops", () => {
    assert.ok(drive(p1(), lowered({ octets: 98 })).r.outcome.ok);
    assert.throws(() => drive(p1(), lowered({ octets: 97 })), ExecutionLimit);
  });

  test("revisions: §9's two names fit at 2 and stop at 1", () => {
    assert.ok(drive(four(), lowered({ revisions: 2 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ revisions: 1 })), /revisions/);
  });

  test("requests: two fit, one stops", () => {
    assert.ok(drive(four(), lowered({ requests: 2 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ requests: 1 })), /requests/);
  });

  test("authorities: two per request fit, one stops; four in total fit, three stop", () => {
    assert.ok(drive(four(), lowered({ authorities: 2 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ authorities: 1 })), /authorities/);
    assert.ok(drive(four(), lowered({ authorityAppearances: 4 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ authorityAppearances: 3 })), /authority appearances/);
  });

  test("authentications: six appearances fit at four distinct proofs; three stop", () => {
    assert.ok(drive(four(), lowered({ authentications: 4 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ authentications: 3 })), /authentications/);
  });

  test("key nodes across keys: §9's two keys fit at 8, stop at 7", () => {
    assert.ok(decodeReplayItem("evaluation", unhex(evaluationHex(nineSpec("z,aa", true, [X], [X2])))).ok);
    assert.ok(drive(four(), lowered({ keyNodes: 8 })).r.outcome.ok);
    assert.throws(() => drive(four(), lowered({ keyNodes: 7 })), { name: ExecutionLimit.name, message: /evaluation key aggregate exceeds 7/ });
  });
});

describe("one fresh fraction budget for the context and every key", () => {
  test("by hand: Number 2 in the key costs 1 × 1; 2^8176 / (2^8192 + 1) costs 1,023 × 1,025: exactly 1,048,576 together", () => {
    assert.equal(1 + 1023 * 1025, 1_048_576);
    const exact = numberRecord(1n << 8176n, (1n << 8192n) + 1n);
    const p = retain(numInputs(() => exact));
    assert.ok(p.r.outcome.ok, site(p.r.outcome as never));
    assert.ok(decodeReplayItem("evaluation", replayItemBytes(replayRecordEvaluation(p.r.record!))).ok);
  });
  test("one unit more: 1,024 × 1,024 in the context with the key's 1 stops; alone in p1 it fits", () => {
    const over = numberRecord(1n << 8184n, (1n << 8184n) + 1n);
    assert.throws(() => retain(numInputs(() => over)), /fraction/);
    const alone = retain({ ...p1(), context: () => over });
    assert.ok(alone.r.outcome.ok);
  });
});

describe("many names and long revisions", () => {
  const namesOf = (k: number, prefix: string) => Array.from({ length: k }, (_, i) => `${prefix}${String(k - 1 - i).padStart(3, "0")}`);
  const manyNames = (names: readonly string[], revision = "01") => rInputs((log) => names.flatMap((n) => rColumn(n)(log).map((c) => ({ ...c, revision: unhex(revision) }))),
    [["s", names.map((_, i) => i)]]);
  test("long common prefixes succeed across growing name counts", () => {
    for (const k of [2, 8, 32]) {
      const names = namesOf(k, "x".repeat(200));
      const p = retain(manyNames(names));
      assert.ok(p.r.outcome.ok);
    }
  });
  test("a long revision shared by many uses succeeds", () => {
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
      const p = retain(o);
      assert.ok(p.r.outcome.ok, site(p.r.outcome as never));
    }
  });
});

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

  test("the context: after selection and batch, before any argument; a named record only; Bytes kept opaque", () => {
    const args = new Proxy([], { get() { throw new Error("the arguments were read"); } });
    const tuple = valueOf(ar(ar("0f", ar("00")), ar("f5")));
    const proxied = new Proxy(emptyContext(), {});
    for (const bad of [tuple, {}, null, undefined, proxied, "record"]) {
      assert.throws(() => runReplay(selectionOf(R_PROGRAM, []), args as never, ["o"], [], "replay", false, null, [], [], [], () => true, bad as never), TypeError);
    }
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
    assert.equal(p.r.record, null);
  });

  test("a root crossing stops before any route is read; a route exception propagates by identity; a refusal beats zero allowances", () => {
    const armed: string[] = [];
    const quietTable = (log: unknown[]) => rColumn("L")(log).map((c) => new Proxy(c, {
      get(t, k) {
        if (k === "pins" || k === "lookup" || k === "answer") armed.push(String(k));
        return Reflect.get(t, k);
      },
    }));
    assert.throws(() => drive({ ...two(), table: quietTable }, REPLAY_LIMITS, { ...ROOT_LIMITS, octets: 100 }), ExecutionLimit);
    assert.deepEqual(armed, []);
    const boom = new Error("boom");
    const throwing = (log: unknown[]) => rColumn("L")(log).map((c) => ({ ...c, pins: () => { throw boom; } }));
    assert.throws(() => retain({ ...two(), table: throwing }), (e) => e === boom);
    const zero = lowered({ octets: 0, revisions: 0, requests: 0, authorities: 0, authorityAppearances: 0, authentications: 0, keyNodes: 0 });
    const refused = drive(rInputs(rColumn("L", { cProofs: [] })), zero);
    assert.equal(site(refused.r.outcome as never), `incomplete [["instructions",0]]`);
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

  test("positions, forged, proxied and wrong-kind handles; fresh copies", () => {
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
  });

  test("no caller constructs a record or raises a ceiling", () => {
    assert.throws(() => new (ReplayRecord as unknown as new (t: symbol, s: unknown) => unknown)(Symbol("replay record"), {}), TypeError);
    assert.throws(() => loweredRetain({ ...REPLAY_LIMITS, octets: REPLAY_LIMITS.octets + 1 }), TypeError);
    assert.throws(() => drive(two(), { ...REPLAY_LIMITS, requests: 2048 }), TypeError);
    // A raised ceiling is refused before any callback.
    let asked = 0;
    assert.throws(() => drive({ ...two(), decide: () => (asked++, true) }, { ...REPLAY_LIMITS, requests: 2048 }), TypeError);
    assert.equal(asked, 0);
  });

  test("reentry from a decision and from a route: fresh allowances", () => {
    let nested = 0;
    const outer = retain({
      ...two(), decide: () => {
        if (nested === 0) {
          nested += 1;
          checkRecord(retain(two()) as never, { evaluation: TWO_EVALUATION_PUBLISHED });
        }
        return true;
      },
    });
    checkRecord(outer, { evaluation: TWO_EVALUATION_PUBLISHED });
    let inRoute = 0;
    const routed = (log: unknown[]) => rColumn("L")(log).map((c) => {
      const pins = c.pins as (x: unknown) => unknown;
      return {
        ...c, pins: (q: unknown) => {
          if (inRoute++ === 0) assert.ok(retain(p1()).r.outcome.ok);
          return pins(q);
        },
      };
    });
    checkRecord(retain({ ...two(), table: routed as never }), { evaluation: TWO_EVALUATION_PUBLISHED });
  });

  test("each changed source module loads first in a fresh process and the entry still runs", () => {
    for (const first of ["retain", "internal/retain", "internal/calls", "internal/produce", "internal/program", "internal/decisions", "request", "value"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = (name) => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { replayRecordProof } = await load("retain");
        const { assembleReplay } = await load("internal/retain");
        try { assembleReplay(undefined, {}, {}); process.exit(3); } catch (e) { if (!(e instanceof TypeError)) process.exit(4); }
        const { retain } = await import(${JSON.stringify(new URL("./retain-fixture.ts", import.meta.url))});
        const { four } = await import(${JSON.stringify(new URL("./retain-cases.ts", import.meta.url))});
        if (replayRecordProof(retain(four()).r.record, 0, 1, "receipt", 0) !== 2) process.exit(5);
      `], { encoding: "utf8", timeout: 60_000 });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
