// Unified per-run resource budget validated once at the public boundary.

import { DEFAULT_LIMITS, ExecutionLimit, type Limits, type ResolvedLimits } from "../limits.ts";

export { DEFAULT_LIMITS, ExecutionLimit, type Limits, type ResolvedLimits };

/** Fixed run-node charge per executed program instruction for its retained run state. */
export const INSTRUCTION_RUN_NODES = 64;

const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS) as (keyof ResolvedLimits)[];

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

  /** Maximum expanded nodes allowed for one value within the remaining run budget. */
  nodeCeiling(): number {
    return Math.min(this.limits.valueNodes, this.runNodes);
  }

  checkItemOctets(n: number, what = "item"): void {
    if (n > this.limits.itemOctets) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.itemOctets} octets`);
    }
  }

  spendOutputOctets(n: number, what = "output"): void {
    if (n > this.outputOctets) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.outputOctets} output octets`);
    }
    this.outputOctets -= n;
  }

  checkDepth(level: number, what = "nesting"): void {
    if (level > this.limits.depth) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.depth} levels`);
    }
  }

  checkValueNodes(n: number, what = "value"): void {
    if (n > this.limits.valueNodes) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.valueNodes} expanded nodes`);
    }
    if (n > this.runNodes) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.runNodes} run nodes`);
    }
  }

  spendRunNodes(n: number, what = "run"): void {
    if (n > this.runNodes) {
      throw new ExecutionLimit(`${what} exceeds ${this.limits.runNodes} run nodes`);
    }
    this.runNodes -= n;
  }

  step(n = 1): void {
    if (n > this.steps) {
      throw new ExecutionLimit(`run exceeds ${this.limits.steps} steps`);
    }
    this.steps -= n;
  }

  /** Remaining compared octets before the step budget runs out (16 compared octets per step). */
  remainingCompareOctets(): number {
    const max = this.steps * 16 + (15 - this.octetRem);
    return max > Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : max;
  }

  /** Charge n compared octets to the shared step budget (1 step per 16 octets, rounded up cumulatively). */
  compareOctets(n: number): void {
    if (n <= 0) return;
    const total = this.octetRem + n;
    const cost = Math.floor(total / 16);
    if (cost > this.steps) {
      throw new ExecutionLimit(`run exceeds ${this.limits.steps} steps`);
    }
    this.steps -= cost;
    this.octetRem = total - cost * 16;
  }

  spendArithmetic(charge: number): void {
    if (!Number.isSafeInteger(charge) || charge > this.arithmetic) {
      throw new ExecutionLimit(`run exceeds ${this.limits.arithmetic} arithmetic units`);
    }
    this.arithmetic -= charge;
  }

  spendArithmeticProduct(a: number, b: number): void {
    if (!Number.isSafeInteger(a) || a < 1 || !Number.isSafeInteger(b) || b < 1) {
      throw new TypeError("arithmetic widths must be positive safe integers");
    }
    if (a > this.arithmetic || b > this.arithmetic || a > Math.floor(this.arithmetic / b)) {
      throw new ExecutionLimit(`run exceeds ${this.limits.arithmetic} arithmetic units`);
    }
    this.arithmetic -= a * b;
  }

  checkCallInstances(n: number): void {
    if (n > this.limits.callInstances) {
      throw new ExecutionLimit(`program exceeds ${this.limits.callInstances} call instances`);
    }
  }

  checkKeyColumns(n: number): void {
    if (n > this.limits.keyColumns) {
      throw new ExecutionLimit(`run exceeds ${this.limits.keyColumns} key-column positions`);
    }
  }

  spendKeyColumns(n: number): void {
    if (n > this.keyColumns) {
      throw new ExecutionLimit(`run exceeds ${this.limits.keyColumns} key-column positions`);
    }
    this.keyColumns -= n;
  }

  spendCandidates(n: number): void {
    if (n > this.candidates) {
      throw new ExecutionLimit(`run exceeds ${this.limits.candidates} candidates`);
    }
    this.candidates -= n;
  }

  spendSuppliedOctets(n: number): void {
    if (n > this.suppliedOctets) {
      throw new ExecutionLimit(`run exceeds ${this.limits.suppliedOctets} supplied octets`);
    }
    this.suppliedOctets -= n;
  }
}

export function freshBudget(limits?: Limits): Budget {
  return new Budget(resolveLimits(limits));
}
