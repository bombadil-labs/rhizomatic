// Slice 3.45 (docs/alg2/3-45-shared-evidence.md), evidence item 4: preflight, ownership, inspection
// copies, forged handles, changed replies and routes, host throws, repeated and nested runs on one
// meter, and exact fit and one over on the §21 steps, widths, uses, logical octets, entries,
// candidates, delivery and rule steps, with the shared rule and fraction allowances.
//
// Every bound below comes from the §21 work table, derived by hand in ./shared.test.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column } from "../src/acquire.ts";
import { correctEndpoints } from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { runEndpoints } from "../src/internal/decisions.ts";
import { DEFAULT_SHARED_LIMITS, runShared, type SharedLimits } from "../src/internal/shared.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "../src/internal/sequence.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import {
  acquireShared, sharedEntries, sharedEntry, sharedEntryFields, sharedNames, sharedStep, sharedSteps, sharedUse, sharedUses,
  type SharedResult, type SharedRun, type SharedStep,
} from "../src/shared.ts";
import { bindRule, checkRule, encodeValue, makeValue, RULE_LIMITS, ValueWork } from "../src/value.ts";
import { strictValue } from "../src/strict.ts";
import { ar, bodyHex, hex, INCOMING_T, pointer, POINTER_T, REF_KEY_T, refKey, response, row, tg, tx } from "./hand.ts";
import {
  BATCHES, BODY0, callsFor, columnsOf, dOf, fourSteps, keysOf, ma, mb, n, ONE, QUESTION, rolesOf, sha, TEST0, TEST1, unhex, withdraw, type Call,
} from "./shared-fixture.ts";
import { bindTo, column as column18, dOf as dOf18, offerFresh, plan, qIn, qPtr, rolesOf as rolesOf18, type Holdings, type Store } from "./shared-pointers-fixture.ts";

const outcome = (r: SharedResult) => (r.ok ? "passed" : `${r.reason}@${r.step}`);
function ok(r: SharedResult): SharedRun {
  assert.ok(r.ok, `expected a run, got ${outcome(r)}`);
  return r.run;
}
const NUMBER = new Map(Object.values(QUESTION).map((x) => [x.q, x.number]));
const asked = (log: Call[]) => log.filter((c) => c.kind === "pins").map((c) => NUMBER.get(c.arg) ?? c.arg);
/** The new questions of each §21 batch in the original order. */
const NEWS: number[][] = (() => {
  const seen = new Set<number>();
  return BATCHES.map((b) => b.qs.filter((q) => !seen.has(q) && (seen.add(q), true)));
})();
const fullLog = (ev: Parameters<typeof callsFor>[1]) => NEWS.flatMap((qs) => callsFor(qs, ev));

const limits = (o: { joint?: Partial<typeof LIMITS>; useOctets?: number; uses?: number; steps?: number; widths?: number; rule?: Partial<typeof RULE_LIMITS> }): SharedLimits => ({
  sequence: {
    ...DEFAULT_SEQUENCE_LIMITS, joint: { ...LIMITS, ...(o.joint ?? {}) }, useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
    ...(o.uses === undefined ? {} : { uses: o.uses }), ...(o.steps === undefined ? {} : { steps: o.steps }),
    ...(o.widths === undefined ? {} : { widths: o.widths }),
  },
  rule: { ...RULE_LIMITS, ...(o.rule ?? {}) },
  pairNodes: DEFAULT_SHARED_LIMITS.pairNodes,
});
/** Run §21 under lowered limits: "passed", a refusal, or "limit" with the log so far. */
function go(l: SharedLimits, steps: SharedStep[] = fourSteps(), columns?: (lab: ReturnType<typeof withdraw>, log: Call[]) => Column[]) {
  const lab = withdraw();
  const log: Call[] = [];
  const meter = new DemandsWork();
  try {
    const r = runShared(null, columns ? columns(lab, log) : columnsOf(lab, log), steps, meter, null, l);
    return { out: r.ok ? "passed" : `${r.reason}@${r.step}`, log, lab, meter };
  } catch (e) {
    if (!(e instanceof ExecutionLimit)) throw e;
    return { out: "limit", log, lab, meter };
  }
}

