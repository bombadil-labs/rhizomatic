// Run the pinned lab policy from its bytes: one checked program item (spec/alg2/09-programs.md,
// 11-program-bytes.md §§1–3 and 6) and one authorized run (09 §§4–5), under the local policy of
// docs/alg2/3-39-policy.md.
//
// checkProgram takes one Uint8Array or Buffer, bounds its intrinsic extent and owns a snapshot.
// It frames the whole restricted item and checks the domain (invalid-encoding, no site), then the
// generation and profile (unsupported at the root), then the root: exactly eight items, five
// section arrays and at least one output. Each declaration follows in order, unused ones included:
// parameters, the slot, imports, instructions and outputs. A structural or typing fault gives
// invalid-program at its declaration. The supported part is no imports, zero or one indexed slot,
// strict reads at the start with keys from a relation parameter at any bounded index, then where,
// project and match in any order. Anything else valid in preview.1 stops locally with Unimplemented
// at the first such declaration, after any fault in an earlier one; a stop makes no validity claim.
// Expressions use the landed compiler of slices 3.3–3.6: literals and type items are read from
// the program octets under the landed codecs when the compiler reaches them, and a case binder
// must avoid the whole local namespace, later instructions included. The program pin hashes
// exactly the accepted octets.
//
// runProgram takes a checked plan, named arguments as [name, Value] pairs, a nonempty selection
// of output labels, one common clock and the ordered 3.24 columns of the sole slot (an empty array
// for no binding). The caller has matched the pin, established the roster and authorized execution
// and every flow; nothing here grants authority. Binding follows 09 §4: the root (selection,
// excess argument, columns with no slot), each parameter in declaration order (missing, repeated or
// mistyped), then the slot. Demand marks back from the selected outputs through every relation
// operand. The marked reads become one 3.25 sequence of strict steps, each over the whole slot in
// order; a refusal names the original instruction of its step. On success each step is assembled
// with the 3.23 strict assembler, then the marked operations run once each in declaration order on
// the actual Values. The selected results return in declaration order.
//
// Misuse throws TypeError: a forged meter, plan or run, a non-Uint8Array program, a malformed clock,
// argument, selection or column array, holes, inherited entries and forged Values. Bad inspection
// positions throw RangeError. Local limits throw ExecutionLimit with no result. Host exceptions
// from getters and callbacks propagate unchanged.

import type { IndexName } from "./request.ts";
import type { Sequence } from "./sequence.ts";
import type { StrictRead } from "./strict.ts";
import type { MatchMode, OperationRun, ParameterKind, Value, ValueType } from "./value.ts";
import {
  checkProgramWith, openPlan, openRun, PROGRAM_LIMITS, runProgramWith,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type ProgramPlan, type ProgramRun, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";
import { ProgramWork } from "./internal/program-work.ts";

export { ProgramWork } from "./internal/program-work.ts";
export {
  PROGRAM_LIMITS, ProgramPlan, ProgramRun,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type RunProgramResult, type Section, type Site,
} from "./internal/program.ts";

/** Checks one program item (see the module comment). */
export function checkProgram(bytes: Uint8Array, meter: ProgramWork = new ProgramWork()): CheckProgramResult {
  return checkProgramWith(bytes, meter, PROGRAM_LIMITS);
}

/** Runs a checked plan once (see the module comment). Every host input is checked before any route. */
export function runProgram(
  plan: ProgramPlan,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  columns: readonly Column[],
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runProgramWith(plan, args, selection, at, columns, meter, PROGRAM_LIMITS);
}

// ---------------------------------------------------------------------------------------------
// The plan

type Plan = ProgramPlan;
type Run = ProgramRun;

function position(x: unknown, length: number, what: string): number {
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

const copyLink = (l: OperandLink): OperandLink =>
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
  readonly slots: { readonly name: string; readonly mode: "indexed" }[];
  readonly outputs: { readonly name: string; readonly type: ValueType }[];
}

/** The ordered interface: parameters, slots and output labels with their types. Fresh copies. */
export function programInterface(plan: Plan): ProgramInterface {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: s.slot === null ? [] : [{ name: s.slot.name, mode: s.slot.mode }],
    outputs: s.outputs.map((o) => ({ name: o.name, type: copyType(o.type) })),
  };
}

