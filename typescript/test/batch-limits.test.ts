// Slice 3.65 (docs/alg2/3-65-census.md), evidence 5: exact work of Census and Survey on execution, on a
// calculation of the received Basis and on the offline repetition; each shared limit fitted at the
// total and crossed one short, with the last completed work and the first untouched callback or
// union shown; one key counted at zero fields; preflight reservation for known keys and reservation
// at the step for computed ones; and a scan probe independent of the counters. Internal lowered
// limits only. Batch entries take the caller's grant, so execution limits go through the 4.17 entry
// (program limits) and the 4.20 repetition (sequence limits); the older context entry refuses a
// batch root slot (item 3).
//
// Derivations on paper (see ./census-fixture.ts and ./survey-fixture.ts, "Work"):
// - Census, §54: operand rows 1 + 1 + 5 = 7; occurrences 4 × 5 = 20 (record, field, field, row per
//   Header); slot positions 2 + 2 = 4; uses 2 (probe) + 2 (read) = 4, all reserved in preflight because
//   ask is a root argument; two entries; q 4 × 48 = 192 octets; key pairs 4 × 5 = 20 octets on a
//   calculation. The report Set: Set, record, component Text, disposition Text, key {} and
//   qualification Text are six type nodes, one payload node, five nodes per report: 7 + 2 × 5 = 17.
// - Survey, §55: nine executed instructions (two calls, three in Census, four in Ready); operand rows
//   1 + 5 + 7 + 25 = 38; occurrences 20 + 40 + 5 + 2 = 67; slot positions 8; uses 4 + 10 + 8 = 22;
//   q 4 × 48 + 18 × 93 = 1,866; key pairs 4 × 5 + 18 × 45 = 830. Detail restricted to L: uses 4 + 5 +
//   5 = 14, q 192 + 10 × 93 = 1,122, key pairs 20 + 10 × 45 = 470. Only scan's four uses are known
//   in preflight (ask forwarded through the call); detail's probe reserves 10 and its read 8 at their
//   steps (wanted is scan's catalog, a computed port).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation, type CalculationLimits } from "../src/internal/calculation.ts";
import { runReplayFor } from "../src/internal/calls.ts";
import { PROGRAM_LIMITS, runContextWith, lowered, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ProgramWork, runProbe, type ProgramGraph } from "../src/program.ts";
import { reportsValue } from "../src/probe.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { RetainWork } from "../src/retain.ts";
import { encodeValuePair, readEmbeddedPair, ValueWork, type Value } from "../src/value.ts";
import { VerifyWork } from "../src/reproduce.ts";
import { inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { emptyContext } from "./retain-fixture.ts";
import { claimOfItems, itemsOf } from "./accord-fixture.ts";
import { verifyClaim } from "./reproduce-fixture.ts";
import { transport } from "./reproduce-fixture.ts";
import { offer, stipulated, type Call } from "./rows-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { allBodies, allResp, CENSUS, censusInputs, censusRun, holdAt, qAll, storesAt, unavailableAt, type CensusRun } from "./census-fixture.ts";
import { READY } from "./ready-fixture.ts";
import { DETAIL_L, SURVEY, surveyInputs, surveyRun } from "./survey-fixture.ts";
import { ask, itemsOf as decoded } from "./question-fixture.ts";
import { check } from "./listed-fixture.ts";
import { INVENTORY, offline } from "./inventory-fixture.ts";
import type { RetainInputs } from "./retain-fixture.ts";

const CENSUS_GRAPH = graphOf(CENSUS, []);
const SURVEY_GRAPH = graphOf(SURVEY, [CENSUS, READY]);
const kinds = (log: readonly unknown[], kind: string) => log.filter((c) => (c as Call).kind === kind).length;
const nodesOf = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;

/** One 4.17 execution under lowered program limits, with its own log and meter. */
function execute(i: RetainInputs, program: Partial<ProgramLimits> = {}, meter = new RetainWork()) {
  const log: unknown[] = [];
  const r = runReplayFor(i.selection(), i.args(), i.answers, i.candidates ?? [], "replay", i.batch ?? false, null, i.table(log), i.assignments ?? [],
    i.restrictions ?? [], () => true, emptyContext(), meter, undefined, undefined, undefined, lowered({ ...PROGRAM_LIMITS, ...program }));
  return { r, log, meter };
}
/** One 4.20 repetition of a retained claim under lowered sequence limits. */
function repeat(claim: ReturnType<typeof claimOfItems>, i: RetainInputs, rev: string, sequence: Partial<SequenceLimits> = {}, answered: number[] = []) {
  const stores = storesAt(rev, unavailableAt(rev));
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const held = (p: number) => {
    answered.push(p);
    return t.held(p);
  };
  return verifyClaim(claim, i as never, { rosters: t.rosters, bodies: t.bodies, held, meter: new VerifyWork(), limits: { sequence: { ...DEFAULT_SEQUENCE_LIMITS, ...sequence } as SequenceLimits } });
}
const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}, meter = new CalculationWork()) =>
  calculateWith(inputsOf(basis, graph), meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));

