// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 4: work on the full Reasons case, the per-root
// charges of every inspection, fresh allowances and a row guard that is independent of the counters.
//
// Hand figures (the brief's table, derived in ./reasons-fixture.ts). Operand rows: D 1, roles 2 and
// the grants once per appearance (C and X): 1 + 2 + 7 + 7 = 17. Rule steps per evaluation: test 0
// and test 1 5 each (five pairs), C E 5 (ten source rows), C F 4 (seven grants), X E 3 (five pairs),
// X F 3 (seven grants), C predicate 28 (20 combinations), M and P 18 (7 members, 10 rows) and X 16
// (8 group members): 25 + 25 + 50 + 28 + 15 + 21 + 560 + 126 + 180 + 128 = 1,158. Two indexes, 14 F
// keys, 15 lookups (10 for C, 5 for X) and 20 + 7 + 10 + 8 = 45 predicate runs. No form
// short-circuits, so either role and either order of conditions gives the same figures.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculationSiteItems, calculationTestItems, type BasisCalculation } from "../src/calculation.ts";
import { correctionJudgment } from "../src/correct.ts";
import { ProgramWork, runCorrelateOperand, type ProgramGraph, type ProgramRun, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  ExpressionWork, isValue, judgmentEntry, judgmentSite, judgmentSiteItems, judgmentTestItems, MAX_OPERATION_COMPONENTS, RULE_LIMITS, setElement,
  type RuleJudgment, type Value,
} from "../src/value.ts";
import { runCorrection } from "../src/program.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordRun, accordTable, argHexes, itemsOf, PARAM_NAMES, storesOf, type AccordRun } from "./accord-fixture.ts";
import { EDITED, REASONS, reasonsModel, type ReasonsRun } from "./reasons-fixture.ts";
import { calculationRuleSide, inModelOrder, runRuleSide, type PairSide } from "./reasons-sides.ts";

const PROGRAMS = { original: REASONS, edited: EDITED } as const;
const graphs = new Map<string, ProgramGraph>();
const graphFor = (p: string) => {
  if (!graphs.has(p)) graphs.set(p, graphOf(p, []));
  return graphs.get(p)!;
};
const argsOf = (o: AccordRun = {}): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes(o)[i]!)]);
function run(program: string, o: { operandRows?: number; occurrences?: number; steps?: number }, meter = new ProgramWork(), args = argsOf()): RunProgramResult {
  return runContextWith(graphFor(program), args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...(o.operandRows === undefined ? {} : { operandRows: o.operandRows }), ...(o.occurrences === undefined ? {} : { occurrences: o.occurrences }) }),
    { ...DEFAULT_SEQUENCE_LIMITS, joint: { ...LIMITS } } as SequenceLimits, { ...RULE_LIMITS, ...(o.steps === undefined ? {} : { steps: o.steps }) });
}
/** The judgment of decisions row `row` of the run's correction at instruction 0. */
const judgmentAt = (r: ProgramRun, row: number): RuleJudgment => {
  const step = runCorrection(r, 0, 0);
  assert.ok(step.executed);
  return correctionJudgment(step.correction, row)!;
};
const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);

/** Every root once on one side, each charged to the reused meter: test 0 and 1, every E, F once per
 * indexed row and site, every predicate in its domain. Returns the charges by root kind. */
function inspectAll(side: PairSide[], meter: ExpressionWork): Record<string, number[]> {
  const out: Record<string, number[]> = { test0: [], test1: [], CE: [], CF: [], XE: [], XF: [], C: [], M: [], P: [], X: [] };
  const charge = (k: string, f: () => unknown) => {
    const before = meter.executed;
    assert.notEqual(f(), null);
    out[k]!.push(meter.executed - before);
  };
  for (const x of side) {
    charge("test0", () => x.test(0, meter));
    charge("test1", () => x.test(1, meter));
    for (let i = 0; i < x.sources; i += 1) charge("CE", () => x.site(0, 0, "E", [i], meter));
    charge("XE", () => x.site(1, 2, "E", [], meter));
    for (let i = 0; i < x.sources; i += 1) for (const j of x.groupC(i)) charge("C", () => x.site(0, 0, "predicate", [i, j], meter));
    for (let m = 0; m < x.members; m += 1) charge("M", () => x.site(1, 0, "predicate", [m], meter));
    for (let i = 0; i < x.sources; i += 1) charge("P", () => x.site(1, 1, "predicate", [i], meter));
    for (const j of x.groupX()) charge("X", () => x.site(1, 2, "predicate", [j], meter));
  }
  // F belongs to each site's one index in this correction: once per row, through any judgment.
  for (let j = 0; j < side[0]!.grants; j += 1) {
    charge("CF", () => side[0]!.site(0, 0, "F", [j], meter));
    charge("XF", () => side[side.length - 1]!.site(1, 2, "F", [j], meter));
  }
  return out;
}
const TABLE: Record<string, [number, number]> = {
  test0: [5, 5], test1: [5, 5], CE: [10, 5], CF: [7, 4], XE: [5, 3], XF: [7, 3], C: [20, 28], M: [7, 18], P: [10, 18], X: [8, 16],
};

