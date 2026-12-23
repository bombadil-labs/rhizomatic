// Public inspection of an observed run's level and designated candidates: spec/alg2/09-programs.md.

import type { Value } from "../../value.ts";
import { type ObservedState, openRun, type OperandLink, type ProgramRun, type RunState } from "./state.ts";
import { copyLink, position } from "./plan-fields.ts";

function observedOfRun(run: ProgramRun): { r: RunState; o: ObservedState } {
  const r = openRun(run);
  return { r, o: r.observed };
}

/** An observed run's requested level and both selections by label in root declaration order, fresh copies. */
export function runObserved(run: ProgramRun): { readonly level: "answer" | "candidates"; readonly answer: string[]; readonly candidates: string[] } {
  const { r, o } = observedOfRun(run);
  const outputs = r.instances[0]!.state.outputs;
  return { level: o.level, answer: o.answer.map((k) => outputs[k]!.name), candidates: o.candidates.map((k) => outputs[k]!.name) };
}

export function runCandidate(run: ProgramRun, i: number): { readonly label: string; readonly output: number; readonly operand: OperandLink; readonly value: Value } {
  const { r, o } = observedOfRun(run);
  const k = position(i, o.candidates.length, "a candidate position");
  const output = o.candidates[k]!;
  const decl = r.instances[0]!.state.outputs[output]!;
  return { label: decl.name, output, operand: copyLink(decl.operand), value: o.values[k]! };
}
