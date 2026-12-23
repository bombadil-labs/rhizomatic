// Calculations: the trace of uses and a hand decision over the windows.

import assert from "node:assert/strict";
import type {
  BasisCalculation, CalculationDiscovery, CalculationInstruction, CalculationSite, CalculationUse,
} from "../../src/replay.ts";

/** Every use's kind and table position, in global use order. */
export function trace(c: BasisCalculation): [string, number][] {
  return c.uses.map((u) => [u.kind, u.entry]);
}

export function useOf<K extends Exclude<CalculationUse["kind"], "discovery">>(
  u: CalculationUse | undefined, kind: K,
): Extract<CalculationUse, { readonly kind: K }> {
  assert.ok(u !== undefined && u.kind === kind, `expected ${kind} use, got ${u?.kind}`);
  return u as Extract<CalculationUse, { readonly kind: K }>;
}

export function wholeUseOf(u: CalculationUse | undefined): Extract<CalculationUse, { readonly kind: "discovery"; readonly mode: "whole" }> {
  assert.ok(u !== undefined && u.kind === "discovery" && u.mode === "whole", `expected whole discovery use`);
  return u;
}

export function partsUseOf(u: CalculationUse | undefined): Extract<CalculationUse, { readonly kind: "discovery"; readonly mode: "whole-and-parts" }> {
  assert.ok(u !== undefined && u.kind === "discovery" && u.mode === "whole-and-parts", `expected parts discovery use`);
  return u;
}

export function discoveryOf<M extends CalculationDiscovery["mode"]>(
  d: CalculationDiscovery | undefined, mode: M,
): Extract<CalculationDiscovery, { readonly mode: M }> {
  assert.ok(d !== undefined && d.mode === mode, `expected ${mode} discovery`);
  return d as Extract<CalculationDiscovery, { readonly mode: M }>;
}

export function siteOf<K extends CalculationSite["kind"]>(
  s: CalculationSite | undefined, kind: K,
): Extract<CalculationSite, { readonly kind: K }> {
  assert.ok(s !== undefined && s.kind === kind, `expected ${kind} site, got ${s?.kind}`);
  return s as Extract<CalculationSite, { readonly kind: K }>;
}

export function callOf(
  ins: CalculationInstruction | undefined,
): Extract<CalculationInstruction, { readonly executed: true; readonly operation: "call" }> {
  assert.ok(ins !== undefined && ins.executed && ins.operation === "call", "expected executed call instruction");
  return ins;
}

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