describe("the full case fits at 17 operand rows and 1,158 rule steps and stops one below", () => {
  for (const order of ["original", "edited"] as const) {
    for (const role of ["uses", "quotes"] as const) {
      test(`${order}, ${role}: run and calculation; two indexes, 14 F keys, 15 lookups and 45 predicate runs`, () => {
        const program = PROGRAMS[order];
        const args = argsOf({ role });
        fits(run(program, { operandRows: 17, steps: 1158, occurrences: 1158 }, new ProgramWork(), args));
        for (const lower of [{ operandRows: 16 }, { steps: 1157 }, { occurrences: 1157 }]) {
          assert.throws(() => run(program, lower, new ProgramWork(), args), ExecutionLimit, JSON.stringify(lower));
        }
        const m = new ProgramWork();
        fits(run(program, {}, m, args));
        const r = m.demands.correct.rules;
        assert.deepEqual([m.operandRows, r.expressions.executed, r.indexes, r.keys, r.lookups, r.predicateRuns], [17, 1158, 2, 14, 15, 45]);
        const x = itemsOf(accordRun({ program, role }));
        const inputs = inputsOf(x.basis, graphFor(program));
        const meter = new CalculationWork();
        assert.ok(calculateLowered(inputs, { operandRows: 17, ruleSteps: 1158 }, meter).ok);
        assert.deepEqual([meter.operandRows, meter.rule.expressions.executed, meter.rule.indexes, meter.rule.keys, meter.rule.lookups, meter.rule.predicateRuns],
          [17, 1158, 2, 14, 15, 45]);
        for (const lower of [{ operandRows: 16 }, { ruleSteps: 1157 }]) assert.throws(() => calculateLowered(inputs, lower), ExecutionLimit, JSON.stringify(lower));
      });
    }
  }
});

describe("every root once: each charge by the table and 1,158 in all on a reused meter", () => {
  for (const order of ["original", "edited"] as const) {
    for (const role of ["uses", "quotes"] as const) {
      test(`${order}, ${role}: the run and the calculation, each against its own reused meter; the run and calculation charges stay`, () => {
        const o: ReasonsRun = { program: PROGRAMS[order], order, role };
        const p = accordRun(o);
        assert.ok(p.r.outcome.ok);
        const calc = calculated(itemsOf(p).basis, graphFor(PROGRAMS[order]));
        const m = reasonsModel(o);
        for (const side of [runRuleSide(p.r.outcome.run), calculationRuleSide(calc)]) {
          const meter = new ExpressionWork();
          const charges = inspectAll(inModelOrder(side, m), meter);
          for (const [k, [n, each]] of Object.entries(TABLE)) assert.deepEqual(charges[k], Array<number>(n).fill(each), `${side.name} ${k}`);
          assert.equal(meter.executed, 1158, side.name);
        }
      });
    }
  }
  test("a null nonmember and a refused coordinate charge nothing", () => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    const j = judgmentAt(p.r.outcome.run, 2);
    const meter = new ExpressionWork();
    assert.equal(judgmentSiteItems(j, 0, 0, "predicate", [0, 5], meter), null);
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", [0, 7], meter), RangeError);
    assert.deepEqual(meter.toJSON(), new ExpressionWork().toJSON());
  });
});

// ---------------------------------------------------------------------------------------------
// Fresh allowances

