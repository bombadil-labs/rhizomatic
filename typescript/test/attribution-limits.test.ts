import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import {
  argsBy, ask, ATTRIBUTION, callsBy, entriesAt, itemsBy, SELECTIONS, storeAt, tableBy, type Call, type Selected,
} from "./attribution-fixture.ts";

const GRAPH = graphOf(ATTRIBUTION, []);
const BOTH = ["Reports", "Full"] as const;
const WORK: Record<Selected, { readonly uses: number; readonly q: number; readonly keys: number; readonly answers: number }> = {
  Reports: { uses: 12, q: 1202, keys: 649, answers: 0 },
  Full: { uses: 24, q: 2404, keys: 1298, answers: 12 },
};
function go(s: Selected, limits?: Limits, log: Call[] = []): RunProgramResult {
  return runProgramContext(GRAPH, argsBy(), SELECTIONS[s], 0n, tableBy(storeAt(0n), log), [["s", [0]]], [], () => true, limits);
}
const kinds = (log: readonly Call[]) => (["pins", "lookup", "answer"] as const).map((k) => log.filter((c) => c.kind === k).length);
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

test("the paper figures follow from the twelve derived questions", () => {
  const es = entriesAt(0n);
  for (const s of BOTH) {
    const passes = s === "Full" ? 2 : 1;
    assert.deepEqual([passes * 12, passes * sum(es.map((e) => e.q.length / 2)), passes * sum(es.map((e) => e.keyPair.length / 2))], [WORK[s].uses, WORK[s].q, WORK[s].keys]);
    assert.deepEqual(kinds(callsBy(ask(s, 0n))), [12, 36, WORK[s].answers]);
  }
});

describe("limits of Attribution at 0", () => {
  for (const s of BOTH) {
    const w = WORK[s];
    test(`${s} on execution: defaults pass and lowered limits stop`, () => {
      const log: Call[] = [];
      const r = go(s, undefined, log);
      assert.ok(r.ok, refusal(r));
      assert.deepEqual(kinds(log), [12, 36, w.answers]);
      const uses: Call[] = [];
      assert.throws(() => go(s, { keyColumns: w.uses - 1 }, uses), ExecutionLimit);
      assert.deepEqual(uses, [], "reserved whole before any callback");
      assert.throws(() => go(s, { outputOctets: w.q - 1 }), ExecutionLimit);
      assert.throws(() => go(s, { steps: 5 }), ExecutionLimit);
    });
    test(`${s} on calculation: defaults pass and lowered limits stop`, () => {
      const inputs = inputsOf(itemsBy(ask(s, 0n)).basis, GRAPH);
      assert.ok(calculateLowered(inputs, {}).ok);
      for (const l of [{ keyColumns: w.uses - 1 }, { outputOctets: w.keys - 1 }, { steps: 5 }] as Limits[]) {
        assert.throws(() => calculateLowered(inputs, l), ExecutionLimit, JSON.stringify(l));
      }
    });
  }
});
