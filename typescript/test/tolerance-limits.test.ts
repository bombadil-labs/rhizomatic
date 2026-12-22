// Slice 4.28 (docs/alg2/4-28-tolerance.md), evidence 4: the local charges of Tolerance on execution and on
// calculation of its Basis. The six charges per run, their totals and the operand rows are derived in
// ./tolerance-fixture.ts from the expressions alone. A run stops at the first occurrence past its
// limit, so a limit at the end of step k leaves step k + 1 with its operands charged and no visit made.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { ProgramWork, runInstruction, type ProgramGraph } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { argsOf, itemsBy, model, POLICIES, PROGRAMS, SUPPLIED, type Policy, type Question, type Which } from "./tolerance-fixture.ts";
import { STEPS } from "./tolerance-paths.ts";

const COSTS = {
  original: { Inclusive: [45, [36, 32, 136, 224, 125, 28], 581], Strict: [42, [36, 32, 136, 224, 120, 7], 555] },
  // The Set edit spends 13 instead of 4 visits per row at opened: 104, or 72 more.
  edit: { Inclusive: [45, [36, 104, 136, 224, 125, 28], 653], Strict: [42, [36, 104, 136, 224, 120, 7], 627] },
} as const;
const GRAPHS = {} as Record<Which, ProgramGraph>;
const graph = (which: Which) => (GRAPHS[which] ??= graphOf(PROGRAMS[which], []));
interface Limits { readonly operandRows?: number; readonly occurrences?: number }
interface Spent { readonly ok: boolean; readonly rows: number; readonly visits: number; readonly comparisons: number; readonly constructed: number; readonly arithmetic: number; readonly charges: number[] | null }

/** One execution, or one calculation of the hand-built Basis, under private limits. */
const PATHS: Record<string, (o: Question, limits: Limits) => Spent> = {
  execution: (o, limits) => {
    const w = new ProgramWork();
    let charges: number[] | null = null;
    const ok = fits(() => {
      const r = runContextWith(graph(o.which ?? "original"), argsOf(o), ["within", "differences"], null, [], [], [], () => true, w, lowered({ ...PROGRAM_LIMITS, ...limits }));
      assert.ok(r.ok, refusal(r));
      charges = STEPS.map((_, k) => {
        const x = runInstruction(r.run, k);
        assert.ok(x.executed);
        return x.occurrences;
      });
    });
    return { ok, rows: w.operandRows, visits: w.expressions.executed, comparisons: w.expressions.values.comparisons, constructed: w.expressions.constructedNodes, arithmetic: w.expressions.arithmeticUnits, charges };
  },
  calculation: (o, limits) => {
    const w = new CalculationWork();
    const inputs = inputsOf(itemsBy(o).basis, graph(o.which ?? "original"));
    const ok = fits(() => assert.ok(calculateLowered(inputs, limits, w).ok));
    return { ok, rows: w.operandRows, visits: w.expression.executed, comparisons: w.expression.values.comparisons, constructed: w.expression.constructedNodes, arithmetic: w.expression.arithmeticUnits, charges: null };
  },
};
/** True when f finishes and false when it stops at a local limit; anything else throws. */
function fits(f: () => void): boolean {
  try {
    f();
    return true;
  } catch (error) {
    if (error instanceof ExecutionLimit) return false;
    throw error;
  }
}
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe("§56: local costs", () => {
  test("the derived charges equal the brief's table", () => {
    for (const which of Object.keys(PROGRAMS) as Which[]) {
      for (const policy of Object.keys(POLICIES) as Policy[]) {
        const m = model(SUPPLIED, policy, which);
        const [rows, charges, total] = COSTS[which][policy];
        assert.deepEqual([m.operandRows, m.occurrences, sum(m.occurrences)], [rows, charges, total], `${which} ${policy}`);
      }
    }
  });
  for (const [name, spend] of Object.entries(PATHS)) {
    for (const which of Object.keys(PROGRAMS) as Which[]) {
      for (const policy of Object.keys(POLICIES) as Policy[]) {
        const [rows, charges, total] = COSTS[which][policy];
        const o: Question = { which, policy };
        // Operands of each step: raw, four relations of eight, then kept.
        const operands = [9, 8, 8, 8, 8, rows - 41];
        test(`${name}, ${which}, ${policy}: fits at ${rows} rows and ${total} occurrences; one below either stops in shown`, () => {
          const full = spend(o, { operandRows: rows, occurrences: total });
          assert.deepEqual([full.ok, full.rows, full.visits], [true, rows, total]);
          if (full.charges !== null) assert.deepEqual(full.charges, charges);
          // The last visit is the zero literal of ne: every operand is charged and all arithmetic done,
          // but the last {id, offset} record (three type and three payload nodes) is never built.
          const below = spend(o, { occurrences: total - 1 });
          assert.deepEqual([below.ok, below.rows, below.visits, below.arithmetic, full.constructed - below.constructed], [false, rows, total - 1, full.arithmetic, 6]);
          // Compare two stops within shown, before the project sorts its output.
          // Only the preceding rows have finished ne, one comparison each.
          const start = spend(o, { occurrences: total - charges[5] });
          assert.deepEqual([start.ok, start.rows, below.comparisons - start.comparisons], [false, rows, operands[5]! - 1]);
          // One row below, shown's operands do not fit: everything before it ran and none of its rows did.
          const short = spend(o, { operandRows: rows - 1 });
          assert.deepEqual([short.ok, short.visits], [false, total - charges[5]]);
        });
        test(`${name}, ${which}, ${policy}: a limit at each step's end enters the next step; one below stays inside`, () => {
          for (let k = 0; k < 5; k += 1) {
            const end = sum(charges.slice(0, k + 1));
            const next = spend(o, { occurrences: end });
            assert.deepEqual([next.ok, next.visits, next.rows], [false, end, sum(operands.slice(0, k + 2))], `${STEPS[k]} complete`);
            const inside = spend(o, { occurrences: end - 1 });
            assert.deepEqual([inside.ok, inside.visits, inside.rows], [false, end - 1, sum(operands.slice(0, k + 1))], `${STEPS[k]} incomplete`);
          }
        });
        test(`${name}, ${which}, ${policy}: empty raw spends no row and no occurrence`, () => {
          const none = spend({ ...o, supplied: [] }, { operandRows: 0, occurrences: 0 });
          assert.deepEqual([none.ok, none.rows, none.visits], [true, 0, 0]);
        });
      }
    }
  }
});