describe("fresh rule allowances for each preparation", () => {
  const judgment = (): RuleJudgment => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    return judgmentAt(p.r.outcome.run, 3);
  };
  test("lowered: C's predicate at a → f (1,3) fits at 28 steps and at its own component count, stops one below each, and fits again every time", () => {
    const j = judgment();
    const at = [1, 3];
    const probe = new ExpressionWork();
    judgmentSiteItems(j, 0, 0, "predicate", at, probe);
    const components = probe.values.components;
    assert.ok(components > 0);
    const limits = { ...RULE_LIMITS, steps: 28, components };
    for (let k = 0; k < 4; k += 1) assert.ok(judgmentSiteItems(j, 0, 0, "predicate", at, new ExpressionWork(), limits));
    const reused = new ExpressionWork();
    for (let k = 0; k < 4; k += 1) assert.ok(judgmentSiteItems(j, 0, 0, "predicate", at, reused, limits));
    assert.equal(reused.values.components, 4 * components);
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", at, new ExpressionWork(), { ...limits, steps: 27 }), ExecutionLimit);
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", at, new ExpressionWork(), { ...limits, components: components - 1 }), ExecutionLimit);
    // The test root alone: five steps.
    assert.ok(judgmentTestItems(j, 0, new ExpressionWork(), { ...RULE_LIMITS, steps: 5 }));
    assert.throws(() => judgmentTestItems(j, 0, new ExpressionWork(), { ...RULE_LIMITS, steps: 4 }), ExecutionLimit);
  });
  test("defaults: enough preparations to pass one whole comparison allowance on one meter, each fitting on its own", () => {
    const j = judgment();
    const probe = new ExpressionWork();
    judgmentSiteItems(j, 0, 0, "predicate", [1, 3], probe);
    const each = probe.values.components;
    assert.ok(Number.isSafeInteger(each) && each > 0);
    // On paper: ceil(1,048,576 / each) + 1 preparations exceed one allowance in total.
    const n = Math.ceil(MAX_OPERATION_COMPONENTS / each) + 1;
    const meter = new ExpressionWork();
    for (let k = 0; k < n; k += 1) judgmentSiteItems(j, 0, 0, "predicate", [1, 3], meter);
    assert.ok(meter.values.components > MAX_OPERATION_COMPONENTS);
    assert.equal(meter.executed, 28 * n);
  });
});

// ---------------------------------------------------------------------------------------------
// The row guard

