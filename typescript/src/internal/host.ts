// Checks of plain values from a caller, shared by the modules that take them.

/** A zero-based position, checked against the length of what it indexes. */
export function position(x: unknown, length: number, whole = "sequence"): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`a position is within the ${whole}`);
  return x;
}

/** The same check where one call takes several positions, so that the error names the wrong one. */
export function namedPosition(x: unknown, length: number, what: string, whole = "run"): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the ${whole}`);
  return x;
}

/** A proxy around an array can report a length that no actual array could have. */
export function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

/**
 * A frozen copy of supplied limits, each read once, in the order of the defaults, and no greater
 * than its default: a caller can make this witness stop earlier, never later.
 */
export function lowerLimits<T extends object>(defaults: T, limits: unknown, what = "a private limit"): T {
  if (limits === defaults) return defaults;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const [k, max] of Object.entries(defaults) as [string, number][]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > max) throw new TypeError(`${what} can only be lowered`);
    out[k] = n;
  }
  return Object.freeze(out) as T;
}
