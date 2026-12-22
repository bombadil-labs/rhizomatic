// Slice 4.29 (docs/alg2/4-29-attribution.md), evidence 5: exact local work of vectors/alg2/replay.md §57 at 0,
// on execution and on a calculation of the received Basis. Each limit fits at the total and stops one
// short, with the last completed work shown. These are lowered internal limits, not shared figures.
//
// Derivations on paper:
// - One pass binds loc, writer, refs, t, rt, ct and crt, with refs used twice: 1 + 1 + 3 + 3 + 1 + 1 + 1 + 1 = 12
//   operand rows and, over one component, 12 uses. Reports runs one pass in 8 steps, Full two in 16.
// - Key pairs: 79 + 48 + 6 × 45 + 50 + 63 + 63 + 76 = 649. q: 127 + 94 + 3 × 89 + 3 × 90 + 98 + 111 + 111 + 124 = 1202.
//   Every use is charged at full size, so Full pays 1298 and 2404 although it has twelve entries.
// - Every operand is a root parameter. All uses are therefore known before the first step and a use limit
//   one short stops before any callback. Operand rows and q octets are charged as each step begins: they
//   stop before the last step, whose one key has one pin in Reports and one answer in Full.
// - Pins are asked once for each entry: 12. Each has three signed bodies: 36 lookups. The second pass adds
//   answers alone.
// - On calculation each use is one table lookup and each read one union. One short stops before the last
//   step's lookup: 11 or 23 lookups, and none or seven of the eight unions.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork } from "../src/calculation.ts";
import type { CalculationLimits } from "../src/internal/calculation.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { ProgramWork, type RunProgramResult } from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import {
  argsBy, ask, ATTRIBUTION, callsBy, entriesAt, itemsBy, SELECTIONS, storeAt, tableBy, type Call, type Selected,
} from "./attribution-fixture.ts";

const GRAPH = graphOf(ATTRIBUTION, []);
const BOTH = ["Reports", "Full"] as const;
/** §57's work at 0, from the paper above. */
const WORK: Record<Selected, { readonly steps: number; readonly uses: number; readonly q: number; readonly keys: number; readonly answers: number; readonly unions: number }> = {
  Reports: { steps: 8, uses: 12, q: 1202, keys: 649, answers: 0, unions: 0 },
  Full: { steps: 16, uses: 24, q: 2404, keys: 1298, answers: 12, unions: 8 },
};
interface Limited { readonly program?: Partial<ProgramLimits>; readonly sequence?: Partial<Omit<SequenceLimits, "joint">> }
function go(s: Selected, l: Limited = {}, log: Call[] = [], meter = new ProgramWork()): RunProgramResult {
  return runContextWith(GRAPH, argsBy(), SELECTIONS[s], 0n, tableBy(storeAt(0n), log), [["s", [0]]], [], () => true, meter,
    lowered({ ...PROGRAM_LIMITS, ...l.program }), { ...DEFAULT_SEQUENCE_LIMITS, ...l.sequence } as SequenceLimits) as RunProgramResult;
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

describe("exact work of Attribution at 0", () => {
  for (const s of BOTH) {
    const w = WORK[s];
    const full = s === "Full";
    test(`${s} on execution: ${w.steps} steps, ${w.uses} operand rows and uses, ${w.q} q octets; twelve pins and 36 lookups`, () => {
      const m = new ProgramWork();
      const log: Call[] = [];
      const r = go(s, {}, log, m);
      assert.ok(r.ok, refusal(r));
      const q = m.demands.sequence;
      assert.deepEqual([m.steps, m.operandRows, q.uses, q.probeUses, q.useOctets], [w.steps, w.uses, w.uses, 12, w.q]);
      assert.deepEqual([q.entries, q.pins, q.answers], [12, 12, w.answers]);
      assert.deepEqual(kinds(log), [12, 36, w.answers]);
    });
    test(`${s} on execution: each limit fits at its total and stops one short`, () => {
      const at = go(s, { program: { operandRows: w.uses }, sequence: { uses: w.uses, useOctets: w.q } });
      assert.ok(at.ok, refusal(at));
      const uses: Call[] = [];
      assert.throws(() => go(s, { sequence: { uses: w.uses - 1 } }, uses), ExecutionLimit);
      assert.deepEqual(uses, [], "reserved whole before any callback");
      const all = callsBy(ask(s, 0n));
      for (const l of [{ program: { operandRows: w.uses - 1 } }, { sequence: { useOctets: w.q - 1 } }] as Limited[]) {
        const log: Call[] = [];
        assert.throws(() => go(s, l, log), ExecutionLimit, JSON.stringify(l));
        // Everything before the last step, and nothing of it: its pin and three lookups, or its answer.
        assert.deepEqual(log, all.slice(0, full ? -1 : -4), JSON.stringify(l));
        assert.deepEqual(kinds(log), full ? [12, 36, 11] : [11, 33, 0]);
      }
    });
    test(`${s} on calculation: ${w.keys} key octets, ${w.uses} lookups and ${w.unions} unions; one short stops before the last use`, () => {
      const inputs = inputsOf(itemsBy(ask(s, 0n)).basis, GRAPH);
      const m = new CalculationWork();
      assert.ok(calculateLowered(inputs, {}, m).ok);
      // The meter counts a probe step among its reads.
      assert.deepEqual([m.keyOctets, m.lookups, m.reserved, m.operandRows, m.unions, m.probeSteps, m.probeUses, m.reads], [w.keys, w.uses, w.uses, w.uses, w.unions, 8, 12, w.steps]);
      assert.ok(calculateLowered(inputs, { uses: w.uses, keyOctets: w.keys, operandRows: w.uses }).ok);
      for (const l of [{ uses: w.uses - 1 }, { keyOctets: w.keys - 1 }, { operandRows: w.uses - 1 }] as Partial<CalculationLimits>[]) {
        const k = new CalculationWork();
        assert.throws(() => calculateLowered(inputs, l, k), ExecutionLimit, JSON.stringify(l));
        assert.deepEqual([k.lookups, k.unions], full ? [23, 7] : [11, 0], JSON.stringify(l));
      }
    });
  }
});