const CENSUS_ITEMS = itemsOf(censusRun());
const SURVEY_ITEMS = itemsOf(surveyRun());
const DETAIL_L_ITEMS = itemsOf(surveyRun({ restrictions: [DETAIL_L] }));

describe("exact work of Census (§54)", () => {
  test("execution: 7 operand rows, 20 occurrences, 4 slot positions, 4 uses, 2 entries, 192 q octets, a 17-node report Set", () => {
    const { r, log, meter } = execute(censusInputs());
    assert.ok(r.outcome.ok, refusal(r.outcome));
    const m = meter.produce.root.program;
    assert.deepEqual([m.operandRows, m.expressions.executed, m.widths, m.steps, m.executed], [7, 20, 4, 2, 3]);
    const sw = m.demands.sequence;
    assert.deepEqual([sw.uses, sw.probeUses, sw.useOctets, sw.entries, sw.hits, sw.pins, sw.answers], [4, 2, 192, 2, 2, 2, 2]);
    assert.equal(nodesOf(reportsValue(runProbe(r.outcome.run, 0).reports)), 17);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [2, 2]);
  });

  test("one key at zero fields: the singleton costs one key, one use per component, and its q carries the five-octet key pair", () => {
    const empty = execute(censusInputs({ singleton: false }));
    assert.ok(empty.r.outcome.ok);
    const e = empty.meter.produce.root.program;
    assert.deepEqual([e.operandRows, e.demands.sequence.uses, e.demands.sequence.useOctets, e.widths], [0, 0, 0, 4], "widths are reserved even on empty keys");
    assert.equal(empty.log.length, 0);
  });

  test("calculation: 4 uses and 20 key octets; one short stops, the probe's lookups completed and no union", () => {
    const m = new CalculationWork();
    assert.ok(calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, {}, m).ok);
    assert.deepEqual([m.keyOctets, m.lookups, m.reserved, m.widths, m.operandRows, m.unions, m.probeUses], [20, 4, 4, 4, 7, 1, 2]);
    assert.ok(calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, { keyOctets: 20, uses: 4, operandRows: 7, occurrences: 20, widths: 4 }).ok);
    const k = new CalculationWork();
    assert.throws(() => calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, { keyOctets: 19 }, k), ExecutionLimit);
    assert.deepEqual([k.lookups, k.unions], [3, 0], "the fourth key pair is not charged: no union");
    const u = new CalculationWork();
    assert.throws(() => calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, { uses: 3 }, u), ExecutionLimit);
    // A calculation has no callbacks and reserves at each step (as for Ready in 3.64): the probe's two
    // lookups complete, then the read's two uses cannot be held, before any lookup or union.
    assert.deepEqual([u.lookups, u.unions, u.probeUses], [2, 0, 2], "the probe completed; the read reserved nothing it could not hold");
    for (const l of [{ operandRows: 6 }, { occurrences: 19 }, { widths: 3 }] as Partial<CalculationLimits>[]) {
      assert.throws(() => calc(CENSUS_ITEMS.basis, CENSUS_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });

  test("execution limits fit at the totals and one short stops: the probe and read completed before refs; no answer is lost", () => {
    assert.ok(execute(censusInputs(), { operandRows: 7, occurrences: 20 }).r.outcome.ok);
    for (const l of [{ operandRows: 6 }, { occurrences: 19 }] as Partial<ProgramLimits>[]) {
      const { log } = (() => {
        const log: unknown[] = [];
        assert.throws(() => {
          const i = censusInputs();
          runReplayFor(i.selection(), i.args(), i.answers, i.candidates ?? [], "replay", true, null, i.table(log), i.assignments ?? [], [], () => true,
            emptyContext(), new RetainWork(), undefined, undefined, undefined, lowered({ ...PROGRAM_LIMITS, ...l }));
        }, ExecutionLimit, JSON.stringify(l));
        return { log };
      })();
      assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [2, 2], `${JSON.stringify(l)}: both steps completed, refs stopped`);
    }
  });

  test("offline repetition: 4 uses and 192 q octets fit; 3 uses stop in preflight before any delivery; 191 octets stop before the read's answers", () => {
    const claim = claimOfItems(CENSUS_ITEMS);
    const i = censusInputs();
    const fit = repeat(claim, i, "04", { uses: 4, useOctets: 192 });
    assert.equal(fit.r.ok, true);
    assert.deepEqual(answersOf(fit.log), [0, 1]);
    // Both stop before any delivery: 3 uses in preflight; at 191 octets the read's second q crosses
    // after the probe's two and the read's first, before the read's answer pass.
    for (const l of [{ uses: 3 }, { useOctets: 191 }] as Partial<SequenceLimits>[]) {
      const answered: number[] = [];
      assert.throws(() => repeat(claim, i, "04", l, answered), ExecutionLimit, JSON.stringify(l));
      assert.deepEqual(answered, [], JSON.stringify(l));
    }
  });
});

