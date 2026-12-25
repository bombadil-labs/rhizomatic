// Unified per-run resource budget validated once at the public boundary.

import { DEFAULT_LIMITS, ExecutionLimit, type Limits, type ResolvedLimits } from "../limits.ts";

export { DEFAULT_LIMITS, ExecutionLimit, type Limits, type ResolvedLimits };

/** Fixed run-node charge per executed program instruction for its retained run state. */
export const INSTRUCTION_RUN_NODES = 64;

export type LimitKey = keyof ResolvedLimits;
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS) as LimitKey[];
export const LIMIT_COUNTS = ExecutionLimit.counts;
export const markLimit = ExecutionLimit.mark;
export const limitDetail = ExecutionLimit.detail;
export const formatLimit = ExecutionLimit.format;
export const formatLimitsTable = ExecutionLimit.table;

/** Validates consumer-supplied limits once at a public boundary. Omitted or undefined fields take DEFAULT_LIMITS. */
export function resolveLimits(limits?: unknown): ResolvedLimits {
  if (limits === undefined || limits === DEFAULT_LIMITS) return DEFAULT_LIMITS;
  if (typeof limits !== "object" || limits === null || Array.isArray(limits)) {
    throw new TypeError("limits must be an object");
  }
  const input = limits as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(DEFAULT_LIMITS, key)) {
      throw new TypeError(`unknown limit: ${key}`);
    }
  }
  const out: Record<string, number> = {};
  for (const key of LIMIT_KEYS) {
    const value = input[key];
    if (value === undefined) {
      out[key] = DEFAULT_LIMITS[key];
    } else if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw new TypeError(`limit ${key} must be a nonnegative safe integer`);
    } else {
      out[key] = value;
    }
  }
  return out as unknown as ResolvedLimits;
}

/** Mutable remaining resource counters for one public call or run. */
export class Budget {
  readonly limits: ResolvedLimits;
  outputOctets: number;
  runNodes: number;
  steps: number;
  /** Remainder mod 16 for compared octets; starts at 15 so the 1st octet charges 1 step (ceil(N / 16)). */
  octetRem: number;
  arithmetic: number;
  keyColumns: number;
  candidates: number;
  suppliedOctets: number;
  place: string | undefined = undefined;
  private readonly peak = { itemOctets: 0, depth: 0, valueNodes: 0, callInstances: 0, keyColumns: 0 };

  constructor(limits: ResolvedLimits = DEFAULT_LIMITS) {
    this.limits = limits;
    this.outputOctets = limits.outputOctets;
    this.runNodes = limits.runNodes;
    this.steps = limits.steps;
    this.octetRem = 15;
    this.arithmetic = limits.arithmetic;
    this.keyColumns = limits.keyColumns;
    this.candidates = limits.candidates;
    this.suppliedOctets = limits.suppliedOctets;
  }

  private fail(name: LimitKey, reached: number | bigint, message: string): never {
    throw markLimit(new ExecutionLimit(message), name, reached, this.limits[name], this.place);
  }
  private check(k: "itemOctets" | "depth" | "valueNodes" | "callInstances" | "keyColumns", n: number, msg: string): void {
    if (n > this.peak[k]) this.peak[k] = n;
    if (n > this.limits[k]) this.fail(k, n, msg);
  }
  private spend(k: "outputOctets" | "runNodes" | "steps" | "keyColumns" | "candidates" | "suppliedOctets", n: number, msg: string): void {
    if (n > this[k]) this.fail(k, this.limits[k] - this[k] + n, msg);
    this[k] -= n;
  }

  highUsage(): readonly { readonly name: LimitKey; readonly used: number; readonly limit: number }[] {
    const l = this.limits, p = this.peak;
    const used: Record<LimitKey, number> = {
      itemOctets: p.itemOctets, outputOctets: l.outputOctets - this.outputOctets, depth: p.depth, valueNodes: p.valueNodes,
      runNodes: l.runNodes - this.runNodes, steps: l.steps - this.steps, arithmetic: l.arithmetic - this.arithmetic, callInstances: p.callInstances,
      keyColumns: Math.max(p.keyColumns, l.keyColumns - this.keyColumns),
      candidates: l.candidates - this.candidates, suppliedOctets: l.suppliedOctets - this.suppliedOctets,
    };
    return LIMIT_KEYS.filter((k) => used[k] > l[k] / 2).map((k) => ({ name: k, used: used[k], limit: l[k] }));
  }

