// The keys that let one internal module use a guarded entry of another. Each key is only for the
// caller that its guard names. This module imports nothing, so a guard joins no import cycle.
// The runs and the calculation they guard: spec/alg2/09-programs.md and 14-basis.md.

// Only execute can start a continuing comparison or seal its results. The modules that
// check this key call the guard only at run time, never during module initialization.
export const programKey = Symbol("program execution");
export function requireProgramKey(key: unknown): void {
  if (key !== programKey) throw new TypeError("only program execution can use a continuing sequence");
}

export const argumentKey = Symbol("call argument inspection");
/** Whether key is the key of ./program/run-fields.ts for prepareArgumentItems of ../value.ts. */
export function isProgramArgumentKey(key: unknown): boolean {
  return key === argumentKey;
}

export const calculationKey = Symbol("basis calculation");
export function requireCalculationKey(key: unknown): void {
  if (key !== calculationKey) throw new TypeError("only the Basis calculation can use this entry");
}

// Only the recorder of ./calls.ts can obtain the root writer and continue into a child. As with
// programKey, the two helpers check this key only at run time.
export const callsKey = Symbol("calls");
export function requireCallsKey(key: unknown): void {
  if (key !== callsKey) throw new TypeError("only the call recorder can continue an authorized root");
}

export const listedKey = Symbol("listed coverage");
/** Only ./listed.ts may take decided coverage states out of the 3.20 comparison. */
export function requireListedKey(key: unknown): void {
  if (key !== listedKey) throw new TypeError("only the listed coverage check reads decided states");
}

export const sharedKey = Symbol("shared reads and corrections");
export function requireSharedKey(key: unknown): void {
  if (key !== sharedKey) throw new TypeError("only a run of supplied reads and corrections can use this step");
}

// Only ./inputs.ts opens the checked bodies of a graph (./program.ts, graphBodies); it hands them
// on with a description to the Basis calculation alone (inputsStateFor, ./calculation.ts).
export const inputsKey = Symbol("basis inputs");
export function requireInputsKey(key: unknown): void {
  if (key !== inputsKey) throw new TypeError("only the Basis input check reads a graph's checked bodies");
}
