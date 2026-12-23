import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { BasisCalculation } from "../src/replay.ts";
import { correctionJudgment } from "../src/internal/correct-api.ts";
import type { Limits } from "../src/limits.ts";
import { runCorrelateOperand, runCorrection, runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { isValue, setElement, type Value } from "../src/value.ts";
import { judgmentEntry, judgmentSite, type RuleJudgment } from "../src/internal/value/judgment.ts";
import { judgmentSiteItems, judgmentTestItems } from "../src/internal/value/rule-item.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { valueOf } from "./retain-fixture.ts";
import { accordRun, accordTable, argHexes, itemsOf, PARAM_NAMES, storesOf, type AccordRun } from "./accord-fixture.ts";
import { EDITED, REASONS, reasonsModel } from "./reasons-fixture.ts";
import { calculationRuleSide, inModelOrder, runRuleSide } from "./reasons-sides.ts";
import { fits } from "./helpers/programs.ts";

const PROGRAMS = { original: REASONS, edited: EDITED } as const;
const graphs = new Map<string, ProgramGraph>();
const graphFor = (p: string) => {
  if (!graphs.has(p)) graphs.set(p, graphOf(p, []));
  return graphs.get(p)!;
};
const argsOf = (o: AccordRun = {}): [string, Value][] => PARAM_NAMES.map((nm, i) => [nm, valueOf(argHexes(o)[i]!)]);
function run(program: string, limits?: Limits, args = argsOf()): RunProgramResult {
  return runProgramContext(graphFor(program), args, ["keep"], null, accordTable(storesOf(), []), [["u", [0, 1]]], [], () => true, limits);
}
/** The judgment of decisions row `row` of the run's correction at instruction 0. */
const judgmentAt = (r: ProgramRun, row: number): RuleJudgment => {
  const step = runCorrection(r, 0, 0);
  assert.ok(step.executed);
  return correctionJudgment(step.correction, row)!;
};

describe("the full case passes defaults and stops under lowered steps", () => {
  for (const order of ["original", "edited"] as const) {
    for (const role of ["uses", "quotes"] as const) {
      test(`${order}, ${role}: run and calculation pass defaults and stop under lowered steps`, () => {
        const program = PROGRAMS[order];
        const args = argsOf({ role });
        fits(run(program, undefined, args));
        assert.throws(() => run(program, { steps: 500 }, args), ExecutionLimit);
        const x = itemsOf(accordRun({ program, role }));
        const inputs = inputsOf(x.basis, graphFor(program));
        assert.ok(calculateLowered(inputs, {}).ok);
        assert.throws(() => calculateLowered(inputs, { steps: 500 }), ExecutionLimit);
      });
    }
  }
});

describe("nonmembers and fresh allowances for each preparation", () => {
  test("a null nonmember returns null and an out-of-range coordinate throws RangeError", () => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    const j = judgmentAt(p.r.outcome.run, 2);
    assert.equal(judgmentSiteItems(j, 0, 0, "predicate", [0, 5]), null);
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", [0, 7]), RangeError);
  });
  const judgment = (): RuleJudgment => {
    const p = accordRun({ program: REASONS });
    assert.ok(p.r.outcome.ok);
    return judgmentAt(p.r.outcome.run, 3);
  };
  test("C's predicate and test root pass defaults repeatedly and stop under lowered steps", () => {
    const j = judgment();
    const at = [1, 3];
    for (let k = 0; k < 4; k += 1) assert.ok(judgmentSiteItems(j, 0, 0, "predicate", at));
    assert.throws(() => judgmentSiteItems(j, 0, 0, "predicate", at, { steps: 5 }), ExecutionLimit);
    assert.ok(judgmentTestItems(j, 0));
    assert.throws(() => judgmentTestItems(j, 0, { steps: 2 }), ExecutionLimit);
  });
});

describe("the row guard: only the selected member, source row and grant are read", () => {
  test("hits and nonmembers on both paths; aliases through bound Values, retained groups and hits trip the guard", (t) => {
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
