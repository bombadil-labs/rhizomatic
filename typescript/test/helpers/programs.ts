// Programs: lookup tables, graphs, checks, runs and limits, with refusals as text.

import assert from "node:assert/strict";
import type { ProgramLimits } from "../../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../../src/internal/sequence.ts";
import { LIMITS } from "../../src/internal/totals.ts";
import type { Observation } from "../../src/observation.ts";
import {
  checkProgram, ProgramWork, resolveProgram, runInstanceInstruction, type ObservedResult, type ProgramGraph, type ProgramPlan, type ProgramRun,
  type ResolveProgramResult, type RunProgramResult,
} from "../../src/program.ts";
import { ExecutionLimit } from "../../src/restricted.ts";
import { ar, hex, sha, tx, unhex } from "../hand.ts";
import type { Call } from "./columns.ts";

export type Outcome = RunProgramResult | ResolveProgramResult | { ok: true } | { ok: false; reason: string; site?: unknown };
export const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
/** A keyed table of pins: each lookup is logged and answers only what it lists. */
export interface Table {
  readonly entries: Map<string, readonly Uint8Array[]>;
  readonly log: string[];
  readonly lookup: (pin: Uint8Array) => readonly Uint8Array[];
}

/** Each item filed under its own SHA-256, plus any explicit [pin, items] pairs. */
export function table(items: readonly string[], extra: readonly (readonly [string, readonly string[]])[] = []): Table {
  const entries = new Map<string, Uint8Array[]>();
  const put = (pin: string, h: string) => {
    const list = entries.get(pin) ?? [];
    list.push(unhex(h));
    entries.set(pin, list);
  };
  for (const h of items) put(sha(h), h);
  for (const [pin, hs] of extra) for (const h of hs) put(pin, h);
  const log: string[] = [];
  return {
    entries,
    log,
    lookup: function (this: unknown, ...args: unknown[]) {
      if (this !== undefined || args.length !== 1) throw new Error("a lookup takes one pin and no receiver");
      const pin = hex(args[0] as Uint8Array);
      log.push(pin);
      return entries.get(pin) ?? [];
    },
  };
}

export const graphOf = (root: string, items: readonly string[], meter = new ProgramWork()): ProgramGraph => {
  const r = resolveProgram(unhex(sha(root)), table([root, ...items]).lookup, meter);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
export const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
export function lazyValue<T>(f: () => T): () => T {
  let v: T | undefined;
  return () => (v ??= f());
}
export const standalone = (h: string) => refusal(checkProgram(unhex(h)));
export const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
/** Both refusals: the standalone check and the resolved closure. */
export const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
export const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
export const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
export const TRUE_LITERAL = ar(tx("literal"), ar("00", "f5"));
export const FALSE_LITERAL = ar(tx("literal"), ar("00", "f4"));
export const seqLimits = (o: Partial<typeof LIMITS> & { useOctets?: number; uses?: number }): SequenceLimits => ({
  joint: { ...LIMITS, ...o },
  useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
  ...(o.uses === undefined ? {} : { uses: o.uses }),
});
export const op = (run: ProgramRun, k: number) => {
  const x = runInstanceInstruction(run, 0, k);
  assert.ok(x.executed, `instruction ${k} ran`);
  return x;
};
export const planOf = (h: string, meter?: ProgramWork): ProgramPlan => {
  const r = checkProgram(unhex(h), meter);
  assert.ok(r.ok, `checks: ${refusal(r)}`);
  return r.plan;
};
export const observed = (r: ObservedResult): Observation => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};

/** Lowered allowances of one run. */
export interface Limited { readonly program?: Partial<ProgramLimits>; readonly sequence?: Partial<Omit<SequenceLimits, "joint">> }

export interface Go {
  readonly graph?: ProgramGraph;
  readonly args?: readonly (readonly [string, string])[];
  readonly selection?: readonly string[];
  readonly assignments?: readonly unknown[];
  readonly restrictions?: readonly unknown[];
  readonly table?: (log: Call[]) => unknown[];
}
