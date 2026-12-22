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
