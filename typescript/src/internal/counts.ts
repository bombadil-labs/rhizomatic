export function exposeCounts<C extends object>(meter: { readonly prototype: object }, counters: C, read: (m: never) => C): void {
  for (const name of Object.keys(counters) as (keyof C)[]) {
    Object.defineProperty(meter.prototype, name, { configurable: true, get(this: never) { return read(this)[name]; } });
  }
}