/** The number of declarations in each section. */
export function programCounts(plan: Plan): { parameters: number; slots: number; instructions: number; outputs: number } {
  const s = openPlan(plan);
  return { parameters: s.parameters.length, slots: s.slot === null ? 0 : 1, instructions: s.instructions.length, outputs: s.outputs.length };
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
  /** Relation operands in operand order; a self match lists the same operand twice. */
  readonly operands: OperandLink[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: number[];
  /** The exact result type of its rows. */
  readonly result: ValueType;
  /** Each expression's array path from the operation item and its octets in the program bytes. */
  readonly expressions: ExpressionSpan[];
  /** Expression occurrences checked. */
  readonly checked: number;
}

/** One instruction by declaration position. */
export function programInstruction(plan: Plan, instruction: number): InstructionFields {
  const s = openPlan(plan);
  const ins = s.instructions[position(instruction, s.instructions.length, "an instruction")]!;
  return {
    name: ins.name,
    operation: ins.operation,
    index: ins.index,
    mode: ins.mode,
    slot: ins.slot,
    operands: ins.operands.map(copyLink),
    parameters: ins.parameters.slice(),
    result: copyType(ins.result),
    expressions: ins.expressions.map((e) => ({ path: e.path.slice(), start: e.start, end: e.end })),
    checked: ins.checked,
  };
}

/** One output by declaration position: its label, type and operand. */
export function programOutput(plan: Plan, output: number): { readonly name: string; readonly type: ValueType; readonly operand: OperandLink } {
  const s = openPlan(plan);
  const o = s.outputs[position(output, s.outputs.length, "an output")]!;
  return { name: o.name, type: copyType(o.type), operand: copyLink(o.operand) };
}

// ---------------------------------------------------------------------------------------------
// The run

/** The plan the run used. */
export function runPlan(run: Run): Plan {
  return openRun(run).plan;
}

/** The bound argument at a parameter position. */
export function runArgument(run: Run, parameter: number): Value {
  const r = openRun(run);
  return r.arguments[position(parameter, r.arguments.length, "a parameter")]!;
}

/** The selected labels in declaration order. */
export function runSelection(run: Run): string[] {
  const r = openRun(run);
  return r.selected.map((o) => r.state.outputs[o]!.name);
}

export interface RunResult {
  readonly label: string;
  /** The output's declaration position. */
  readonly output: number;
  readonly value: Value;
}

/** The selected results in declaration order, each with its label and output position. */
export function runResults(run: Run): RunResult[] {
  return openRun(run).results.map((x) => ({ label: x.label, output: x.output, value: x.value }));
}

/** One result by its zero-based index in runResults. */
export function runResult(run: Run, index: number): RunResult {
  const r = openRun(run);
  const x = r.results[position(index, r.results.length, "a result")]!;
  return { label: x.label, output: x.output, value: x.value };
}

export type InstructionRunFields =
  | { readonly executed: false }
  | {
    readonly executed: true;
    readonly value: Value;
    /** A read's strict read and sequence step. */
    readonly read: StrictRead | null;
    readonly step: number | null;
    /** An operation's run with its row links. */
    readonly operation: OperationRun | null;
    /** Expression occurrences executed. */
    readonly occurrences: number;
  };

/** One instruction by declaration position: skipped, or executed with its Value and evidence. */
export function runInstruction(run: Run, instruction: number): InstructionRunFields {
  const r = openRun(run);
  const x = r.instructions[position(instruction, r.instructions.length, "an instruction")];
  if (x === null || x === undefined) return { executed: false };
  return { executed: true, value: x.value, read: x.read, step: x.step, operation: x.operation, occurrences: x.executed };
}

/** The value an operand of an executed instruction received: an argument or an earlier result. */
export function runOperand(run: Run, instruction: number, operand: number): Value {
  const r = openRun(run);
  const k = position(instruction, r.instructions.length, "an instruction");
  if (r.instructions[k] === null) throw new RangeError("the instruction did not run");
  const links = r.state.instructions[k]!.operands;
  const link = links[position(operand, links.length, "an operand")]!;
  return link.kind === "parameter" ? r.arguments[link.parameter]! : r.instructions[link.instruction]!.value;
}

/** The passed sequence of strict steps, possibly empty. */
export function runSequence(run: Run): Sequence {
  return openRun(run).sequence;
}

/** The instruction behind a zero-based sequence step. */
export function runStepInstruction(run: Run, step: number): number {
  const r = openRun(run);
  return r.stepInstructions[position(step, r.stepInstructions.length, "a step")]!;
}

export function isProgramWork(x: unknown): x is ProgramWork {
  return ProgramWork.isProgramWork(x);
}