const boom = new Error("boom");
/** A column table whose entries throw boom when read: preflight must stop before any of them. */
const untouchable = (c = 2) => {
  const arr: unknown[] = [];
  for (let i = 0; i < c; i += 1) Object.defineProperty(arr, i, { get: () => { throw boom; }, enumerable: true });
  return arr as Column[];
};

describe("exact fit and one over on the §21 work table", () => {
  test("steps 4 / 3 and summed widths 14 / 13 stop in preflight", () => {
    assert.equal(go(limits({ steps: 4 })).out, "passed");
    assert.equal(go(limits({ widths: 14 })).out, "passed");
    for (const l of [limits({ steps: 3 }), limits({ widths: 13 })]) {
      const r = go(l, fourSteps(), () => untouchable());
      assert.equal(r.out, "limit");
      assert.deepEqual(r.log, []);
    }
  });

  test("uses: 26 fit; 25 stop in the last correction after every physical call; 17 before any endpoint pin; 11 before columns", () => {
    const all = go(limits({ uses: 26 }));
    assert.equal(all.out, "passed");
    const r25 = go(limits({ uses: 25 }));
    assert.equal(r25.out, "limit");
    assert.deepEqual(r25.log, fullLog(r25.lab.evidence));
    // 12 reserved in preflight; step 0 asks nothing new; step 1 visits b (reserved), then six endpoint uses overflow 17.
    const r17 = go(limits({ uses: 17 }));
    assert.equal(r17.out, "limit");
    assert.deepEqual(asked(r17.log), [8, 6, 13, 16]);
    // 12 reserved before any column entry: 11 stops before reading the columns.
    assert.equal(go(limits({ uses: 11 }), fourSteps(), () => untouchable()).out, "limit");
    assert.throws(() => go(limits({ uses: 12 }), fourSteps(), () => untouchable()), (e) => e === boom);
  });

  test("logical q octets 2,560 / 2,559: the last use is a hit and every physical call is already made", () => {
    assert.equal(go(limits({ useOctets: 2_560 })).out, "passed");
    const r = go(limits({ useOctets: 2_559 }));
    assert.equal(r.out, "limit");
    assert.deepEqual(r.log, fullLog(r.lab.evidence));
  });

  test("entries 14 / 13: the fourteenth entry is q9 at step 2, before its pin", () => {
    assert.equal(go(limits({ joint: { demands: 14 } })).out, "passed");
    const r = go(limits({ joint: { demands: 13 } }));
    assert.equal(r.out, "limit");
    assert.deepEqual(r.log, NEWS.slice(0, 5).flatMap((qs) => callsFor(qs, r.lab.evidence)));
  });

  test("candidates 62 / 61 and delivered octets 17,142 / 17,141 stop inside step 2", () => {
    assert.equal(go(limits({ joint: { candidates: 62 } })).out, "passed");
    assert.equal(go(limits({ joint: { octets: 17_142 } })).out, "passed");
    for (const l of [limits({ joint: { candidates: 61 } }), limits({ joint: { octets: 17_141 } })]) {
      const r = go(l);
      assert.equal(r.out, "limit");
      assert.ok(r.log.some((c) => c.kind === "pins" && NUMBER.get(c.arg) === 9), "step 2 was reached");
    }
  });

  test("rule steps 50 / 49 across both corrections; 25 / 24 within the first", () => {
    assert.equal(go(limits({ rule: { steps: 50 } })).out, "passed");
    const r49 = go(limits({ rule: { steps: 49 } }));
    assert.equal(r49.out, "limit");
    assert.deepEqual(r49.log, fullLog(r49.lab.evidence), "the second judgment stops after every physical call");
    assert.equal(go(limits({ rule: { steps: 25 } }), fourSteps().slice(0, 2)).out, "passed");
    const r24 = go(limits({ rule: { steps: 24 } }));
    assert.equal(r24.out, "limit");
    assert.deepEqual(asked(r24.log), [8, 6, 13, 16, 10, 19, 11, 20, 18]);
  });

  test("comparison components and arithmetic units: one allowance across two corrections", () => {
    // A rule that does arithmetic and compares Records, judged once per correction on n → b.
    const one = (x: number) => {
      const r = makeValue({ kind: "number" }, { kind: "number", numerator: BigInt(x), denominator: 3n }, new ValueWork());
      assert.ok(r.ok);
      return ["literal", r.value];
    };
    const arith = ["eq", ["add", one(1), one(2)], ["add", one(2), one(1)]];
    const c = checkRule([[[arith, "ignore"], [TEST0, "ignore"], [TEST1, "suppress"]], "dispute"], []);
    assert.ok(c.ok);
    const b = bindRule(c.plan, []);
    assert.ok(b.ok);
    const rule = b.rule;
    const steps: SharedStep[] = [
      { kind: "correct", candidates: dOf(mb), roles: rolesOf("negates"), rule, S: [0, 1], H: [0, 1], P: [0, 1] },
      { kind: "correct", candidates: dOf(mb), roles: rolesOf("negates"), rule, S: [1, 0], H: [1, 0], P: [1, 0] },
    ];
    // The cost of one judgment, measured on the standalone traversal with the same rule and data.
    const least = (field: "components" | "units") => {
      let lo = 0;
      let hi = field === "components" ? 4_096 : 4_096;
      const passes = (k: number) => {
        const lab = withdraw();
        try {
          runEndpoints(dOf(mb), rolesOf("negates"), rule, null, columnsOf(lab, []), [0, 1], [0, 1], [0, 1], new DemandsWork(), null,
            { joint: LIMITS, rule: { ...RULE_LIMITS, [field]: k }, pairNodes: DEFAULT_SHARED_LIMITS.pairNodes });
          return true;
        } catch (e) {
          if (e instanceof ExecutionLimit) return false;
          throw e;
        }
      };
      assert.ok(passes(hi));
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (passes(mid)) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    };
    for (const field of ["components", "units"] as const) {
      const k = least(field);
      assert.ok(k > 0, `${field} are spent`);
      // Two identical judgments on one allowance cost exactly twice one.
      assert.equal(go(limits({ rule: { [field]: 2 * k } }), steps).out, "passed", field);
      assert.equal(go(limits({ rule: { [field]: 2 * k - 1 } }), steps).out, "limit", field);
      assert.equal(go(limits({ rule: { [field]: k } }), steps.slice(0, 1)).out, "passed", field);
    }
  });

  test("one fraction allowance across a read and a correction: each fits alone, together they stop, in either order", () => {
    // The construction of slice 3.36: a reduced Number of 600 octets on each side costs 360,000 units per decode.
    const x = 1n << BigInt(8 * 599);
    const tt = sha(unhex(bodyHex({ pointers: [["finding", tg.text("t"), null]] })));
    const wide = tg.num(x, x + 1n);
    const body = unhex(bodyHex({ pointers: [["uses", tg.ref(tt), null], ["x", wide, null]] }));
    const cc = sha(body);
    const V: Holdings = { source: "56", rev: "01", boundary: "01", holds: [], signs: {} };
    const RT = INCOMING_T.rt;
    const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
    const build = () => {
      const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
      offerFresh(s, qIn(V, "uses", tt), response(RT, POINTER_T, [row(roleKey("uses", tt), pointer(null, 0, cc, "uses", tg.ref(tt)))]), [body]);
      offerFresh(s, qIn(V, "uses", cc), response(RT, POINTER_T, []));
      offerFresh(s, qPtr(V, cc), response(REF_KEY_T, POINTER_T, [
        row(refKey(cc), pointer(null, 0, cc, "uses", tg.ref(tt))),
        row(refKey(cc), pointer(null, 1, cc, "x", wide)),
      ]), [body]);
      return [column18("V", V, s, [], { on: false })];
    };
    const constant = bindTo(plan([[], "suppress"]));
    const correctStep: SharedStep = { kind: "correct", candidates: dOf18(tt), roles: rolesOf18("uses"), rule: constant, S: [0], H: [0], P: [0] };
    const readStep: SharedStep = { kind: "read", index: "pointers", keys: keysOf([cc]), slot: [0] };
    const m1 = new DemandsWork();
    assert.equal(outcome(acquireShared(null, build(), [correctStep], m1)), "passed");
    const m2 = new DemandsWork();
    assert.equal(outcome(acquireShared(null, build(), [readStep], m2)), "passed");
    assert.deepEqual([m1.work.fractions, m2.work.fractions], [360_001, 720_002]);
    assert.ok(m1.work.fractions + m2.work.fractions > FRACTION_BUDGET);
    assert.throws(() => acquireShared(null, build(), [correctStep, readStep]), ExecutionLimit);
    assert.throws(() => acquireShared(null, build(), [readStep, correctStep]), ExecutionLimit);
    // The same correction alone through the standalone entry spends the same units.
    const m3 = new DemandsWork();
    assert.ok(correctEndpoints(dOf18(tt), rolesOf18("uses"), constant, null, build(), [0], [0], [0], m3).ok);
    assert.equal(m3.work.fractions, 360_001);
  });
});

