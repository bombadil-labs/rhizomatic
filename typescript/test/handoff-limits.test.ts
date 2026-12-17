// Slice 3.46 (docs/alg2/3-46-handoff.md), evidence item 5: fit and stop one short on Restore for
// every run allowance, the known and computed reservations, rule allowances across calls, a nested
// run on one meter and stops before later independent reads. Each ceiling comes from the brief's
// work table, the §13 concatenations or the derivations in the comments; only tests lower limits.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { RULE_LIMITS, type Value } from "../src/value.ts";
import { ProgramWork, runProgramContext, runResults, type Decision, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { POLICY } from "./calls-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { decl, H_T, I_, I_T, opd, program, qValue, standalone, X } from "./policy-fixture.ts";
import { graphOf, lazyValue, refusal, value } from "./restrictions-helpers.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import {
  ar, batchesOf, bindOf, CAUSES_T, callsOf, clean, correctOp, DECISIONS_T, file, hex, labOf, ma, mb, ONE_RULE, ROLES_T, ruleOf, RX, sha,
  tableOf, TEST0, TEST1, tx, type Call, type Lab,
} from "./handoff-fixture.ts";

const ONE = lazyValue(() => graphOf(hex(file("one.cbor")), [POLICY]));
const argsOf = (): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
interface Limited {
  program?: Partial<ProgramLimits>;
  sequence?: Partial<Omit<SequenceLimits, "joint">> & { joint?: Partial<typeof LIMITS> };
  rule?: Partial<typeof RULE_LIMITS>;
}
const limitsOf = (o: Limited) => ({
  program: lowered({ ...PROGRAM_LIMITS, ...o.program }),
  sequence: { ...DEFAULT_SEQUENCE_LIMITS, ...o.sequence, joint: { ...LIMITS, ...o.sequence?.joint } } as SequenceLimits,
  rule: { ...RULE_LIMITS, ...o.rule },
});
const restore = (o: Limited, log: Call[] = [], meter = new ProgramWork(), lab: Lab = labOf("restore"), graph: ProgramGraph = ONE()) => {
  const l = limitsOf(o);
  return runContextWith(graph, argsOf(), ["verdicts", "support"], null, tableOf(lab, log), bindOf(), [], () => true, meter, l.program, l.sequence, l.rule);
};
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
/** The callbacks of the Restore batches before the named one, new entries only. */
const callsBefore = (lab: Lab, site: string): Call[] => {
  const seen = new Set<number>();
  const out: Call[] = [];
  for (const b of batchesOf(lab.snapshot)) {
    if (b.site === site) break;
    const fresh = b.qs.filter((k) => !seen.has(k));
    for (const k of fresh) seen.add(k);
    out.push(...callsOf(lab, fresh));
  }
  return out;
};

describe("Restore: fit at the total and stop one short", () => {
  test("steps 8 and widths 13 stop before any callback", () => {
    fits(restore({ sequence: { steps: 8, widths: 13 } }));
    for (const o of [{ sequence: { steps: 7 } }, { sequence: { widths: 12 } }]) {
      const log: Call[] = [];
      stops(() => restore(o, log));
      assert.deepEqual(log, []);
    }
  });
  test("uses 28: the last reservation queues m after m → n is judged; its incoming batch is never asked", () => {
    fits(restore({ sequence: { uses: 28 } }));
    const lab = labOf("restore");
    const log: Call[] = [];
    stops(() => restore({ sequence: { uses: 27 } }, log, new ProgramWork(), lab));
    assert.deepEqual(log, callsBefore(lab, "m incoming"));
  });
  test("logical q octets 2,776 (§13's Restore uses): the last q is built in m's incoming batch, before its first pin", () => {
    fits(restore({ sequence: { useOctets: 2_776 } }));
    const lab = labOf("restore");
    const log: Call[] = [];
    stops(() => restore({ sequence: { useOctets: 2_775 } }, log, new ProgramWork(), lab));
    assert.deepEqual(log, callsBefore(lab, "m incoming"));
  });
  test("entries 27: the 27th distinct q is charged while m's batch is built", () => {
    fits(restore({ sequence: { joint: { demands: 27 } } }));
    const lab = labOf("restore");
    const log: Call[] = [];
    stops(() => restore({ sequence: { joint: { demands: 26 } } }, log, new ProgramWork(), lab));
    assert.deepEqual(log, callsBefore(lab, "m incoming"));
  });
  test("delivered octets 35,328 and candidates 126 across reads and the correction", () => {
    fits(restore({ sequence: { joint: { octets: 35_328, candidates: 126 } } }));
    stops(() => restore({ sequence: { joint: { octets: 35_327 } } }));
    stops(() => restore({ sequence: { joint: { candidates: 125 } } }));
  });
  test("operand rows 65, rule steps 50 and executed occurrences 312 + 50 = 362", () => {
    fits(restore({ program: { operandRows: 65, occurrences: 362 }, rule: { steps: 50 } }));
    stops(() => restore({ program: { operandRows: 64 } }));
    stops(() => restore({ rule: { steps: 49 } }));
    // The run's allowance counts rule steps too: 361 stops even though ordinary steps are only 312.
    stops(() => restore({ program: { occurrences: 361 } }));
  });
});

