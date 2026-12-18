// The one key of the Basis calculation (docs/alg2/4-12-calculation.md). It has no imports, so the
// lowest modules can check it without an import cycle. ./calculation.ts claims it once, while it
// is evaluated; any later claim throws, so a second holder cannot exist unnoticed. ../value.ts
// requires it for the sparse root evaluator and ./inputs.ts for the checked bodies of a
// description.

const key = Symbol("basis calculation");
let claimed = false;

/** Hands the key to its one holder. A second claim throws TypeError. */
export function claimCalculationKey(): symbol {
  if (claimed) throw new TypeError("the calculation key has one holder");
  claimed = true;
  return key;
}

export function requireCalculationKey(k: unknown): void {
  if (k !== key || !claimed) throw new TypeError("only the Basis calculation can use this entry");
}
