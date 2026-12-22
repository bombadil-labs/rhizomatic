import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import type { ProgramGraph } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { argsOf, itemsBy, model, POLICIES, PROGRAMS, SUPPLIED, type Policy, type Question, type Which } from "./tolerance-fixture.ts";

const COSTS = {
  original: { Inclusive: [45, [36, 32, 136, 224, 125, 28], 581], Strict: [42, [36, 32, 136, 224, 120, 7], 555] },
  // The Set edit spends 13 instead of 4 visits per row at opened: 104, or 72 more.
  edit: { Inclusive: [45, [36, 104, 136, 224, 125, 28], 653], Strict: [42, [36, 104, 136, 224, 120, 7], 627] },
} as const;
const GRAPHS = {} as Record<Which, ProgramGraph>;
const graph = (which: Which) => (GRAPHS[which] ??= graphOf(PROGRAMS[which], []));
interface Limits { readonly operandRows?: number; readonly occurrences?: number }

/** One execution, or one calculation of the hand-built Basis, under private limits. */
const PATHS: Record<string, (o: Question, limits: Limits) => boolean> = {
  execution: (o, limits) => fits(() => {
    const r = runContextWith(graph(o.which ?? "original"), argsOf(o), ["within", "differences"], null, [], [], [], () => true, lowered({ ...PROGRAM_LIMITS, ...limits }));
    assert.ok(r.ok, refusal(r));
  }),
  calculation: (o, limits) => {
    const inputs = inputsOf(itemsBy(o).basis, graph(o.which ?? "original"));
    return fits(() => assert.ok(calculateLowered(inputs, limits).ok));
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
        test(`${name}, ${which}, ${policy}: fits at ${rows} rows and ${total} occurrences; one below either stops`, () => {
          assert.equal(spend(o, { operandRows: rows, occurrences: total }), true);
          assert.equal(spend(o, { occurrences: total - 1 }), false);
          assert.equal(spend(o, { occurrences: total - charges[5] }), false);
          assert.equal(spend(o, { operandRows: rows - 1 }), false);
        });
        test(`${name}, ${which}, ${policy}: empty raw fits at zero rows and zero occurrences`, () => {
          assert.equal(spend({ ...o, supplied: [] }, { operandRows: 0, occurrences: 0 }), true);
        });
      }
    }
  }
});