// ---------------------------------------------------------------------------------------------
// Known and computed reservations against a later fixed read

const D_PARAM = decl.param("D", "relation", I_T);
const ROLES_PARAM = decl.param("roles", "relation", ROLES_T);
const SLOTS = [decl.slot("changes"), decl.slot("maps")];
const BIND: [string, number[]][] = [["changes", [0, 1]], ["maps", [0]]];
const ROLES_V = clean(standalone(ROLES_T, ar(ar(tx("negates")))));
/**
 * r0 reads maps.body at D; x corrects D (known: both operands are root arguments) or r0's projection
 * (computed); r2 reads maps.body at D again. Uses on {b, a}: r0 2, x 2 × 1 × 2 = 4 plus 2 when n is
 * queued, r2 2: ten. Known reservations in preflight: r0 2 + x 4 + r2 2 = 8; computed: 2 + 2 = 4.
 */
const K = (computed: boolean, rule = ruleOf([], "suppress")) => clean(program({
  params: [D_PARAM, ROLES_PARAM],
  slots: SLOTS,
  instructions: [
    decl.ins("r0", I_.read("maps", "body", opd("D"))),
    decl.ins("ids", I_.project(opd("r0", "rows"), X.record(["ref", RX.field(RX.field(RX.row, "value"), "ref")]))),
    decl.ins("x", correctOp(computed ? opd("ids", "rows") : opd("D"), "changes", opd("roles"), "changes", "changes", rule)),
    decl.ins("r2", I_.read("maps", "body", opd("D"))),
  ],
  outputs: [decl.out("s", I_T, opd("x", "survivors")), decl.out("again", H_T, opd("r2", "rows")), decl.out("first", H_T, opd("r0", "rows"))],
}));
const goK = (root: string, o: Limited, log: Call[] = []) => {
  const l = limitsOf(o);
  const r = graphOf(root, []);
  return runContextWith(r, [["D", value(qValue([mb, ma]))], ["roles", value(ROLES_V)]], ["first", "s", "again"], null,
    tableOf(labOf("withdraw"), log, { order: ["M", "A"] }), BIND, [], () => true, new ProgramWork(), l.program, l.sequence, l.rule);
};

