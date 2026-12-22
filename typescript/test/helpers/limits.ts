// Limits: lowered allowances for a run or a calculation.

import { CalculationWork } from "../../src/calculation.ts";
import { calculateWith, CALCULATION_LIMITS, loweredCalculation, type CalculationLimits } from "../../src/internal/calculation.ts";
import type { ProgramLimits } from "../../src/internal/program.ts";
import type { SequenceLimits } from "../../src/internal/sequence.ts";
import type { ProgramGraph } from "../../src/program.ts";
import { encodeValuePair, readEmbeddedPair, ValueWork, type Value } from "../../src/value.ts";
import { inputsOf } from "../calculation-fixture.ts";
import type { Call } from "./columns.ts";

export interface Limited { readonly program?: Partial<ProgramLimits>; readonly sequence?: Partial<Omit<SequenceLimits, "joint">> }

export interface Go {
  readonly graph?: ProgramGraph;
  readonly args?: readonly (readonly [string, string])[];
  readonly selection?: readonly string[];
  readonly assignments?: readonly unknown[];
  readonly restrictions?: readonly unknown[];
  readonly table?: (log: Call[]) => unknown[];
}
export const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}, meter = new CalculationWork()) =>
  calculateWith(inputsOf(basis, graph), meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));
/** The expanded nodes of one checked Value, by the strict pair reader. */
export const nodesOf = (v: Value) => readEmbeddedPair(encodeValuePair(v).bytes, 0, new ValueWork())!.nodes;
