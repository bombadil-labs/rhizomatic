// Step-by-step read session for program execution across per-step slots.

import { bindKeys, type IndexName } from "../request.ts";
import { setSize, type Value } from "../value.ts";
import { type SealedStep, stepSealer } from "./comparison.ts";
import { startSequence } from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork } from "./response.ts";
import { type CheckedColumns, sealSequence, type Sequence, type SequenceLimits } from "./sequence.ts";

type SessionStep =
  | { readonly ok: true; readonly step: SealedStep }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

export function beginSequence(
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
  checked: CheckedColumns | null = null,
) {
  const { names, stepper } = startSequence(at, columns, count, widths, answering, reserved, meter, label, limits, checked);
  const sealStep = stepSealer();
  const steps: SealedStep[] = [];
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  return {
    /** The table's column names, in table order. */
    names,
    step(index: IndexName, keys: Value, known: boolean, slot: readonly number[]): SessionStep {
      const binding = bindKeys(index, keys, vw);
      if (binding === null) throw new Error("checked keys have an exact key schema of the index");
      const k = setSize(keys);
      if (!known) stepper.reserve(k * slot.length);
      const result = stepper.step({ mode: "strict", index, keys, binding, k, slot });
      if (result.outcome !== "passed") return { ok: false, reason: result.outcome };
      const step = sealStep({ mode: "strict", index, keys, names: Object.freeze(slot.map((c) => names[c]!)), uses: result.uses });
      steps.push(step);
      return { ok: true, step };
    },
    seal(): Sequence {
      if (label !== null || steps.length !== count) throw new Error("only a complete nonsymbolic run seals");
      return sealSequence(Object.freeze({ entries: stepper.entries, steps: Object.freeze(steps) }));
    },
  };
}