describe("exact work of Survey (§55): one shared allowance across both calls", () => {
  test("execution: 9 executed instructions, 38 operand rows, 67 occurrences, 8 slot positions, 22 uses, 1,866 q octets", () => {
    const { r, log, meter } = execute(surveyInputs());
    assert.ok(r.outcome.ok, refusal(r.outcome));
    const m = meter.produce.root.program;
    assert.deepEqual([m.executed, m.operandRows, m.expressions.executed, m.widths], [9, 38, 67, 8]);
    assert.deepEqual([m.demands.sequence.uses, m.demands.sequence.useOctets, m.demands.sequence.answers], [22, 1866, 10]);
    assert.deepEqual([kinds(log, "pins"), kinds(log, "answer")], [12, 10]);
  });

  test("detail restricted to L: 14 uses and 1,122 q octets on execution, 470 key octets on calculation", () => {
    const { r, meter } = execute(surveyInputs({ restrictions: [DETAIL_L] }));
    assert.ok(r.outcome.ok);
    assert.deepEqual([meter.produce.root.program.demands.sequence.uses, meter.produce.root.program.demands.sequence.useOctets], [14, 1122]);
    const m = new CalculationWork();
    assert.ok(calc(DETAIL_L_ITEMS.basis, SURVEY_GRAPH, {}, m).ok);
    assert.deepEqual([m.keyOctets, m.lookups], [470, 14]);
  });

  test("calculation: 22 uses and 830 key octets; one short stops at detail's read after its probe, with Census's union done", () => {
    const m = new CalculationWork();
    assert.ok(calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, {}, m).ok);
    assert.deepEqual([m.keyOctets, m.lookups, m.unions], [830, 22, 2]);
    assert.ok(calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, { uses: 22, keyOctets: 830, operandRows: 38, occurrences: 67 }).ok);
    const u = new CalculationWork();
    assert.throws(() => calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, { uses: 21 }, u), ExecutionLimit);
    assert.deepEqual([u.lookups, u.unions], [14, 1], "detail's probe looked up all ten; its read reserved nothing it could not hold");
    const k = new CalculationWork();
    assert.throws(() => calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, { keyOctets: 829 }, k), ExecutionLimit);
    assert.deepEqual([k.lookups, k.unions], [21, 1], "the last key pair is not charged: detail's union is untouched");
    for (const l of [{ operandRows: 37 }, { occurrences: 66 }] as Partial<CalculationLimits>[]) {
      assert.throws(() => calc(SURVEY_ITEMS.basis, SURVEY_GRAPH, l), ExecutionLimit, JSON.stringify(l));
    }
  });

  test("execution: operand rows and occurrences fit at 38 and 67; one short stops at the last executed instruction", () => {
    assert.ok(execute(surveyInputs(), { operandRows: 38, occurrences: 67 }).r.outcome.ok);
    // 37 rows: the last charge is detail's fetch (four eligible keys) after its probe: no answer for detail.
    const rowsLog: unknown[] = [];
    assert.throws(() => {
      const i = surveyInputs();
      runReplayFor(i.selection(), i.args(), i.answers, i.candidates ?? [], "replay", true, null, i.table(rowsLog), i.assignments ?? [], [], () => true,
        emptyContext(), new RetainWork(), undefined, undefined, undefined, lowered({ ...PROGRAM_LIMITS, operandRows: 37 }));
    }, ExecutionLimit);
    assert.deepEqual([kinds(rowsLog, "pins"), kinds(rowsLog, "answer")], [12, 2], "detail's probe pinned ten; detail's read never answered");
    // 66 occurrences: ok's last field read (the bad row's key) is the 67th: detail's read is untouched.
    const occLog: unknown[] = [];
    assert.throws(() => {
      const i = surveyInputs();
      runReplayFor(i.selection(), i.args(), i.answers, i.candidates ?? [], "replay", true, null, i.table(occLog), i.assignments ?? [], [], () => true,
        emptyContext(), new RetainWork(), undefined, undefined, undefined, lowered({ ...PROGRAM_LIMITS, occurrences: 66 }));
    }, ExecutionLimit);
    assert.deepEqual([kinds(occLog, "pins"), kinds(occLog, "answer")], [12, 2]);
  });

  test("offline repetition: 22 uses and 1,866 q octets fit; 21 uses stop at detail's read after Census's two deliveries", () => {
    const claim = claimOfItems(SURVEY_ITEMS);
    const i = surveyInputs();
    const fit = repeat(claim, i, "04", { uses: 22, useOctets: 1866 });
    assert.equal(fit.r.ok, true);
    // Census's two deliveries are the last completed work; detail's read reserves 8 uses at its step
    // (21 cannot hold them), or its last q crosses 1,865 octets, before any of its answers.
    for (const l of [{ uses: 21 }, { useOctets: 1865 }] as Partial<SequenceLimits>[]) {
      const answered: number[] = [];
      assert.throws(() => repeat(claim, i, "04", l, answered), ExecutionLimit, JSON.stringify(l));
      assert.deepEqual(answered, [0, 6], JSON.stringify(l));
    }
    // 3 uses: scan's four known uses are reserved before any callback.
    assert.throws(() => repeat(claim, i, "04", { uses: 3 }), ExecutionLimit);
  });
});

