// Shared validation of plain caller values.
export function position(x: unknown, length: number, whole = "sequence"): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`a position is within the ${whole}`);
  return x;
}

/** The same check where one call takes several positions, so that the error names the wrong one. */
export function namedPosition(x: unknown, length: number, what: string, whole = "run"): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the ${whole}`);
  return x;
}

export function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}