describe("known and computed reservations", () => {
  test("known seeds reserve in preflight: 7 stops before any callback, 9 stops in the correction when n is queued, 10 fits", () => {
    fits(goK(K(false), { sequence: { uses: 10 } }));
    const log: Call[] = [];
    stops(() => goK(K(false), { sequence: { uses: 7 } }, log));
    assert.deepEqual(log, []);
    const lab = labOf("withdraw");
    const log2: Call[] = [];
    stops(() => goK(K(false), { sequence: { uses: 9 } }, log2));
    // r0 (8, 6), then b's incoming batch (13, 16); queuing n needs two more.
    assert.deepEqual(log2, [...callsOf(lab, [8, 6]), ...callsOf(lab, [13, 16])]);
  });
  test("computed seeds reserve at the correction before its first pin: 5 lets r0 run and stops there", () => {
    fits(goK(K(true), { sequence: { uses: 10 } }));
    const lab = labOf("withdraw");
    const log: Call[] = [];
    // Preflight reserves r0 2 and r2 2; the correction's 4 exceed 5 after r0's callbacks.
    stops(() => goK(K(true), { sequence: { uses: 5 } }, log));
    assert.deepEqual(log, callsOf(lab, [8, 6]));
  });
  test("a stop inside the correction precedes the later independent read: r2 is never asked", () => {
    const lab = labOf("withdraw");
    const log: Call[] = [];
    // One's rule takes 25 steps per judgment; 24 stops at n → b, after its field batch.
    stops(() => goK(K(false, ONE_RULE), { rule: { steps: 24 } }, log));
    assert.deepEqual(log, [...callsOf(lab, [8, 6]), ...callsOf(lab, [13, 16]), ...callsOf(lab, [10, 19, 11, 20, 18])]);
    fits(goK(K(false, ONE_RULE), { rule: { steps: 25 } }));
  });
});

// ---------------------------------------------------------------------------------------------
// One rule allowance across calls, and a nested run on one meter

const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX_PARAMS = [D_PARAM, ROLES_PARAM, decl.param("act", "value", "00")];
const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
const FIX = clean(program({
  params: FIX_PARAMS,
  slots: FIX_SLOTS,
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
  outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
}));
const TWO_CALLS = clean(program({
  params: [D_PARAM, ROLES_PARAM],
  slots: [decl.slot("changes")],
  imports: [imp("fix", sha(FIX), iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t))))],
  instructions: [true, false].map((act, i) => decl.ins(`c${i}`, call("fix",
    [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(act))],
    [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], ["survivors"]))),
  outputs: [decl.out("a", I_T, opd("c0", "survivors")), decl.out("b", I_T, opd("c1", "survivors"))],
}));

describe("one rule allowance for the whole program", () => {
  const go = (steps: number) => {
    const l = limitsOf({ rule: { steps } });
    return runContextWith(graphOf(TWO_CALLS, [FIX]), [["D", value(qValue([mb]))], ["roles", value(ROLES_V)]], ["a", "b"], null,
      tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), [["changes", [0, 1]]], [], () => true, new ProgramWork(), l.program, l.sequence, l.rule);
  };
  test("two calls share it: 27 steps in the first (act holds), 16 in the second; 43 fits and 42 stops in the second call", () => {
    fits(go(43));
    stops(() => go(42));
    // The first call alone fits its 27 under 42.
    fits(go(43));
  });
});

describe("a nested run from a correction callback on the same meter", () => {
  test("each run keeps its own allowances; the meter accumulates both", () => {
    const m = new ProgramWork();
    const lab = labOf("restore");
    const q26 = lab.questions.get(26)!.q;
    const inner = lab.A.answers.get(q26)!;
    let nested: RunProgramResult | null = null;
    lab.A.answers.set(q26, () => {
      // Start uses 1,430 logical octets; the outer run alone uses 2,776 and is limited to exactly that.
      nested = runProgramContext(ONE(), argsOf(), ["verdicts"], null, tableOf(labOf("start"), []), bindOf(), [], (d: Decision) => (void d, true), m);
      return inner();
    });
    const outer = restore({ sequence: { useOctets: 2_776 }, rule: { steps: 50 } }, [], m, lab);
    fits(outer);
    assert.ok(nested !== null && (nested as RunProgramResult).ok);
    // The meter holds both runs: 27 + 14 entries, one correction decision each, rule steps 50 + 0.
    assert.deepEqual([m.demands.sequence.entries, m.correctionDecisions, m.demands.correct.rules.expressions.executed], [27 + 14, 2, 50]);
    assert.ok(outer.ok);
    assert.deepEqual(runResults(outer.run).map((x) => x.label), ["verdicts", "support"]);
  });
});