describe("the older context entry has no batch input", () => {
  test("runContextWith refuses Census's batch root slot at slots[0] before any callback, even with every decision granted", () => {
    const i = censusInputs();
    const log: Call[] = [];
    const r = runContextWith(CENSUS_GRAPH, i.args(), ["catalog", "reports"], null, i.table(log), i.assignments, [], () => true, new ProgramWork(),
      PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS);
    assert.equal(refusal(r as never), 'invalid-binding [["slots",0]]');
    assert.equal(log.length, 0);
  });
});

describe("a scan probe independent of the counters", () => {
  // Count every iteration of a retained Map or Set during one run. A probe-only Census at 04 and at a
  // store whose inventory holds all five bodies at both components must iterate the same number of
  // times: a probe reads no rows, so the inventory size must not reach any loop.
  function iterations<T>(f: () => T): { value: T; count: number } {
    const protos = [Map.prototype, Set.prototype] as const;
    const saved: [object, string | symbol, PropertyDescriptor][] = [];
    let count = 0;
    for (const p of protos) {
      for (const k of ["entries", "values", "keys", "forEach", Symbol.iterator] as const) {
        const d = Object.getOwnPropertyDescriptor(p, k)!;
        saved.push([p, k, d]);
        const original = d.value as (...a: unknown[]) => unknown;
        Object.defineProperty(p, k, { ...d, value: function (this: unknown, ...a: unknown[]) { count += 1; return original.apply(this, a); } });
      }
    }
    try {
      return { value: f(), count };
    } finally {
      for (const [p, k, d] of saved) Object.defineProperty(p, k, d);
    }
  }
  test("probe-only Census: equal iterations whether each store holds its own bodies or all five", () => {
    const o: CensusRun = { answers: ["reports"], candidates: [] };
    const small = iterations(() => censusRun(o));
    const big = iterations(() => censusRun({ ...o, vary: (s) => {
      // Re-offer each all question with every body held (a larger committed inventory, still complete).
      for (const comp of ["L", "R"] as const) {
        const h = holdAt("04")[comp];
        const all = { ...h, holds: ["f", "a", "g", "h", "j"] };
        offer(s[comp]!, qAll(h), stipulated(qAll(h), allResp(all)), allResp(all), allBodies(all));
      }
    } }));
    assert.ok(small.value.r.outcome.ok && big.value.r.outcome.ok);
    assert.equal(small.count, big.count);
  });
});

