import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { runProbe, runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { type ProgramGraph } from "../src/program.ts";
import { reportsValue } from "../src/internal/probe.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { itemsOf } from "./accord-fixture.ts";
import type { Call } from "./rows-fixture.ts";
import { ar, bs, BAD, CHECK, clean, D_T, I_T, OK, READY, READY_PARAMS, readyRun, sha, SPLIT, splitRun, storesAt, tableOf, tx, wantedHex, LEFT_ONLY } from "./ready-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { valueNodeCount } from "./helpers/values.ts";
import { calc } from "./calculation-fixture.ts";
import { fits } from "./helpers/programs.ts";

const GRAPH = graphOf(READY, []);
const SPLIT_GRAPH = graphOf(SPLIT, [READY]);
interface Go { readonly graph?: ProgramGraph; readonly wanted?: string; readonly selection?: readonly string[]; readonly restrictions?: readonly unknown[]; readonly table?: (log: Call[]) => unknown[] }
function go(o: Go = {}, limits?: Limits, log: Call[] = []): RunProgramResult {
  return runProgramContext(o.graph ?? GRAPH, [["wanted", valueOf(o.wanted ?? wantedHex(["a", "f"]))]], o.selection ?? ["found", "reports", "eligible"], null,
    (o.table ?? ((x) => tableOf(storesAt("04", [["R", "f"]]), x)))(log) as never, [["u", [0, 1]]], (o.restrictions ?? []) as never, () => true, limits);
}
const split = (limits?: Limits, log: Call[] = []) =>
  go({ graph: SPLIT_GRAPH, selection: ["wide", "local", "wideReports", "localReports", "wideKeys", "localKeys"], restrictions: [LEFT_ONLY] }, limits, log);
const kinds = (log: Call[], kind: string) => log.filter((c) => c.kind === kind).length;
const BASIS = itemsOf(readyRun()).basis;
const SPLIT_BASIS = itemsOf(splitRun()).basis;

describe("limits of Ready (§52's original selection)", () => {
  test("execution: 32-node report Set and callbacks", () => {
    const log: Call[] = [];
    const r = go({}, undefined, log);
    fits(r);
    assert.ok(r.ok);
    assert.equal(valueNodeCount(reportsValue(runProbe(r.run, 0).reports)), 32);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2]);
  });
  test("lowered keyColumns, outputOctets and steps stop Ready", () => {
    fits(go({}, { keyColumns: 6 }));
    const log: Call[] = [];
    assert.throws(() => go({}, { keyColumns: 5 }, log), ExecutionLimit);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 0], "the probe completed, the read never called out");
    const preflight: Call[] = [];
    assert.throws(() => go({}, { keyColumns: 3 }, preflight), ExecutionLimit);
    assert.equal(preflight.length, 0);
    assert.throws(() => go({}, { outputOctets: 557 }), ExecutionLimit);
    assert.throws(() => go({}, { steps: 10 }), ExecutionLimit);
  });
  test("on calculation: defaults pass and lowered limits stop", () => {
    assert.ok(calc(BASIS, GRAPH, { keyColumns: 6 }).ok);
    for (const l of [{ keyColumns: 5 }, { outputOctets: 269 }, { steps: 10 }] as Limits[]) {
      assert.throws(() => calc(BASIS, GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });
});

describe("limits of Split (§53): one shared allowance across both calls", () => {
  test("execution: 10 keyColumns fit; 9 stop at left's fetch after deliveries 0 and 2", () => {
    fits(split({ keyColumns: 10 }));
    const log: Call[] = [];
    assert.throws(() => split({ keyColumns: 9 }, log), ExecutionLimit);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 2], "left's probe hit only; L·f never delivered");
    assert.throws(() => split({ outputOctets: 929 }), ExecutionLimit);
  });
  test("calculation: 10 keyColumns fit; lowered limits stop", () => {
    assert.ok(calc(SPLIT_BASIS, SPLIT_GRAPH, { keyColumns: 10 }).ok);
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { keyColumns: 9 }), ExecutionLimit);
    assert.throws(() => calc(SPLIT_BASIS, SPLIT_GRAPH, { outputOctets: 449 }), ExecutionLimit);
  });
});

describe("a probe on computed keys reserves at its step", () => {
  const twice = clean(program({
    params: READY_PARAMS, slots: [decl.slot("u")],
    instructions: [CHECK, BAD, OK, decl.ins("again", ar(tx("probe"), tx("u"), tx("pointers"), opd("ok", "rows")))],
    outputs: [decl.out("again", D_T, opd("again", "rows"))],
  }));
  test("six keyColumns fit; five stop at the second probe after the first probe's callbacks, with no new pin", () => {
    const g = graphOf(twice, []);
    fits(go({ graph: g, selection: ["again"] }, { keyColumns: 6 }));
    const log: Call[] = [];
    assert.throws(() => go({ graph: g, selection: ["again"] }, { keyColumns: 5 }, log), ExecutionLimit);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [4, 0]);
  });
});

describe("keyColumns ceiling", () => {
  const refs = (n: number) => Array.from({ length: n }, (_, i) => sha(i.toString(16).padStart(8, "0"))).sort();
  const wanted = (n: number) => ar(I_T, ar(...refs(n).map((r) => ar(bs(r)))));
  const sentinel = new Error("the first callback");
  const poisoned = (log: Call[]) => tableOf(storesAt("04", []), log).map((c) => ({ ...c, pins: () => { throw sentinel; } }));
  test("512 keys over L,R fit 1,024 keyColumns and reach the first pin; 513 cross before any callback", () => {
    const reports = ["reports"];
    assert.throws(() => go({ wanted: wanted(512), selection: reports, table: poisoned }, { keyColumns: 1_024 }), (e: unknown) => e === sentinel);
    const log: Call[] = [];
    assert.throws(() => go({ wanted: wanted(513), selection: reports, table: (x) => poisoned(x) }, { keyColumns: 1_024 }, log), ExecutionLimit);
    assert.equal(log.length, 0);
  });
});
