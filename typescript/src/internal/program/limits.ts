// The local ceilings of one program check, resolution or run: a private execution policy
// (spec/alg2/09-programs.md §6).

// ---------------------------------------------------------------------------------------------
// Limits

/** The local ceilings of one check, resolution or run, inclusive. A private execution policy, not a wire rule. */
export interface ProgramLimits {
  /** Program octets, checked on the real extent before copying. */
  readonly octets: number;
  /** Framed items of one body, checked before the syntax tree is built. */
  readonly items: number;
  /** Parameters of a body, and of an expected interface. */
  readonly parameters: number;
  readonly instructions: number;
  /** Outputs of a body, and ports of an expected interface. */
  readonly outputs: number;
  /** Read declarations, unused ones included. */
  readonly reads: number;
  /** Argument entries and selected labels of one run, each. */
  readonly arguments: number;
  readonly selection: number;
  /** Candidate designation entries of one observed run (docs/alg2/4-1-observed-outputs.md), apart from the selection. */
  readonly candidates: number;
  /** Import declarations of one body. */
  readonly imports: number;
  /** Distinct pins looked up by one resolution, the root included. */
  readonly lookups: number;
  /** Candidate views returned to one resolution, summed over its lookups. */
  readonly views: number;
  /** Supplied octets copied by one resolution, every candidate copy counted. */
  readonly supplied: number;
  /** Framed program items summed over the distinct matching bodies of one resolution. */
  readonly framed: number;
  /** Declared call instances of one run, the root and unused call sites included. */
  readonly instances: number;
  /** Executed expression occurrences of one run, over every instance, value arguments included. */
  readonly occurrences: number;
  /** Operand rows of one run: every relation operand position of every marked instruction. */
  readonly operandRows: number;
  /** Slot declarations of a body, and of an expected interface. */
  readonly slots: number;
  /** Named root assignments of one run. */
  readonly assignments: number;
  /** Raw members of every union array of one run, each nested array one member of its parent, counted per appearance. */
  readonly members: number;
  /** Nesting levels of one union, the root array at level one. */
  readonly depth: number;
  /** Restriction entries of one context run (docs/alg2/3-43-restrictions.md). */
  readonly restrictions: number;
  /** Call ordinals summed over the paths of the supplied restrictions. */
  readonly pathOrdinals: number;
  /** Retained members summed over the supplied restrictions. */
  readonly retained: number;
  /** Authority and choice octets summed over the table's trust pairs. */
  readonly trustOctets: number;
  /** Octets charged before checking each narrowing: both full prefixes and all four trust strings, repeats included. */
  readonly comparisonOctets: number;
  /**
   * Expanded result nodes of the completed expand, join, attach and summarize instructions of one run, over
   * every instance, each result's type and Set payload node included (docs/alg2/3-44-threshold.md).
   */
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