  /** Maximum expanded nodes allowed for one value within the remaining run budget. */
  nodeCeiling(): number {
    return Math.min(this.limits.valueNodes, this.runNodes);
  }

  checkItemOctets(n: number, what = "item"): void { this.check("itemOctets", n, `${what} exceeds ${this.limits.itemOctets} octets`); }
  spendOutputOctets(n: number, what = "output"): void { this.spend("outputOctets", n, `${what} exceeds ${this.limits.outputOctets} output octets`); }
  checkDepth(level: number, what = "nesting"): void { this.check("depth", level, `${what} exceeds ${this.limits.depth} levels`); }

  checkValueNodes(n: number, what = "value"): void {
    this.check("valueNodes", n, `${what} exceeds ${this.limits.valueNodes} expanded nodes`);
    if (n > this.runNodes) this.fail("runNodes", this.limits.runNodes - this.runNodes + n, `${what} exceeds ${this.limits.runNodes} run nodes`);
  }

  spendRunNodes(n: number, what = "run"): void { this.spend("runNodes", n, `${what} exceeds ${this.limits.runNodes} run nodes`); }
  step(n = 1): void { this.spend("steps", n, `run exceeds ${this.limits.steps} steps`); }

  /** Remaining compared octets before the step budget runs out (16 compared octets per step). */
  remainingCompareOctets(): number {
    const max = this.steps * 16 + (15 - this.octetRem);
    return max > Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : max;
  }

  stopCompareOctets(n: number): never {
    this.fail("steps", this.limits.steps - this.steps + Math.floor((this.octetRem + n) / 16), `run exceeds ${this.limits.steps} steps`);
  }
  /** Charge n compared octets to the shared step budget (1 step per 16 octets, rounded up cumulatively). */
  compareOctets(n: number): void {
    if (n <= 0) return;
    const total = this.octetRem + n;
    const cost = Math.floor(total / 16);
    this.spend("steps", cost, `run exceeds ${this.limits.steps} steps`);
    this.octetRem = total - cost * 16;
  }

  spendArithmetic(charge: number): void {
    if (!Number.isSafeInteger(charge) || charge > this.arithmetic) {
      const reached = Number.isSafeInteger(charge) ? BigInt(this.limits.arithmetic - this.arithmetic) + BigInt(charge) : charge;
      this.fail("arithmetic", reached, `run exceeds ${this.limits.arithmetic} arithmetic units`);
    }
    this.arithmetic -= charge;
  }

  spendArithmeticProduct(a: number, b: number): void {
    if (!Number.isSafeInteger(a) || a < 1 || !Number.isSafeInteger(b) || b < 1) {
      throw new TypeError("arithmetic widths must be positive safe integers");
    }
    if (a > this.arithmetic || b > this.arithmetic || a > Math.floor(this.arithmetic / b)) {
      const reached = BigInt(this.limits.arithmetic - this.arithmetic) + BigInt(a) * BigInt(b);
      this.fail("arithmetic", reached, `run exceeds ${this.limits.arithmetic} arithmetic units`);
    }
    this.arithmetic -= a * b;
  }

  checkCallInstances(n: number): void { this.check("callInstances", n, `program exceeds ${this.limits.callInstances} call instances`); }
  checkKeyColumns(n: number): void { this.check("keyColumns", n, `run exceeds ${this.limits.keyColumns} key-column positions`); }
  spendKeyColumns(n: number): void { this.spend("keyColumns", n, `run exceeds ${this.limits.keyColumns} key-column positions`); }
  spendCandidates(n: number): void { this.spend("candidates", n, `run exceeds ${this.limits.candidates} candidates`); }
  spendSuppliedOctets(n: number): void { this.spend("suppliedOctets", n, `run exceeds ${this.limits.suppliedOctets} supplied octets`); }
}

export function freshBudget(limits?: Limits): Budget {
  return new Budget(resolveLimits(limits));
}
