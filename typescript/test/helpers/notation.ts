// Type and program bytes from the printed notation.

import assert from "node:assert/strict";
import { checkProgram, ProgramWork, type ProgramPlan, type ProgramRun, type RunProgramResult } from "../../src/program.ts";
import type { ValueType } from "../../src/value.ts";
import { ar, hd, tx, unhex } from "../hand.ts";

export const CODES: Record<string, number> = { bool: 0, number: 1, text: 2, bytes: 3, time: 4, entity: 5, ref: 6, key: 7, external: 8, occurrence: 9, target: 10 };
export const ty = (t: ValueType): string => {
  switch (t.kind) {
    case "option": return ar(hd(0, 11), ty(t.of));
    case "list": return ar(hd(0, 12), ty(t.of));
    case "set": return ar(hd(0, 13), ty(t.of));
    case "record":
      return ar(hd(0, 14), ar(...t.fields.slice().sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([n, f]) => ar(tx(n), ty(f)))));
    case "tuple": return ar(hd(0, 15), ar(...t.items.map(ty)));
    default: return hd(0, CODES[t.kind]!);
  }
};
export type S = string | number | boolean | { readonly h: string } | readonly S[];

export interface Spec {
  readonly params?: readonly (readonly [string, "value" | "relation", ValueType])[];
  readonly slots?: readonly string[];
  readonly imports?: readonly S[];
  readonly ins: readonly (readonly [string, S])[];
  readonly outs: readonly (readonly [string, ValueType, S])[];
}
export const cb = (x: S): string =>
  typeof x === "string" ? tx(x)
    : typeof x === "number" ? hd(0, x)
      : typeof x === "boolean" ? (x ? "f5" : "f4")
        : Array.isArray(x) ? ar(...(x as readonly S[]).map(cb))
          : (x as { h: string }).h;
// Checking and running.
export type Outcome = { ok: true } | { ok: false; reason: string; site?: unknown };
export const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
export const plan = (h: string, meter?: ProgramWork): ProgramPlan => {
  const r = checkProgram(unhex(h), meter);
  assert.ok(r.ok, `checks: ${refusal(r)}`);
  return r.plan;
};
export const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `runs: ${refusal(r)}`);
  return r.run;
};
export const H = (t: ValueType): S => ({ h: ty(t) });
export const prog = (p: Spec): string => cb(["rhizomatic.program", 2, "preview.1",
  (p.params ?? []).map(([n, k, t]) => [n, k, H(t)]), (p.slots ?? []).map((n) => [n, "indexed"]), p.imports ?? [],
  p.ins.map(([n, o]) => [n, o]), p.outs.map(([l, t, o]) => [l, H(t), o])]);
