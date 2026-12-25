// Execution limits and host-stop errors: one limit per resource hazard.

/** A recognized form needs a check this witness does not implement. */
export class Unimplemented extends Error {
  override name = "Unimplemented";
}

type LimitKey = keyof ResolvedLimits;
type LimitDetail = { readonly name: LimitKey; readonly limit: number; readonly reached: number | bigint; readonly place?: string };
type LimitUsage = { readonly name: LimitKey; readonly used: number; readonly limit: number };
const limitDetails = new WeakMap<ExecutionLimit, LimitDetail>();
const runUsages = new WeakMap<object, readonly LimitUsage[]>();

/** Execution stopped at a host limit. This is not a semantic outcome. */
export class ExecutionLimit extends Error {
  override name = "ExecutionLimit";
  static readonly counts: Readonly<Record<LimitKey, string>> = Object.freeze({
    itemOctets: "octets of one encoded or decoded item",
    outputOctets: "total output, recorded question, or exported octets in one call",
    depth: "nesting depth of types, expressions, slot unions, and refusal sites",
    valueNodes: "expanded nodes of one value or type",
    runNodes: "expanded nodes across one run or decoded aggregate",
    steps: "work steps in one run (including 1 step per 16 compared octets)",
    arithmetic: "octet-width-product units of big-integer arithmetic, comparisons, and fraction reduction",
    callInstances: "declared call instances in a program graph",
    keyColumns: "keys x columns (demands or slot positions) in one read or run",
    candidates: "host-callback candidates examined in one call or run",
    suppliedOctets: "host-callback supplied octets examined in one call or run",
  });
  static mark(err: ExecutionLimit, name: LimitKey, reached: number | bigint, limit: number, place?: string): ExecutionLimit {
    limitDetails.set(err, place === undefined ? { name, limit, reached } : { name, limit, reached, place }); return err;
  }
  static detail(e: unknown): LimitDetail | undefined { return e instanceof ExecutionLimit ? limitDetails.get(e) : undefined; }
  static format(e: ExecutionLimit): string {
    const d = limitDetails.get(e);
    if (d === undefined) return e.message;
    const at = d.place ? ` at ${d.place}` : "";
    return `limit ${d.name} exceeded${at}: ${e.message} (reached ${d.reached}, limit ${d.limit}; counts ${ExecutionLimit.counts[d.name]})`;
  }
  static readonly ceilings: ResolvedLimits = Object.freeze({
    itemOctets: 134_217_728, outputOctets: 536_870_912, depth: 512, valueNodes: 16_777_216, runNodes: 67_108_864,
    steps: 1_073_741_824, arithmetic: 268_435_456, callInstances: 16_384, keyColumns: 1_048_576, candidates: 2_097_152, suppliedOctets: 1_073_741_824,
  });
  static table(): string {
    const keys = Object.keys(DEFAULT_LIMITS) as LimitKey[];
    const rows = keys.map((k) => [k, String(DEFAULT_LIMITS[k]), String(ExecutionLimit.ceilings[k]), ExecutionLimit.counts[k]] as const);
    const w0 = Math.max(5, ...rows.map((r) => r[0].length)), w1 = Math.max(7, ...rows.map((r) => r[1].length));
    const w2 = Math.max(7, ...rows.map((r) => r[2].length));
    const r = (a: string, b: string, c: string, d: string) => `  ${a.padEnd(w0)}  ${b.padStart(w1)}  ${c.padStart(w2)}  ${d}`;
    return [r("Limit", "Default", "Ceiling", "What it counts"), ...rows.map(([a, b, c, d]) => r(a, b, c, d))].join("\n");
  }
  static usage(result: object, list?: readonly LimitUsage[]): readonly LimitUsage[] {
    if (list !== undefined) runUsages.set(result, list);
    return runUsages.get(result) ?? [];
  }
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
