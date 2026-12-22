// Local allowances shared across an operation, rule or program run: spec/alg2/07-relations.md §6.

import { ExecutionLimit } from "../../restricted.ts";
import {
  MAX_ARITHMETIC_UNITS, MAX_NODES, MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS, MAX_TYPE_LEVELS,
} from "../limits.ts";
import { type Ty, typeLevels, typeNodes } from "./rep.ts";

/** Type-node visits of structural type equality in one call of checkExpression, inclusive. */
export const MAX_CHECK_VISITS = 1_048_576;
export const MAX_CONVERSION_OCTETS = 1_048_576;
export const MAX_COMPARISON_OCTETS = 1_073_741_824;

export interface ProgramOccurrences {
  readonly limit: number;
  remaining: number;
  readonly nodeLimit: number;
  nodes: number;
  /** The conversion octets left in this run or calculation (MAX_CONVERSION_OCTETS). */
  octets: number;
}

export function nodeCeiling(program: ProgramOccurrences | undefined): number {
  return program === undefined ? MAX_NODES : Math.min(MAX_NODES, program.nodes);
}

/** Stop before any output exists when the total passes the ceiling. Distinct messages keep the two limits apart. */
export function sizeLimit(total: number, ceiling: number, program: ProgramOccurrences | undefined): void {
  if (total <= ceiling) return;
  if (program !== undefined && ceiling < MAX_NODES) {
    throw new ExecutionLimit(`a run exceeds ${program.nodeLimit} result nodes of expand, join, attach and summarize`);
  }
  throw new ExecutionLimit(`a result set exceeds ${MAX_NODES} expanded nodes`);
}

/** The limits of an inferred result type, which hold even when no row will ever exist (07 §6). */
export function typeNodesFit(nodes: number): void {
  if (nodes > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
}
export function typeLevelsFit(levels: number): void {
  if (levels > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
}
export function typeFits(ty: Ty): void {
  typeLevelsFit(typeLevels(ty));
  typeNodesFit(typeNodes(ty));
}

/** Add the nodes of one more part to a result's total, stopping before the part is kept (07 §6). */
export function grow(total: number, nodes: number, budget: RunBudget): number {
  sizeLimit(total + nodes, budget.ceiling, budget.program);
  return total + nodes;
}

/** The remaining arithmetic units of one public run. */
export interface ArithmeticBudget {
  readonly program?: ProgramOccurrences | undefined;
  units: number;
  /** The conversion octets of this allowance outside a program. In a program the run's own count
   * is used instead. */
  octets: number;
}

export function freshArithmetic(program?: ProgramOccurrences): ArithmeticBudget {
  return { program, units: MAX_ARITHMETIC_UNITS, octets: MAX_CONVERSION_OCTETS };
}

/** The remaining comparison components and octets of one allowance. `sets` marks the allowance that
 * Set construction alone draws on where no other comparison allowance exists. */
export interface Comparisons {
  components?: number;
  comparisonOctets: number;
  readonly sets?: true;
}

export const MAX_SET_COMPONENTS = 1_048_576;

export interface RunBudget extends ArithmeticBudget, Comparisons {
  components: number;
  steps: number;
  /** The result size ceiling of an expand, join, attach or summarize: see nodeCeiling. */
  readonly ceiling: number;
}

export function freshBudget(program?: ProgramOccurrences, ceiling = MAX_NODES): RunBudget {
  return {
    program, steps: MAX_OPERATION_STEPS, components: MAX_OPERATION_COMPONENTS, comparisonOctets: MAX_COMPARISON_OCTETS,
    units: MAX_ARITHMETIC_UNITS, ceiling, octets: MAX_CONVERSION_OCTETS,
  };
}

export function checkedSize(total: number): number {
  if (total > MAX_NODES) throw new ExecutionLimit(`a constructed value exceeds ${MAX_NODES} expanded nodes`);
  return total;
}

export function resultLimit(total: number): void {
  if (total > MAX_NODES) throw new ExecutionLimit(`a result set exceeds ${MAX_NODES} expanded nodes`);
}