// ---------------------------------------------------------------------------------------------
// Preflight and misuse

const isType = (fn: () => unknown, what: string) => assert.throws(fn, (e) => e instanceof TypeError && e !== boom, what);

describe("preflight: every check before any callback or column entry", () => {
  const steps = fourSteps();
  const call = (o: { at?: unknown; columns?: unknown; steps?: unknown; meter?: unknown }) =>
    acquireShared((o.at === undefined ? null : o.at) as bigint | null, (o.columns ?? untouchable()) as Column[], (o.steps ?? steps) as SharedStep[],
      (o.meter ?? new DemandsWork()) as DemandsWork);
  const withStep = (i: number, change: Record<string, unknown>) => steps.map((s, k) => (k === i ? { ...s, ...change } : s));

  test("meter, clock and arrays", () => {
    isType(() => call({ meter: {}, at: 5 }), "a forged meter first");
    isType(() => call({ at: 5 }), "clock");
    isType(() => call({ columns: {} }), "columns");
    isType(() => call({ steps: {} }), "steps");
    // eslint-disable-next-line no-sparse-arrays
    isType(() => call({ steps: [steps[0], , steps[2]] }), "a hole");
    isType(() => call({ steps: [7] }), "a step object");
    isType(() => call({ steps: withStep(0, { kind: "probe" }) }), "kind");
    const inherited = Object.create({ kind: "read" });
    Object.assign(inherited, { index: "body", keys: keysOf([mb]), slot: [0] });
    assert.equal(go(DEFAULT_SHARED_LIMITS, [inherited]).out, "passed", "a field read from the step object, inherited or not");
  });

  test("reads: index, exact keys, the all index, and the slot", () => {
    isType(() => call({ steps: withStep(0, { index: "bodies" }) }), "index");
    isType(() => call({ steps: withStep(0, { keys: rolesOf("x") }) }), "key schema");
    const allKeys = makeValue({ kind: "set", of: { kind: "record", fields: [] } }, [[]], new ValueWork());
    assert.ok(allKeys.ok);
    isType(() => call({ steps: withStep(0, { index: "all", keys: allKeys.value }) }), "an indexed read of all");
    for (const slot of [[], [0, 0], [2], [-1], [0.5], "0"]) isType(() => call({ steps: withStep(0, { slot }) }), `slot ${JSON.stringify(slot)}`);
    const holey = [0, 1];
    delete (holey as unknown as Record<number, unknown>)[1];
    isType(() => call({ steps: withStep(0, { slot: holey }) }), "a slot hole");
    const proto = Object.setPrototypeOf([0], Object.assign(Object.create(Array.prototype), { 1: 1 }));
    (proto as number[]).length = 2;
    isType(() => call({ steps: withStep(0, { slot: proto }) }), "an inherited slot entry");
  });

  test("corrections: rule, D and role types, then S, H and P in order even when unused", () => {
    isType(() => call({ steps: withStep(1, { rule: {} }) }), "forged rule");
    isType(() => call({ steps: withStep(1, { candidates: rolesOf("x") }) }), "D type");
    isType(() => call({ steps: withStep(1, { roles: dOf(mb) }) }), "role type");
    isType(() => call({ steps: withStep(1, { candidates: {} }) }), "D handle");
    for (const k of ["S", "H", "P"]) isType(() => call({ steps: withStep(1, { [k]: [] }) }), `${k} empty`);
    // S then H then P: with both H and P bad, H is reported.
    assert.throws(() => call({ steps: withStep(1, { H: [9], P: [] }) }), /slot H/);
    assert.throws(() => call({ steps: withStep(1, { S: [0, 0], H: [9] }) }), /slot S/);
    // H of a rule that reads no endpoint field is still checked.
    const constant = bindTo(plan([[], "suppress"]));
    isType(() => call({ steps: withStep(1, { rule: constant, H: [5] }) }), "unused H");
    // Earlier steps first: a bad step 1 beats a bad step 3.
    assert.throws(() => call({ steps: steps.map((s, k) => (k === 1 ? { ...s, S: [7] } : k === 3 ? { ...s, rule: {} } : s)) }), /slot S/);
  });

  test("columns: each once in table order, answers only where named, distinct names", () => {
    const lab = withdraw();
    const reads = new Map<string, number>();
    const counted = (c: Column): Column => new Proxy(c, { get: (t, p, r) => (reads.set(`${t.name}.${String(p)}`, (reads.get(`${t.name}.${String(p)}`) ?? 0) + 1), Reflect.get(t, p, r)) });
    const cols = columnsOf(lab, []).map(counted);
    const unused = counted(columnsOf(lab, [], ["U"], { U: { at: { source: "55", revision: "01", boundary: "01" }, s: withdraw().M } })[0]!);
    const named = [...cols, unused];
    reads.clear();
    ok(acquireShared(null, named, fourSteps()));
    for (const [k, v] of reads) assert.equal(v, 1, k);
    assert.ok(!reads.has("U.answer"), "an unnamed column's answer is never read");
    isType(() => acquireShared(null, [cols[0]!, cols[0]!], fourSteps()), "duplicate names");
  });
});

