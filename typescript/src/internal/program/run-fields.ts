// Public inspection of a run's plan, graph, arguments, selection and results: spec/alg2/09-programs.md.

import type { Value } from "../../value.ts";
import { openRun, type ProgramGraph, type ProgramPlan, type ProgramRun } from "./state.ts";
import { position } from "./plan-fields.ts";

/** The plan the run used: the root program. */
export function runPlan(run: ProgramRun): ProgramPlan {
  return openRun(run).plan;
}

/** The resolved graph the run used, or null for a standalone plan. */
export function runGraph(run: ProgramRun): ProgramGraph | null {
  return openRun(run).graph;
}

const rootOf = (run: ProgramRun) => openRun(run).instances[0]!;

/** The bound argument at a parameter position of the root. */
export function runArgument(run: ProgramRun, parameter: number): Value {
  const r = rootOf(run);
  return r.arguments[position(parameter, r.arguments.length, "a parameter")]!;
}

/** The selected labels in declaration order. */
export function runSelection(run: ProgramRun): string[] {
  return rootOf(run).results.map((x) => x.label);
}

export interface RunResult {
  readonly label: string;
  /** The output's declaration position. */
  readonly output: number;
  readonly value: Value;
}

/** The selected results in declaration order, each with its label and output position. */
export function runResults(run: ProgramRun): RunResult[] {
  return rootOf(run).results.map((x) => ({ label: x.label, output: x.output, value: x.value }));
}

/** One result by its zero-based index in runResults. */
export function runResult(run: ProgramRun, index: number): RunResult {
  const r = rootOf(run);
  const x = r.results[position(index, r.results.length, "a result")]!;
  return { label: x.label, output: x.output, value: x.value };
}

/** The number of executed instances, the root included, numbered in execution order. */
export function runInstances(run: ProgramRun): number {
  return openRun(run).instances.length;
}
