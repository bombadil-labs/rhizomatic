// Hand fixtures for slice 4.12 (docs/alg2/4-12-calculation.md): claims assembled by the hand
// encoder of ./basis-fixture.ts, the full local pipeline (4.9 decode at the claim's own digest,
// 4.11 prerequisites against an independently resolved graph, then the calculation) and small
// helpers. Every expected decision in the tests is derived from the text of the cases and a hand
// model before the witness runs; nothing here derives an expectation from the witness.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { BasisItem } from "../src/basis.ts";
import { calculateBasis, CalculationWork, type BasisCalculation, type CalculateBasis } from "../src/calculation.ts";
import { calculateWith, loweredCalculation, CALCULATION_LIMITS, type CalculationLimits } from "../src/internal/calculation.ts";
import { checkBasisInputs, InputsWork, type BasisInputs } from "../src/inputs.ts";
import type { ProgramGraph } from "../src/program.ts";
import { produce as runProducer, type Inputs } from "./produce-fixture.ts";
import { fresh } from "./inputs-fixture.ts";

export { fresh };

/** Concatenate whole items without separators: octets and SHA-256. */
export function concatenation(items: readonly string[]): readonly [number, string] {
  const h = createHash("sha256");
  let octets = 0;
  for (const x of items) {
    const b = Buffer.from(x, "hex");
    octets += b.length;
    h.update(b);
  }
  return [octets, h.digest("hex")];
}

/** The 4.11 description of a claim, asserted. */
export function inputsOf(item: string | BasisItem, graph: ProgramGraph, meter: InputsWork = new InputsWork()): BasisInputs {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph, meter);
  assert.ok(r.ok, "the prerequisites hold");
  return r.inputs;
}

/** Where the local pipeline stops: "inputs" at 4.11, "fail" at the calculation, or "pass". */
export function stage(item: string | BasisItem, graph: ProgramGraph, meter: CalculationWork = new CalculationWork()): "inputs" | "fail" | "pass" {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph);
  if (!r.ok) return "inputs";
  return calculateBasis(r.inputs, meter).ok ? "pass" : "fail";
}

/** A successful calculation, asserted. */
export function calculated(item: string | BasisItem | BasisInputs, graph: ProgramGraph | null, meter: CalculationWork = new CalculationWork()): BasisCalculation {
  const inputs = graph === null ? (item as BasisInputs) : inputsOf(item as string | BasisItem, graph);
  const r = calculateBasis(inputs, meter);
  assert.ok(r.ok, "the calculation passes");
  return r.calculation;
}

/** The calculation under private lower limits: every unnamed limit stays at its default. */
export function calculateLowered(inputs: BasisInputs, lower: Partial<CalculationLimits>, meter: CalculationWork = new CalculationWork()): CalculateBasis {
  return calculateWith(inputs, meter, loweredCalculation({ ...CALCULATION_LIMITS, ...lower }));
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
