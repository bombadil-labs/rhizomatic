// A 3.25 sequence whose later keys become known one step at a time (docs/alg2/3-40-computed-reads.md),
// each step over its own slot of table columns (docs/alg2/3-42-slots.md).
// Only ./program.ts runs one. The fixed sequence of ../sequence.ts and this session share the same
// stepper (./decisions.ts) and the same step sealing, so one comparison, one question index, one
// set of joint totals and one use and octet allowance continue across every step of a call.

import { programStepSealer, type SealedStep } from "../demands.ts";
import { bindKeys, type IndexName } from "../request.ts";
import { sealProgramSequence, type Sequence } from "../sequence.ts";
import { setSize, type Value } from "../value.ts";
import { startSequence } from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { requireProgramKey } from "./program.ts";
import { ResponseWork } from "./response.ts";
import type { CheckedColumns, SequenceLimits } from "./sequence.ts";

type SessionStep =
  | { readonly ok: true; readonly step: SealedStep }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

/**
 * Only the program runner has the key. It keeps this closure local, so the caller can never
 * supply a stepper, observe a partial sequence or continue after a refusal or exception.
 */
export function beginSequence(
  key: unknown,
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
  requireProgramKey(key);
  const { names, stepper } = startSequence(key, at, columns, count, widths, answering, reserved, meter, label, limits, checked);
  const sealStep = programStepSealer(key);
  const steps: SealedStep[] = [];
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  return {
    /** The table's column names, in table order. */
    names,
    /**
     * One strict step over a slot: its flattened global column positions in slot order. Uses on
     * keys not known at the start are reserved here, before the first callback of this step.
     */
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
      return sealProgramSequence(key, Object.freeze({ entries: stepper.entries, steps: Object.freeze(steps) }));
    },
  };
}
