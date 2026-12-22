// Inspection of a checked plan and a resolved graph: spec/alg2/11-program-bytes.md. Copies only.

import type { IndexName } from "../../request.ts";
import type { CheckedRule, MatchMode, ParameterKind, ValueType } from "../../value.ts";
import { requireExportKey } from "../export.ts";
import { requireInputsKey } from "../inputs.ts";
import {
  type Body, type DiscoverMode, type ExpressionSpan, type GraphState, type Link, openGraph,
  openPlan, type OperandLink, type Operation, type ProgramGraph, type ProgramPlan, type ProgramRun,
} from "./state.ts";

// ---------------------------------------------------------------------------------------------
// The plan

export type Plan = ProgramPlan;
export type Run = ProgramRun;

export function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the program`);
  return x;
}

/** Deep copies of a ValueType, so no inspection can change the plan. */
function copyType(t: ValueType): ValueType {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return { kind: t.kind, of: copyType(t.of) };
    case "record":
      return { kind: "record", fields: t.fields.map(([n, f]) => [n, copyType(f)] as const) };
    case "tuple":
      return { kind: "tuple", items: t.items.map(copyType) };
    default:
      return { kind: t.kind };
  }
}

export const copyLink = (l: Link): OperandLink =>
  l.kind === "parameter" ? { kind: "parameter", parameter: l.parameter } : { kind: "instruction", instruction: l.instruction, label: l.label };

/** A fresh copy of the exact accepted octets. */
export function programBytes(plan: Plan): Uint8Array {
  return openPlan(plan).bytes.slice();
}

/** A fresh copy of the 32-octet program pin. */
export function programPin(plan: Plan): Uint8Array {
  return openPlan(plan).pin.slice();
}

export interface ProgramInterface {
  readonly parameters: { readonly name: string; readonly kind: ParameterKind; readonly type: ValueType }[];
  readonly slots: { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly outputs: { readonly name: string; readonly type: ValueType }[];
}

/** The ordered interface: parameters, slots and output labels with their types. Fresh copies. */
export function programInterface(plan: Plan): ProgramInterface {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: s.slots.map((x) => ({ name: x.name, mode: x.mode })),
    outputs: s.outputs.map((o) => ({ name: o.name, type: copyType(o.type) })),
  };
}

/** Number of imports, separate to preserve the original programCounts result. */
export function programImportCount(plan: Plan): number {
  return openPlan(plan).imports.length;
}

/** Counts for parameters, slots, instructions and outputs. */
export function programCounts(plan: Plan): { parameters: number; slots: number; instructions: number; outputs: number } {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.length, slots: s.slots.length,
    instructions: s.instructions.length, outputs: s.outputs.length,
  };
}

export interface ImportFields {
  readonly name: string;
  /** A fresh copy of the pinned 32 octets. */
  readonly pin: Uint8Array;
  /** The expected interface written into the import. */
  readonly parameters: { readonly name: string; readonly kind: ParameterKind; readonly type: ValueType }[];
  readonly slots: { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly ports: { readonly name: string; readonly type: ValueType }[];
}

/** One import by declaration position, with its expected interface. Fresh copies. */
export function programImport(plan: Plan, k: number): ImportFields {
  const s = openPlan(plan);
  const d = s.imports[position(k, s.imports.length, "an import")]!;
  return {
    name: d.name,
    pin: d.pin.slice(),
    parameters: d.iface.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: d.iface.slots.map((x) => ({ name: x.name, mode: x.mode })),
    ports: d.iface.ports.map((p) => ({ name: p.name, type: copyType(p.type) })),
  };
}

export interface CallFieldsView {
  /** The import's declaration position. */
  readonly import: number;
  /** In the imported parameter order: a relation operand, or a value expression's span at [2,i,2]. */
  readonly arguments: { readonly name: string; readonly kind: ParameterKind; readonly operand: OperandLink | null; readonly expression: ExpressionSpan | null; readonly parameters: number[] }[];
  /** [child slot, caller slot] names in the child's slot declaration order. */
  readonly sources: [string, string][];
  /** The caller slot ordinal of each mapping, in the same order. */
  readonly callers: number[];
  /** The selected labels in port order and their exact types. */
  readonly labels: string[];
  readonly results: ValueType[];
}

export interface InstructionFields {
  readonly name: string;
  readonly operation: Operation;
  /** A read's index, otherwise null. */
  readonly index: IndexName | null;
  /** A match's mode, otherwise null. */
  readonly mode: MatchMode | null;
  /** A read's slot position, otherwise null. */
  readonly slot: number | null;
  /** Relation operands in operand order; a self match lists the same operand twice; a call its relation arguments. */
  readonly operands: OperandLink[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: number[];
  /** The exact result type of its rows, or of a call's first selected label. */
  readonly result: ValueType;
  /** Each expression's array path from the operation item and its octets in the program bytes. */
  readonly expressions: ExpressionSpan[];
  /** Expression occurrences checked. */
  readonly checked: number;
  /** A call's import, arguments, sources and selection, otherwise null. */
  readonly call: CallFieldsView | null;
  /** A summarize's reducer names in declaration order, apart from the result's field order; otherwise null. */
  readonly reducers: string[] | null;
  /** A summarize's reducer tags (count, collect, list, first, sum or mean) in the same declaration order; otherwise null. */
  readonly reducerTags: string[] | null;
  /** A summarize's written order directions per reducer in the same declaration order, null for a
   * reducer with no order, an empty array for an empty order; otherwise null. */
  readonly reducerDirections: (string[] | null)[] | null;
  /**
   * A correct instruction (docs/alg2/3-46-handoff.md): the checked rule (immutable, reusable across
   * bindings), the local slot ordinals and names of S, H and P, and the three ports with their exact
   * types. Its operands are D then roles; its parameters are the value parameters the rule reads. Otherwise null.
   */
  readonly correct: CorrectFieldsView | null;
  /** A discover instruction (docs/alg2/3-62-echoes.md): the local slot ordinal and name of S and the mode. Its operands are K then roles. Otherwise null. */
  readonly discover: { readonly slot: number; readonly name: string; readonly mode: DiscoverMode } | null;
}

export interface CorrectFieldsView {
  readonly rule: CheckedRule;
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly names: { readonly S: string; readonly H: string; readonly P: string };
  readonly labels: string[];
  readonly results: ValueType[];
}

/** One instruction by declaration position. */
export function programInstruction(plan: Plan, instruction: number): InstructionFields {
  const s = openPlan(plan);
  const ins = s.instructions[position(instruction, s.instructions.length, "an instruction")]!;
  const c = ins.call;
  return {
    name: ins.name,
    operation: ins.operation,
    index: ins.index,
    mode: ins.mode,
    slot: ins.slot,
    operands: ins.operands.map(copyLink),
    parameters: ins.parameters.slice(),
    result: ins.result.inspect(),
    expressions: ins.expressions.map((e) => ({ path: e.path.slice(), start: e.start, end: e.end })),
    checked: ins.checked,
    reducers: ins.reducers === null ? null : ins.reducers.slice(),
    reducerTags: ins.reducerTags === null ? null : ins.reducerTags.slice(),
    reducerDirections: ins.checkedSummary === null ? null : ins.checkedSummary.reducerDirections(),
    discover: ins.discover === null ? null : { slot: ins.discover.S, name: s.slots[ins.discover.S]!.name, mode: ins.discover.mode },
    correct: ins.correct === null ? null : {
      rule: ins.correct.rule,
      slots: { S: ins.correct.S, H: ins.correct.H, P: ins.correct.P },
      names: { S: s.slots[ins.correct.S]!.name, H: s.slots[ins.correct.H]!.name, P: s.slots[ins.correct.P]!.name },
      labels: ins.correct.labels.slice(),
      results: ins.correct.results.map((t) => t.inspect()),
    },
    call: c === null ? null : {
      import: c.import,
      arguments: c.arguments.map((a) => ({
        name: a.name, kind: a.kind, operand: a.link === null ? null : copyLink(a.link),
        expression: a.span === null ? null : { path: a.span.path.slice(), start: a.span.start, end: a.span.end }, parameters: a.parameters.slice(),
      })),
      sources: c.sources.map((x) => [x.child, s.slots[x.caller]!.name]),
      callers: c.sources.map((x) => x.caller),
      labels: c.labels.slice(),
      results: c.results.map((t) => t.inspect()),
    },
  };
}

/** One output by declaration position: its label, type and operand. */
export function programOutput(plan: Plan, output: number): { readonly name: string; readonly type: ValueType; readonly operand: OperandLink } {
  const s = openPlan(plan);
  const o = s.outputs[position(output, s.outputs.length, "an output")]!;
  return { name: o.name, type: copyType(o.type), operand: copyLink(o.operand) };
}

// ---------------------------------------------------------------------------------------------
// The graph

const graphState = (graph: unknown): GraphState => {
  const g = openGraph(graph);
  if (g === null) throw new TypeError("expected a ProgramGraph from resolveProgram");
  return g;
};

/**
 * The exact owned bytes of every checked body in order of first visit, the root first: borrowed,
 * never copied, for the Replay sender of ../export.ts alone, which holds the key (TypeError
 * otherwise). A forged graph throws TypeError.
 */
export function graphProgramBytes(key: unknown, graph: ProgramGraph): Iterable<Uint8Array> {
  requireExportKey(key);
  const { bodies } = graphState(graph);
  function* programs() {
    for (const body of bodies) yield openPlan(body.plan).bytes;
  }
  return programs();
}

/** The number of distinct checked bodies, the root first. */
export function graphPrograms(graph: ProgramGraph): number {
  return graphState(graph).bodies.length;
}

/** One checked body by its position in order of first visit; 0 is the root. */
export function graphProgram(graph: ProgramGraph, body: number): ProgramPlan {
  const g = graphState(graph);
  return g.bodies[position(body, g.bodies.length, "a body")]!.plan;
}

/** The body an import of a body resolved to. */
export function graphImport(graph: ProgramGraph, body: number, k: number): number {
  const g = graphState(graph);
  const b = g.bodies[position(body, g.bodies.length, "a body")]!;
  return b.targets[position(k, b.targets.length, "an import")]!;
}

/**
 * The checked bodies of a resolved graph, the root first, for the Basis input check of
 * docs/alg2/4-11-basis-inputs.md only: it reads the checked declarations and import targets in
 * place and copies nothing. Any other caller throws TypeError, as does a forged graph.
 */
export function graphBodies(graph: unknown, key: unknown): readonly Body[] {
  requireInputsKey(key);
  return graphState(graph).bodies;
}
