// A 3.25 sequence whose later keys become known one step at a time (docs/alg2/3-40-computed-reads.md).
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
import type { SequenceLimits } from "./sequence.ts";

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
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
) {
  requireProgramKey(key);
  const { names, stepper } = startSequence(key, at, columns, count, reserved, meter, label, limits);
  const sealStep = programStepSealer(key);
  const slot = Object.freeze(names.map((_, j) => j));
  const steps: SealedStep[] = [];
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  return {
    step(index: IndexName, keys: Value, known: boolean): SessionStep {
      const binding = bindKeys(index, keys, vw);
      if (binding === null) throw new Error("checked keys have an exact key schema of the index");
      const k = setSize(keys);
      if (!known) stepper.reserve(k * slot.length);
      const result = stepper.step({ mode: "strict", index, keys, binding, k, slot });
      if (result.outcome !== "passed") return { ok: false, reason: result.outcome };
      const step = sealStep({ mode: "strict", index, keys, names, uses: result.uses });
      steps.push(step);
      return { ok: true, step };
    },
    seal(): Sequence {
      if (label !== null || steps.length !== count) throw new Error("only a complete nonsymbolic run seals");
      return sealProgramSequence(key, Object.freeze({ entries: stepper.entries, steps: Object.freeze(steps) }));
    },
  };
}
