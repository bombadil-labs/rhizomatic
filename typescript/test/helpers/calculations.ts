// Calculations: the trace of uses and a hand decision over the windows.

import {
  calculationEndpointUse, calculationIncomingUse, calculationSourceUse, calculationUse, calculationUseKind, calculationUses,
  type BasisCalculation,
} from "../../src/calculation.ts";

/** Every use's kind and table position, in global use order. */
export function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry
      : kind === "endpoint" ? calculationEndpointUse(c, u).entry : calculationSourceUse(c, u).entry;
    return [kind, entry];
  });
}

/** By hand, the 4.11 decision of inputs-grids §14, repeated: catalog (A, M), A at 41 and M at 4d, both at 01. */
export function windowPasses(original: boolean, m: number, c: number, k: number): boolean {
  if (original) return m === 0 && c === 0 && k === 0;
  const scope = { A: { src: "41", b: "01" }, M: { src: "4d", b: "01" } } as const;
  const maps = m === 0 ? (["A", "M"] as const) : m === 1 ? (["A"] as const) : (["M"] as const);
  const ds: { src: string; b: string }[] = [];
  if (c > 0) ds.push({ src: scope[c === 1 ? "A" : "M"].src, b: "03" });
  if (k > 0) {
    const pos = k <= 3 ? 0 : 1;
    const b = ["03", "04", "01"][(k - 1) % 3]!;
    if (pos >= maps.length) return false;
    const from = scope[maps[pos]!];
    if (b === from.b) return false;
    ds.push({ src: from.src, b });
  }
  if (ds.length === 0) return false;
  return ds.every((x) => x.src === ds[0]!.src && x.b === ds[0]!.b);
}
