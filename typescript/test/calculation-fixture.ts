import assert from "node:assert/strict";
import type { BasisItem } from "../src/basis.ts";
import { calculateBasis, type BasisCalculation, type CalculateBasis } from "../src/calculation.ts";
import { calculateWith, loweredCalculation, CALCULATION_LIMITS, type CalculationLimits } from "../src/internal/calculation.ts";
import { checkBasisInputs, type BasisInputs } from "../src/inputs.ts";
import type { ProgramGraph } from "../src/program.ts";
import { produce as runProducer, type Inputs } from "./produce-fixture.ts";
import { fresh } from "./inputs-fixture.ts";
export { concatenation } from "./helpers/cbor.ts";

export { fresh };

export function inputsOf(item: string | BasisItem, graph: ProgramGraph): BasisInputs {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph);
  assert.ok(r.ok, "the prerequisites hold");
  return r.inputs;
}

export function stage(item: string | BasisItem, graph: ProgramGraph): "inputs" | "fail" | "pass" {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph);
  if (!r.ok) return "inputs";
  return calculateBasis(r.inputs).ok ? "pass" : "fail";
}

/** A successful calculation, asserted. */
export function calculated(item: string | BasisItem | BasisInputs, graph: ProgramGraph | null): BasisCalculation {
  const inputs = graph === null ? (item as BasisInputs) : inputsOf(item as string | BasisItem, graph);
  const r = calculateBasis(inputs);
  assert.ok(r.ok, "the calculation passes");
  return r.calculation;
}

/** The calculation under private lower limits: every unnamed limit stays at its default. */
export function calculateLowered(inputs: BasisInputs, lower: Partial<CalculationLimits>): CalculateBasis {
  return calculateWith(inputs, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));
}

/** Keep the guard on the callbacks themselves, including any copy taken during execution. */
export function produce(o: Inputs) {
  let closed = false;
  const p = runProducer({
    ...o,
    table: (log) => o.table(log).map((column) => {
      const fields = { ...column as Record<string, unknown> };
      for (const name of ["pins", "lookup", "answer"]) {
        const route = fields[name];
        assert.ok(typeof route === "function");
        fields[name] = function (this: unknown, ...args: unknown[]) {
          if (closed) throw new Error("a calculated read reached the producer's " + name);
          return Reflect.apply(route, this, args);
        };
      }
      return fields;
    }),
  });
  closed = true;
  return p;
}
/** The calculation of a Basis item under lowered limits. */
export const calc = (basis: string, graph: ProgramGraph, lower: Partial<CalculationLimits> = {}) =>
  calculateLowered(inputsOf(basis, graph), lower);
