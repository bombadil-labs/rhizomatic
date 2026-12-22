// Local limits for program checking, resolution and execution: spec/alg2/09-programs.md §6.
export interface ProgramLimits {
  readonly octets: number;
  readonly items: number;
  readonly parameters: number;
  readonly instructions: number;
  readonly outputs: number;
  readonly reads: number;
  readonly arguments: number;
  readonly selection: number;
  readonly candidates: number;
  readonly imports: number;
  readonly lookups: number;
  readonly views: number;
  readonly supplied: number;
  readonly framed: number;
  readonly instances: number;
  readonly occurrences: number;
  readonly operandRows: number;
  readonly slots: number;
  readonly assignments: number;
  readonly members: number;
  readonly depth: number;
  readonly restrictions: number;
  readonly pathOrdinals: number;
  readonly retained: number;
  readonly trustOctets: number;
  readonly comparisonOctets: number;
  readonly resultNodes: number;
}

export const PROGRAM_LIMITS: ProgramLimits = Object.freeze({
  octets: 16_777_216,
  items: 65_536,
  parameters: 64,
  instructions: 64,
  outputs: 64,
  reads: 16,
  arguments: 128,
  selection: 128,
  candidates: 128,
  imports: 64,
  lookups: 256,
  views: 256,
  supplied: 16_777_216,
  framed: 65_536,
  instances: 256,
  occurrences: 67_108_864,
  operandRows: 8_388_608,
  slots: 64,
  assignments: 128,
  members: 1_024,
  depth: 128,
  restrictions: 1_024,
  pathOrdinals: 16_384,
  retained: 16_384,
  trustOctets: 1_048_576,
  comparisonOctets: 67_108_864,
  resultNodes: 4_194_304,
});

/** Each supplied limit is a nonnegative integer no greater than the default. */
export function lowered(limits: unknown): ProgramLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(PROGRAM_LIMITS) as (keyof ProgramLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PROGRAM_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as ProgramLimits);
}