// ---------------------------------------------------------------------------------------------
// Direct lookups (docs/alg2/4-30-inventory.md, evidence 5)
//
// A scan with no typed comparisons is invisible to the work counters. Identify the stepper's maps by
// their writes: the question index with each of its forks, the strict positions and the inventories of
// 04 §4. During one synchronous run, forbid iteration once a map holds its first entry.
//
// An inventory key is recognized by hand: q through its boundary (06 §1, items 0 to 5 under the ten-item
// array head), one character per octet. Each path decides twelve questions on L,R: six for each
// inventory. So each path writes two inventories and looks up twelve. Scan and detail ask key by key at L
// then R. The listed check follows the table, L's six then R's six.
//
// What this can miss: a walk through a function taken before the hooks, or an iterator made before a
// map's first entry; a copy that uses no iteration method, such as structuredClone; a walk of a
// second structure beside the map (an array of inventories, say) or of a map under other keys; the size
// property; and work before the first write or after the hooks are gone. Reads of earlier strict rows
// (3.65's implied-row checks) are bounded by their own counters and stay allowed.
const ROUTES = ["entries", "keys", "values", "forEach", Symbol.iterator] as const;
type Path = "execution" | "listed" | "repetition";
interface Watched {
  readonly questions: Set<number>; readonly positions: Set<number>;
  /** The inventories written and looked up on one path, in order. */
  readonly written: string[]; readonly lookups: string[];
}
const latin1 = (h: string) => Buffer.from(h, "hex").toString("latin1");
const INVENTORY_KEYS = Object.entries(INVENTORY).map(([name, h]) => [name, latin1(h)] as const);
/** Run f under the hooks. `repeated` receives an inventory map at its first repeated lookup on a path. */
function guardMaps<T>(f: () => T, path: () => Path, repeated: (map: Map<unknown, unknown>, at: Path) => void = () => {}): { value: T; seen: Record<Path, Watched> } {
  const fresh = (): Watched => ({ questions: new Set(), positions: new Set(), written: [], lookups: [] });
  const seen: Record<Path, Watched> = { execution: fresh(), listed: fresh(), repetition: fresh() };
  const watched = new WeakMap<object, string>();
  const proto = Map.prototype;
  const { set, get } = proto;
  const saved = ROUTES.map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)!] as const);
  const inventory = (key: unknown) => (typeof key === "string" ? INVENTORY_KEYS.find(([, k]) => k === key)?.[0] : undefined);
  const shown = new Set<Path>();
  try {
    proto.set = function (key: unknown, value: unknown) {
      if (typeof value === "number" && key && typeof key === "object" &&
          "mode" in key && key.mode === "strict" && "request" in key && "coverage" in key && "response" in key) {
        watched.set(this, "strict positions");
        seen[path()].positions.add(value);
      }
      if (typeof key === "number" && value && typeof value === "object" &&
          "sample" in value && "next" in value && "end" in value && "entry" in value && typeof value.entry === "number") {
        watched.set(this, "question index");
        if (value.entry >= 0) seen[path()].questions.add(value.entry);
      }
      const name = inventory(key);
      if (name !== undefined) {
        watched.set(this, "inventories");
        seen[path()].written.push(name);
      }
      return set.call(this, key, value);
    };
    proto.get = function (key: unknown) {
      const name = inventory(key);
      if (name !== undefined) {
        const at = path();
        seen[at].lookups.push(name);
        if (!shown.has(at) && this.has(key)) {
          shown.add(at);
          repeated(this, at);
        }
      }
      return get.call(this, key);
    };
    for (const [k, d] of saved) {
      Object.defineProperty(proto, k, { ...d, value: function (this: object, ...args: unknown[]) {
        const name = watched.get(this);
        if (name) assert.fail("scan of " + name);
        return Reflect.apply(d.value, this, args);
      } });
    }
    return { value: f(), seen };
  } finally {
    proto.set = set;
    proto.get = get;
    for (const [k, d] of saved) Object.defineProperty(proto, k, d);
  }
}
const UNSEEN: Watched = { questions: new Set(), positions: new Set(), written: [], lookups: [] };
// Twelve entries by first use. R reports f unavailable, so neither store delivers
// pointers(f). Its two probes follow the all entries and the probes for g and a.
const RAN: Watched = {
  questions: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), positions: new Set([0, 1, 2, 3, 4, 5, 8, 9, 10, 11]),
  written: ["L", "R"], lookups: ["L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R"],
};
const LISTED: Watched = { ...UNSEEN, written: ["L", "R"], lookups: ["L", "L", "L", "L", "L", "L", "R", "R", "R", "R", "R", "R"] };