describe("the row guard: only the selected member, source row and grant are read", () => {
  test("hits and nonmembers on both paths; aliases through bound Values, retained groups and hits trip the guard", (t) => {
    // While the run and the calculation are built, every frozen array whose first element is an
    // array (relation, source and key payloads, hit lists) or a Value (retained groups and member
    // lists) is wrapped, and so is every frozen number array of five or more entries (the sorted G
    // positions of each index). Armed, a read of any index outside `allowed` throws. The guard sees the
    // tables themselves and aliases through a Value or judgment accessor. At the index and
    // correlate records also guard the group numbers by coordinate and block access to offsets
    // and lists of satisfying combinations. Site lists and preparation-local arrays are outside it.
    let allowed: Set<string> | null = null;
    const freeze = Object.freeze;
    // At most one group number per selected source or grant. No hit or offset is needed.
    let source = -1;
    let grant = -1;
    const watched = (table: Int32Array, name: "groups" | "groupOf") => new Proxy(table, {
      get(target, key) {
        if (allowed !== null && key !== String(name === "groups" ? source : grant)) {
          throw new Error(`read row table ${name}[${String(key)}]`);
        }
        return Reflect.get(target, key, target);
      },
    });
    const forbidden = (v: object, names: string[]) => new Proxy(freeze(v), {
      get(target, key, receiver) {
        if (allowed !== null && names.includes(String(key))) throw new Error(`read row table ${String(key)}`);
        return Reflect.get(target, key, receiver);
      },
    });
    let groupTables = 0;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      if (typeof v === "object" && v !== null) {
        if ("groupOf" in v && v.groupOf instanceof Int32Array) {
          groupTables++;
          return forbidden({ ...v, groupOf: watched(v.groupOf, "groupOf") }, ["starts", "sorted", "keys", "groupKeys"]);
        }
        if ("index" in v && "groups" in v && v.groups instanceof Int32Array) {
          groupTables++;
          return forbidden({ ...v, groups: watched(v.groups, "groups") }, ["starts", "positions", "keys"]);
        }
      }
      // Reasons has four sites. The outer test may read each hit count, never the hits.
      if (Array.isArray(v) && v.length === 4 && v.every((list) =>
        Array.isArray(list) && list.every((item) => typeof item === "number"))) {
        v = v.map((list) => new Proxy(list, {
          get(target, key, receiver) {
            if (allowed !== null && key !== "length") throw new Error("read row table hit list");
            return Reflect.get(target, key, receiver);
          },
        }));
      }
      if (!Array.isArray(v) || v.length === 0) return freeze(v);
      const numbers = v.length >= 5 && typeof v[0] === "number";
      if (!numbers && !Array.isArray(v[0]) && !isValue(v[0])) return freeze(v);
      // The checked plan's sites by test hold Site records, not rows: leave them unguarded.
      const first: unknown = Array.isArray(v[0]) ? v[0][0] : undefined;
      if (typeof first === "object" && first !== null && "predicate" in first) return freeze(v);
      return new Proxy(freeze(v), {
        get(target, key, r) {
          if (allowed !== null && typeof key === "string" && /^\d+$/.test(key) && !allowed.has(key)) throw new Error(`read row table [${key}]`);
          return Reflect.get(target, key, r);
        },
      });
    });
    let runv: ProgramRun;
    let calc: BasisCalculation;
    try {
      const p = accordRun({ program: REASONS });
      assert.ok(p.r.outcome.ok);
      runv = p.r.outcome.run;
      calc = calculated(itemsOf(p).basis, graphFor(REASONS));
    } finally {
      guard.mock.restore();
    }
    assert.equal(groupTables, 2 * (2 + 5), "two indexes and five correlate records per path");
    const m = reasonsModel();
    const sides = [runRuleSide(runv), calculationRuleSide(calc)].map((s) => inModelOrder(s, m));
    const af = judgmentAt(runv, 3);
    const grants = runCorrelateOperand(runv, 0, 0, 0, 0)!.value!;
    const arm = (keys: number[], i = -1, j = -1) => {
      allowed = new Set(keys.map(String));
      source = i;
      grant = j;
    };
    try {
      // The guard trips on intentional reads: the bound grants through their Value, a retained group
      // entry and a retained hit list.
      arm([]);
      assert.throws(() => setElement(grants, 0), /read row table/);
      assert.throws(() => judgmentEntry(af, 1), /read row table/);
      arm([0]);
      assert.throws(() => judgmentSite(af, 0, 0), /read row table hit list/);
      for (const s of sides) {
        const x = s[0]!; // a → f: union rows 0, 1, 3, 2 by position; grants 0–6; members 0, 1, 2.
        // C at (1,3): source row 1 and grant 3 only.
        arm([]);
        assert.throws(() => x.site(0, 0, "predicate", [1, 3]), /read row table groups\[1\]/);
        arm([], 1);
        assert.throws(() => x.site(0, 0, "predicate", [1, 3]), /read row table groupOf\[3\]/);
        arm([1, 3], 1, 3);
        assert.deepEqual(x.site(0, 0, "predicate", [1, 3])!.elements(0), [0, 0, 0, 0]);
        // A nonmember (1,6): both coordinates in range, the group number decides; no row is read.
        arm([], 1, 6);
        assert.equal(x.site(0, 0, "predicate", [1, 6]), null);
        arm([], 2, 3);
        assert.equal(x.site(0, 0, "predicate", [2, 3]), null, "the Occurrence row misses");
        // E at row 2, F at grant 5, P at row 3, X at grant 4: one row each.
        arm([2]);
        assert.equal(x.site(0, 0, "E", [2])!.site(0).elements, 1);
        arm([5]);
        assert.equal(x.site(0, 0, "F", [5])!.site(0).elements, 1);
        assert.equal(x.site(1, 2, "F", [5])!.site(0).elements, 1);
        arm([3]);
        assert.deepEqual(x.site(1, 1, "predicate", [3])!.elements(0), [0, 1], "quotes: role fails, same holds");
        arm([4], -1, 4);
        assert.deepEqual(x.site(1, 2, "predicate", [4])!.elements(0), [0, 0]);
        arm([], -1, 6);
        assert.equal(x.site(1, 2, "predicate", [6]), null);
        // M at member 2: the retained group's one entry.
        arm([2]);
        assert.deepEqual(x.site(1, 0, "predicate", [2])!.elements(0), [0, 1]);
        // The outer test reads the stored outcome of each of its sites: test 1 is flat sites 1–3.
        arm([1, 2, 3]);
        assert.equal(x.test(1).site(1).reached, true);
        arm([0]);
        assert.equal(x.test(0).site(0).elements, 2);
      }
    } finally {
      allowed = null;
    }
  });
});
