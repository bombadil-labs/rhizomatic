// Execution limits and host-stop errors: one limit per resource hazard.

/** A recognized form needs a check this witness does not implement. */
export class Unimplemented extends Error {
  override name = "Unimplemented";
}

/** Execution stopped at a host limit. This is not a semantic outcome. */
export class ExecutionLimit extends Error {
  override name = "ExecutionLimit";
}

/** Optional resource limits accepted by entry points that can do unbounded work.
 * Omitted or undefined fields take their defaults from DEFAULT_LIMITS. */
export interface Limits {
  /** Maximum octets of one encoded or decoded item. */
  readonly itemOctets?: number;
  /** Maximum total octets of output, recorded questions, or exported files in one call. */
  readonly outputOctets?: number;
  /** Maximum nesting depth of types, expressions, slot unions, and refusal sites. */
  readonly depth?: number;
  /** Maximum expanded nodes of one value or type. */
  readonly valueNodes?: number;
  /** Maximum expanded nodes across one run or decoded aggregate. */
  readonly runNodes?: number;
  /** Maximum work steps in one run (including 1 step per 16 compared octets). */
  readonly steps?: number;
  /** Maximum octet-width-product units of big-integer arithmetic, comparisons, and fraction reduction. */
  readonly arithmetic?: number;
  /** Maximum declared call instances in a program graph, sized before expansion. */
  readonly callInstances?: number;
  /** Maximum keys × columns (demands or slot positions) in one read or run. */
  readonly keyColumns?: number;
  /** Maximum host-callback candidates examined in one call or run. */
  readonly candidates?: number;
  /** Maximum host-callback supplied octets examined in one call or run. */
  readonly suppliedOctets?: number;
}

export type ResolvedLimits = Readonly<Required<Limits>>;

export const DEFAULT_LIMITS: ResolvedLimits = Object.freeze({
  itemOctets: 16_777_216,
  outputOctets: 67_108_864,
  depth: 128,
  valueNodes: 1_048_576,
  runNodes: 4_194_304,
  steps: 67_108_864,
  arithmetic: 16_777_216,
  callInstances: 1_024,
  keyColumns: 65_536,
  candidates: 65_536,
  suppliedOctets: 67_108_864,
});
