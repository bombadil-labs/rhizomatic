/**
 * Gives a meter class one read-only getter for each counter of its private record. A caller can
 * read a count and never write one: only the module that owns the class holds the record. The class
 * declares the same names with an interface, so each counter is written once, where it is documented.
 */
export function exposeCounts<C extends object>(meter: { readonly prototype: object }, counters: C, read: (m: never) => C): void {
  for (const name of Object.keys(counters) as (keyof C)[]) {
    Object.defineProperty(meter.prototype, name, { configurable: true, get(this: never) { return read(this)[name]; } });
  }
}
