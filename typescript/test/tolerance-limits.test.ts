import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { runProgramContext } from "../src/internal/program.ts";
import { type ProgramGraph } from "../src/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { argsOf, itemsBy, POLICIES, PROGRAMS, type Policy, type Question, type Which } from "./tolerance-fixture.ts";

const GRAPHS = {} as Record<Which, ProgramGraph>;
const graph = (which: Which) => (GRAPHS[which] ??= graphOf(PROGRAMS[which], []));

/** One execution, or one calculation of the hand-built Basis, under public limits. */
const PATHS: Record<string, (o: Question, limits?: Limits) => boolean> = {
  execution: (o, limits) => fits(() => {
    const r = runProgramContext(graph(o.which ?? "original"), argsOf(o), ["within", "differences"], null, [], [], [], () => true, limits);
    assert.ok(r.ok, refusal(r));
  }),
  calculation: (o, limits) => {
    const inputs = inputsOf(itemsBy(o).basis, graph(o.which ?? "original"));
    return fits(() => assert.ok(calculateLowered(inputs, limits ?? {}).ok));
  },
};
/** True when f finishes and false when it stops at a limit; anything else throws. */
function fits(f: () => void): boolean {
  try {
    f();
    return true;
  } catch (error) {
    if (error instanceof ExecutionLimit) return false;
    throw error;
  }
}

describe("§56: execution and calculation limits", () => {
  for (const [name, spend] of Object.entries(PATHS)) {
    for (const which of Object.keys(PROGRAMS) as Which[]) {
      for (const policy of Object.keys(POLICIES) as Policy[]) {
        const o: Question = { which, policy };
        test(`${name}, ${which}, ${policy}: defaults pass and lowered steps stop`, () => {
          assert.equal(spend(o), true);
          assert.equal(spend(o, { steps: 50 }), false);
          assert.equal(spend({ ...o, supplied: [] }), true);
        });
      }
    }
  }
});