describe("Survey uses direct lookups in the question index, the strict position map and the inventories", () => {
  const claim = claimOfItems(SURVEY_ITEMS);
  const recipient = { ...surveyInputs(), level: "replay" as const };
  /** Each path alone, or the listed check and then the repetition in one verification. */
  const execution = (repeated?: Parameters<typeof guardMaps>[2]) => guardMaps(() => surveyRun().r.outcome.ok, () => "execution", repeated);
  const listed = (repeated?: Parameters<typeof guardMaps>[2]) => {
    const a = ask(decoded(claim), recipient);
    assert.ok(a.r.ok);
    const d = a.r.description;
    const stores = storesAt("04", unavailableAt("04"));
    const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
    return guardMaps(() => check(d, t.rosters, { get: t.bodies }).r.ok, () => "listed", repeated);
  };
  const verification = (repeated?: Parameters<typeof guardMaps>[2]) => {
    const meter = new VerifyWork();
    return guardMaps(() => offline(claim, recipient, { meter }).r.ok, () => (meter.executions === 0 ? "listed" : "repetition"), repeated);
  };

  test("execution arms the guard on all three maps and never walks them", () => {
    assert.deepEqual(execution(), { value: true, seen: { execution: RAN, listed: UNSEEN, repetition: UNSEEN } });
  });
  test("the listed check alone arms it on the inventories and never walks them", () => {
    assert.deepEqual(listed(), { value: true, seen: { execution: UNSEEN, listed: LISTED, repetition: UNSEEN } });
  });
  test("repetition arms it again on all three maps after the listed check", () => {
    assert.deepEqual(verification(), { value: true, seen: { execution: UNSEEN, listed: LISTED, repetition: RAN } });
  });

  // The guard itself: a forbidden walk at the first repeated lookup of each path trips it.
  const WALKS: Record<string, (m: Map<unknown, unknown>) => unknown> = {
    entries: (m) => m.entries(), keys: (m) => m.keys(), values: (m) => m.values(), forEach: (m) => m.forEach(() => {}),
    iterator: (m) => m[Symbol.iterator](), "for of": (m) => { for (const x of m) return x; return null; }, spread: (m) => [...m], from: (m) => Array.from(m),
    copy: (m) => new Map(m),
  };
  test("every walk of the inventory map on every path trips the guard", () => {
    const native = [...ROUTES, "set" as const, "get" as const].map((k) => Object.getOwnPropertyDescriptor(Map.prototype, k)!.value as unknown);
    const paths = { execution: ["execution", execution], listed: ["listed", listed], repetition: ["repetition", verification] } as const;
    for (const [want, run] of Object.values(paths)) {
      const tripped: string[] = [];
      run((m, at) => {
        if (at !== want) return;
        for (const [name, walk] of Object.entries(WALKS)) {
          assert.throws(() => walk(m), { message: "scan of inventories" }, `${name} on ${at}`);
          tripped.push(name);
        }
      });
      assert.deepEqual(tripped, Object.keys(WALKS), want);
      // Uncaught, it ends the run, and the hooks are gone afterwards.
      assert.throws(() => run((m, at) => { if (at === want) m.keys(); }), { message: "scan of inventories" }, want);
      assert.deepEqual([...ROUTES, "set" as const, "get" as const].map((k) => Object.getOwnPropertyDescriptor(Map.prototype, k)!.value as unknown), native);
    }
  });
});