describe("ownership, inspection, handles, host errors and repeated runs", () => {
  test("changes to steps, slots, columns and replies during the first callback change nothing", () => {
    const lab = withdraw();
    const log: Call[] = [];
    const steps = fourSteps();
    const S = steps[1]!.kind === "correct" ? (steps[1] as unknown as { S: number[] }).S : [];
    // The reply to 8 is a buffer the host keeps and later overwrites.
    const reply = unhex(QUESTION[8]!.resp);
    lab.M.answers.set(QUESTION[8]!.q, () => ({ response: reply, candidates: [...QUESTION[8]!.candidates] }));
    const columns = columnsOf(lab, log);
    let first = true;
    const pins = columns[0]!.pins;
    const pinsA = columns[1]!.pins;
    columns[0] = { ...columns[0]!, pins: (q) => {
      if (first) {
        first = false;
        steps.reverse();
        S.reverse();
        (columns[1] as { name: string }).name = "Z";
        (columns[1] as { answer: unknown }).answer = () => { throw boom; };
        columns[1] = columns[0]!;
      }
      return pins(q);
    } };
    columns[1] = { ...columns[1]!, pins: (q) => {
      reply.fill(0);
      return pinsA(q);
    } };
    const run = ok(acquireShared(null, columns, steps));
    assert.equal(sharedSteps(run), 4);
    assert.deepEqual(sharedNames(run), ["M", "A"]);
    const s0 = sharedStep(run, 0);
    assert.ok(s0.kind === "read" && s0.index === "body");
    assert.equal(hex(encodeValue(strictValue(s0.read)).bytes), BODY0, "the owned reply survives the host's overwrite");
    assert.deepEqual(sharedUses(run, 0).map((u) => u.step), [0, 1, 3]);
  });

  test("a throwing answer propagates unchanged; inspection never calls out; copies cannot change the run", () => {
    const lab = withdraw();
    lab.A.answers.set(QUESTION[16]!.q, () => { throw boom; });
    assert.throws(() => acquireShared(null, columnsOf(lab, []), fourSteps()), (e) => e === boom);
    const armedLab = withdraw();
    const log: Call[] = [];
    const run = ok(acquireShared(null, columnsOf(armedLab, log), fourSteps()));
    const n0 = log.length;
    const s = sharedStep(run, 1);
    assert.ok(s.kind === "correct");
    s.S.push(9);
    assert.deepEqual((sharedStep(run, 1) as { S: number[] }).S, [0, 1]);
    const uses = sharedUses(run, 0);
    uses.pop();
    assert.equal(sharedUses(run, 0).length, 3);
    sharedNames(run).push("X");
    assert.deepEqual(sharedNames(run), ["M", "A"]);
    assert.equal(log.length, n0, "no callback during inspection");
  });

  test("forged handles throw TypeError, bad positions RangeError", () => {
    const run = ok(acquireShared(null, columnsOf(withdraw(), []), fourSteps()));
    for (const f of [sharedSteps, sharedEntries, sharedNames] as ((x: unknown) => unknown)[]) isType(() => f({}), "forged run");
    isType(() => sharedEntry(run, 0, "bogus" as "read", 0), "kind");
    for (const [fn, what] of [
      [() => sharedStep(run, 4), "step"], [() => sharedStep(run, -1), "negative"], [() => sharedStep(run, 0.5), "fraction"],
      [() => sharedEntry(run, 0, "endpoint", 0), "a kind the step lacks"], [() => sharedEntry(run, 1, "read", 0), "read at a correction"],
      [() => sharedEntry(run, 1, "endpoint", 6), "demand"], [() => sharedEntryFields(run, 14), "entry"], [() => sharedUse(run, 26), "use"],
      [() => sharedUses(run, -1), "entry"],
    ] as const) assert.throws(fn, RangeError, what);
  });

  test("repeated runs on one meter share nothing; a nested run in a callback is separate", () => {
    const meter = new DemandsWork();
    const lab = withdraw();
    const log: Call[] = [];
    ok(acquireShared(null, columnsOf(lab, log), fourSteps(), meter));
    const second: Call[] = [];
    ok(acquireShared(null, columnsOf(lab, second), fourSteps(), meter));
    assert.deepEqual(second, log, "the second run asks every entry again");
    assert.deepEqual([meter.sequence.calls, meter.sequence.entries, meter.sequence.pins], [2, 28, 28]);
    // Nested: the first pin of an outer run starts a whole inner run on the same meter.
    const nested = new DemandsWork();
    const outer = withdraw();
    const cols = columnsOf(outer, []);
    let inner: SharedResult | null = null;
    const pins = cols[0]!.pins;
    cols[0] = { ...cols[0]!, pins: (q) => {
      if (inner === null) inner = acquireShared(null, columnsOf(withdraw(), []), fourSteps(), nested);
      return pins(q);
    } };
    ok(acquireShared(null, cols, fourSteps(), nested));
    assert.equal(outcome(inner!), "passed");
    assert.deepEqual([nested.sequence.calls, nested.sequence.entries, nested.sequence.rowChecks], [2, 28, 6]);
  });

});

