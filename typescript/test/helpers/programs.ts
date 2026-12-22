// Program checks and runs, with refusals as text.

import assert from "node:assert/strict";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../../src/internal/sequence.ts";
import { LIMITS } from "../../src/internal/totals.ts";
import {
  checkProgram, resolveProgram, runInstanceInstruction, type ProgramPlan, type ProgramRun, type RunProgramResult,
} from "../../src/program.ts";
import { ExecutionLimit } from "../../src/restricted.ts";
import { table } from "../calls-fixture.ts";
import { sha, unhex } from "../hand.ts";
import { X } from "../policy-fixture.ts";
import { refusal } from "../restrictions-helpers.ts";

export const standalone = (h: string) => refusal(checkProgram(unhex(h)));
export const closure = (h: string, items: readonly string[] = []) => refusal(resolveProgram(unhex(sha(h)), table([h, ...items]).lookup));
/** Both refusals: the standalone check and the resolved closure. */
export const both = (h: string, items: readonly string[] = []) => {
  const s = standalone(h);
  assert.equal(closure(h, items), s, "the closure agrees with the standalone check");
  return s;
};
export const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r)}`);
export const planOf = (h: string): ProgramPlan => {
  const c = checkProgram(unhex(h));
  assert.ok(c.ok, "the hand program checks");
  return c.plan;
};
export const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
export const TRUE = X.literal("00", "f5");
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
export const FALSE = X.literal("00", "f4");
