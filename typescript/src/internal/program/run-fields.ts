// Inspection of a run: instances, instructions, operands, slots, steps and entries
// (spec/alg2/09-programs.md).

import type { IndexName } from "../../request.ts";
import type { Sequence } from "../../sequence.ts";
import type { StrictRead } from "../../strict.ts";
import {
  ExpressionWork, type ItemInspection, type OperationRun, prepareArgumentItems,
  ruleCorrelateOperand, ruleOperand, type SummaryRun, type Value, type ValuesRun,
} from "../../value.ts";
import {
  type Correction, correctionDemandOf, correctionRead, correctionReadOf, correctionSourceReadOf,
} from "../../correct.ts";
import { sharedEntries, type SharedKind, type SharedRun } from "../../shared.ts";
import { argumentKey } from "../keys.ts";
import {
  boundByName, type DiscoverMode, type InstanceState, type InstructionRun, openRun,
  type OperandLink, type ProgramGraph, type ProgramPlan, type RunState,
} from "./state.ts";
import { arrayLength } from "./binding.ts";
import { copyLink, type Plan, position, type Run } from "./plan-fields.ts";

// ---------------------------------------------------------------------------------------------
// The run

/** The plan the run used: the root program. */
export function runPlan(run: Run): Plan {
  return openRun(run).plan;
}

/** The resolved graph the run used, or null for a standalone plan. */
export function runGraph(run: Run): ProgramGraph | null {
  return openRun(run).graph;
}

const rootOf = (run: Run) => openRun(run).instances[0]!;

/** The bound argument at a parameter position of the root. */
export function runArgument(run: Run, parameter: number): Value {
  const r = rootOf(run);
  return r.arguments[position(parameter, r.arguments.length, "a parameter")]!;
}

/** The selected labels in declaration order. */
export function runSelection(run: Run): string[] {
  return rootOf(run).results.map((x) => x.label);
}

export interface RunResult {
  readonly label: string;
  /** The output's declaration position. */
  readonly output: number;
  readonly value: Value;
}

/** The selected results in declaration order, each with its label and output position. */
export function runResults(run: Run): RunResult[] {
  return rootOf(run).results.map((x) => ({ label: x.label, output: x.output, value: x.value }));
}

/** One result by its zero-based index in runResults. */
export function runResult(run: Run, index: number): RunResult {
  const r = rootOf(run);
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
    /** A where, project, match, expand, join, attach, union or walk: its run with its row links. */
    readonly operation: OperationRun | null;
    /** A values item: its run with the expression positions behind each result row. */
    readonly values: ValuesRun | null;
    /** A summarize: its run with the K position and the complete group in A behind each result row. */
    readonly summary: SummaryRun | null;
    /** Expression occurrences executed. */
    readonly occurrences: number;
  };

export type CallRunFields = {
  readonly executed: true;
  /** The child instance this call executed. */
  readonly child: number;
  /** The bound arguments in imported parameter order. */
  readonly arguments: Value[];
  /** The selected labels in port order and the result of each, including one the caller never uses. */
  readonly ports: { readonly label: string; readonly value: Value }[];
  /** Expression occurrences of its value arguments. */
  readonly occurrences: number;
};

function instanceOf(r: RunState, instance: unknown): InstanceState {
  return r.instances[position(instance, r.instances.length, "an instance")]!;
}

function rowsFields(x: InstructionRun): InstructionRunFields {
  return {
    executed: true, value: x.value!, read: x.read, step: x.step, operation: x.operation, values: x.values, summary: x.summary,
    occurrences: x.executed,
  };
}

/**
 * A skipped root instruction returns { executed: false }. An executed call throws RangeError: use
 * runCall for its ports. An executed correction throws RangeError: use runCorrection.
 */
export function runInstruction(run: Run, instruction: number): InstructionRunFields {
  return runInstanceInstruction(run, 0, instruction);
}

/** As for runInstruction, skipped calls are allowed and executed calls require runCall. */
export function runInstanceInstruction(run: Run, instance: number, instruction: number): InstructionRunFields {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const x = inst.instructions[k];
  if (x === null || x === undefined) return { executed: false };
  if (x.correction !== null) throw new RangeError("a correction has three results: use runCorrection");
  if (x.ports !== null) throw new RangeError("a call has one result per selected label: use runCall");
  return rowsFields(x);
}

export type CorrectionRunFields = {
  readonly executed: true;
  /** Its zero-based step of the shared run. */
  readonly step: number;
  /** The genuine Correction: inputs, visits, demands, standing, decisions, occurrences, reads and links. */
  readonly correction: Correction;
  /** survivors, causes and decisions in port order. */
  readonly ports: { readonly label: string; readonly value: Value }[];
  /** Executed rule steps of this correction, which also count toward the run's occurrences. */
  readonly occurrences: number;
};

/** One correct instruction of an instance: skipped, or its step, Correction and three results. */
export function runCorrection(run: Run, instance: number, instruction: number): { readonly executed: false } | CorrectionRunFields {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const c = inst.state.instructions[k]!.correct;
  if (c === null) throw new RangeError("the instruction is not a correction");
  const x = inst.instructions[k];
  if (x === null || x === undefined) return { executed: false };
  return {
    executed: true,
    step: x.step!,
    correction: x.correction!,
    ports: x.ports!.map((value, i) => ({ label: c.labels[i]!, value })),
    occurrences: x.executed,
  };
}

export type DiscoveryRunFields = {
  readonly executed: true;
  /** Its zero-based step of the shared run: follow it with the sharedDiscovery accessors of ../../shared.ts. */
  readonly step: number;
  /** The local slot ordinal of S, its name and its effective global columns in slot order. */
  readonly slot: number;
  readonly name: string;
  readonly columns: number[];
  readonly mode: DiscoverMode;
  /** The seed and role inputs this instance gave it, the reached Set({ref Ref}) and the Set(Pointer) result. */
  readonly seeds: Value;
  readonly roles: Value;
  readonly reached: Value;
  readonly value: Value;
  readonly visits: number;
  readonly demands: number;
};

/**
 * One discover instruction of an instance (docs/alg2/3-62-echoes.md): skipped, or its step, slot,
 * inputs, reached Set and result. A different instruction throws RangeError.
 */
export function runDiscovery(run: Run, instance: number, instruction: number): { readonly executed: false } | DiscoveryRunFields {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const d = inst.state.instructions[k]!.discover;
  if (d === null) throw new RangeError("the instruction is not a discovery");
  const x = inst.instructions[k];
  if (x === null || x === undefined) return { executed: false };
  const y = x.discovery!;
  return {
    executed: true, step: x.step!, slot: d.S, name: inst.state.slots[d.S]!.name, columns: inst.slots[d.S]!.columns.slice(), mode: d.mode,
    seeds: y.seeds, roles: y.roles, reached: y.reached, value: y.value, visits: y.visits.length, demands: y.discovery.length,
  };
}

/** One call instruction of an instance: skipped, or its child, bound arguments and selected results. */
export function runCall(run: Run, instance: number, instruction: number): { readonly executed: false } | CallRunFields {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const c = inst.state.instructions[k]!.call;
  if (c === null) throw new RangeError("the instruction is not a call");
  const x = inst.instructions[k];
  if (x === null || x === undefined) return { executed: false };
  return {
    executed: true,
    child: x.child,
    arguments: x.arguments!.slice(),
    ports: x.ports!.map((value, i) => ({ label: c.labels[i]!, value })),
    occurrences: x.executed,
  };
}

/**
 * The List and Set item links of value argument `argument` of call instruction `instruction` of an
 * executed instance (docs/alg2/3-54-call-items.md). Checked in order: the run, then the meter
 * (TypeError); the instance, the instruction, that it is a call and the argument's position in the
 * imported parameter sequence (RangeError); a relation argument (TypeError: it has an operand
 * link). A skipped call then gives null with no evaluation and no charge. Otherwise one evaluation
 * of the written expression at [2, argument, 2] of the call operation, in the caller, with the
 * caller's own bound value parameters and no current row (see prepareArgumentItems of ../../value.ts).
 */
export function runArgumentItems(
  run: Run, instance: number, instruction: number, argument: number, meter: ExpressionWork = new ExpressionWork(),
): ItemInspection<"call"> | null {
  const r = openRun(run);
  ExpressionWork.valueMeter(meter);
  const inst = instanceOf(r, instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const c = inst.state.instructions[k]!.call;
  if (c === null) throw new RangeError("the instruction is not a call");
  const a = c.arguments[position(argument, c.arguments.length, "an argument")]!;
  if (a.expression === null) throw new TypeError("a relation argument has an operand link, not an expression");
  if (inst.instructions[k] === null || inst.instructions[k] === undefined) return null;
  return prepareArgumentItems(argumentKey, a.expression, boundByName(inst.state, inst.arguments), meter, {
    instance: instance as number, instruction: k, argument: argument as number, name: a.name,
  });
}

/** The value an operand of an executed root instruction received: an argument or an earlier result. */
export function runOperand(run: Run, instruction: number, operand: number): Value {
  return runInstanceOperand(run, 0, instruction, operand);
}

/** The value an operand of an executed instruction of an instance received. */
export function runInstanceOperand(run: Run, instance: number, instruction: number, operand: number): Value {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  if (inst.instructions[k] === null) throw new RangeError("the instruction did not run");
  const links = inst.state.instructions[k]!.operands;
  const link = links[position(operand, links.length, "an operand")]!;
  if (link.kind === "parameter") return inst.arguments[link.parameter]!;
  const r = inst.instructions[link.instruction]!;
  return r.ports === null ? r.value! : r.ports[link.port]!;
}

/**
 * The operand of exists site `site` of test `test` of a correct instruction of an instance
 * (docs/alg2/3-48-program-grants.md, item 4): its operand position (2 + appearance), its link and the
 * Value it received in this instance, or null for a site of another kind. The instruction need not
 * have run for the link; the Value needs it. Bad positions throw RangeError. Constant work.
 */
export function runExistsOperand(
  run: Run, instance: number, instruction: number, test: number, site: number,
): { readonly operand: number; readonly link: OperandLink; readonly value: Value | null } | null {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const ins = inst.state.instructions[k]!;
  if (ins.correct === null) throw new RangeError("the instruction is not a correction");
  const j = ruleOperand(ins.correct.rule, test, site);
  if (j === null) return null;
  const operand = 2 + j;
  const value = inst.instructions[k] === null ? null : runInstanceOperand(run, instance, k, operand);
  return { operand, link: copyLink(ins.operands[operand]!), value };
}

/**
 * The operand of correlate site `site` of test `test` of a correct instruction of an instance
 * (docs/alg2/3-49-program-correlate.md, item 3): its operand position (2 + appearance, numbered with
 * the exists operands), its link and the Value it received in this instance, or null for a site of
 * another kind. The instruction need not have run for the link; the Value needs it. Bad positions
 * throw RangeError. Constant work.
 */
export function runCorrelateOperand(
  run: Run, instance: number, instruction: number, test: number, site: number,
): { readonly operand: number; readonly link: OperandLink; readonly value: Value | null } | null {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const ins = inst.state.instructions[k]!;
  if (ins.correct === null) throw new RangeError("the instruction is not a correction");
  const j = ruleCorrelateOperand(ins.correct.rule, test, site);
  if (j === null) return null;
  const operand = 2 + j;
  const value = inst.instructions[k] === null ? null : runInstanceOperand(run, instance, k, operand);
  return { operand, link: copyLink(ins.operands[operand]!), value };
}

/**
 * The passed sequence of strict steps, possibly empty. A run with a correction or discovery has no Sequence: its
 * steps belong to one shared run, so this throws TypeError (use runShared).
 */
export function runSequence(run: Run): Sequence {
  const r = openRun(run);
  if (r.sequence === null) throw new TypeError("a run with a correction, discovery or probe has a shared run: use runShared");
  return r.sequence;
}

/**
 * The sealed shared run of a run with a correction or discovery (docs/alg2/3-46-handoff.md, "Follow one result
 * back to the stores"): its steps in execution order, the same numbering as runStepInstance, and
 * every entry and use in both directions through ../../shared.ts. A run without a correction or discovery throws
 * TypeError (use runSequence).
 */
export function runShared(run: Run): SharedRun {
  const r = openRun(run);
  if (r.shared === null) throw new TypeError("a run without a correction, discovery or probe has a Sequence: use runSequence");
  return r.shared;
}

/**
 * The kind of a zero-based step: a strict read, a correction, a discovery (docs/alg2/3-62-echoes.md)
 * or a probe (docs/alg2/3-64-ready.md).
 */
export function runStepKind(run: Run, step: number): "read" | "correct" | "discover" | "probe" {
  const r = openRun(run);
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const op = r.instances[instance]!.state.instructions[instruction]!.operation;
  return op === "correct" || op === "discover" || op === "probe" ? op : "read";
}

/**
 * An executed probe (docs/alg2/3-64-ready.md) at a zero-based step: its index, keys, effective slot
 * (local ordinal and global columns), component names, local Demands of probe entries, the 3.22
 * report relation and the entry of each local demand (direct lookups through ../../shared.ts). Any
 * other step throws TypeError; a bad step RangeError.
 */
export function runProbe(run: Run, step: number): {
  readonly index: IndexName; readonly keys: Value; readonly slot: number; readonly columns: number[]; readonly names: string[];
  readonly demands: import("../../demands.ts").Demands; readonly reports: import("../../probe.ts").ProbeReports; readonly entries: number[];
} {
  const r = openRun(run);
  if (Object.is(step, -0)) throw new RangeError("a probe step cannot be negative zero");
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const inst = r.instances[instance]!;
  const ins = inst.state.instructions[instruction]!;
  if (ins.operation !== "probe") throw new TypeError("the step is not a probe");
  const x = inst.instructions[instruction]!.probe!;
  return {
    index: x.index, keys: x.keys, slot: ins.slot!, columns: x.slot.slice(), names: x.names.slice(), demands: x.demands, reports: x.reports,
    entries: Array.from(x.entries),
  };
}

/** The local slot ordinals of a correction step: S, H and P. A read step throws TypeError (use runStepSlot). */
export function runStepSlots(run: Run, step: number): { readonly S: number; readonly H: number; readonly P: number } {
  const r = openRun(run);
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const c = r.instances[instance]!.state.instructions[instruction]!.correct;
  if (c === null) throw new TypeError("a read or discovery step has one slot: use runStepSlot or runDiscovery");
  return { S: c.S, H: c.H, P: c.P };
}

/** Where one local demand of a step sits: its local slot ordinal, the position in that slot, the global column and its name. */
export interface DemandSlotFields {
  readonly slot: number;
  readonly position: number;
  readonly column: number;
  readonly name: string;
}

/**
 * One local demand of a step by kind (docs/alg2/3-46-handoff.md): a read's demand i × c + j, a
 * probe's demand in the same order, a discovery's demand or a correction's incoming, endpoint
 * or source demand. An unknown kind throws TypeError. A kind the step lacks or a bad position
 * throws RangeError.
 */
export function runDemandSlot(run: Run, step: number, kind: SharedKind, demand: number): DemandSlotFields {
  const r = openRun(run);
  if (typeof kind !== "string" || !(["read", "incoming", "endpoint", "source", "discovery", "probe"] as const).includes(kind)) {
    throw new TypeError("the kind is read, incoming, endpoint, source, discovery or probe");
  }
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const inst = r.instances[instance]!;
  const ins = inst.state.instructions[instruction]!;
  const fields = (slot: number, at: number): DemandSlotFields => {
    const column = inst.slots[slot]!.columns[at]!;
    return { slot, position: at, column, name: r.names[column]! };
  };
  if (ins.discover !== null) {
    // docs/alg2/3-62-echoes.md: demand (visit × r + role) × |S| + j sits at position j of S.
    if (kind !== "discovery") throw new RangeError("a discovery step has only discovery demands");
    const x = inst.instructions[instruction]!.discovery!;
    return fields(ins.discover.S, position(demand, x.discovery.length, "a demand") % x.S.length);
  }
  if (kind === "discovery") throw new RangeError("only a discovery step has discovery demands");
  if (ins.operation === "probe") {
    // docs/alg2/3-64-ready.md: probe demand i × c + j sits at position j of its slot.
    if (kind !== "probe") throw new RangeError("a probe step has only probe demands");
    if (Object.is(step, -0) || Object.is(demand, -0)) throw new RangeError("a probe position cannot be negative zero");
    const width = inst.slots[ins.slot!]!.columns.length;
    return fields(ins.slot!, position(demand, r.stepKeys[step]! * width, "a demand") % width);
  }
  if (kind === "probe") throw new RangeError("only a probe step has probe demands");
  if (ins.correct === null) {
    if (kind !== "read") throw new RangeError("a read step has only read demands");
    const width = inst.slots[ins.slot!]!.columns.length;
    return fields(ins.slot!, position(demand, r.stepKeys[step]! * width, "a demand") % width);
  }
  if (kind === "read") throw new RangeError("a correction has incoming, endpoint and source demands");
  const c = ins.correct;
  const correction = inst.instructions[instruction]!.correction!;
  if (kind === "incoming") return fields(c.S, correctionDemandOf(correction, demand).component);
  if (kind === "endpoint") {
    const d = correctionReadOf(correction, demand);
    const index = correctionRead(correction, d.read).index;
    return fields(index === "body" ? c.H : c.P, d.component);
  }
  return fields(c.S, correctionSourceReadOf(correction, demand).component);
}

/** The instruction behind a zero-based sequence step, within its instance. */
export function runStepInstruction(run: Run, step: number): number {
  const r = openRun(run);
  return r.steps[position(step, r.steps.length, "a step")]![1];
}

/** The instance behind a zero-based sequence step. */
export function runStepInstance(run: Run, step: number): number {
  const r = openRun(run);
  return r.steps[position(step, r.steps.length, "a step")]![0];
}

/** The number of executed instances, the root included, numbered in execution order. */
export function runInstances(run: Run): number {
  return openRun(run).instances.length;
}

export interface InstanceFields {
  /** The checked program of this instance. Instances of one body share it. */
  readonly plan: ProgramPlan;
  /** The parent instance and the call instruction there, or null at the root. */
  readonly parent: number | null;
  readonly call: number | null;
  /** The call instruction positions from the root. */
  readonly path: number[];
  /** The bound arguments by parameter position. */
  readonly arguments: Value[];
  /** [child slot, caller slot] names of the call, in slot order; empty at the root. */
  readonly sources: [string, string][];
  /** The requested output labels in declaration order: the root's selection or the call's selected labels. */
  readonly requested: string[];
  /** The requested results in declaration order. */
  readonly results: RunResult[];
}

/** One executed instance by number. */
export function runInstance(run: Run, instance: number): InstanceFields {
  const r = openRun(run);
  const inst = instanceOf(r, instance);
  let sources: [string, string][] = [];
  if (inst.parent >= 0) {
    const parent = r.instances[inst.parent]!;
    const c = parent.state.instructions[inst.call]!.call!;
    sources = c.sources.map((x) => [x.child, parent.state.slots[x.caller]!.name]);
  }
  return {
    plan: inst.plan,
    parent: inst.parent < 0 ? null : inst.parent,
    call: inst.call < 0 ? null : inst.call,
    path: inst.path.slice(),
    arguments: inst.arguments.slice(),
    sources,
    requested: inst.results.map((x) => x.label),
    results: inst.results.map((x) => ({ label: x.label, output: x.output, value: x.value })),
  };
}

/** The child instance of an executed call of an instance. */
export function runChild(run: Run, instance: number, instruction: number): number {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const child = inst.children[k]!;
  if (child < 0) throw new RangeError("the instruction is not an executed call");
  return child;
}

/** The instance at a path of call instruction positions from the root, walked one call at a time. */
export function runInstanceAt(run: Run, path: readonly number[]): number {
  if (!Array.isArray(path)) throw new TypeError("a path is an array of instruction positions");
  const n = arrayLength(path);
  let id = 0;
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(path, i)) throw new TypeError("a path has a missing entry");
    id = runChild(run, id, path[i] as number);
  }
  return id;
}

// ---------------------------------------------------------------------------------------------
// Slots, steps and entries (docs/alg2/3-42-slots.md). Each answer is a direct lookup by position.

/** The number of local slots of an executed instance, unused ones included. */
export function runSlots(run: Run, instance: number): number {
  return instanceOf(openRun(run), instance).slots.length;
}

export interface SlotFields {
  /** The local slot name; the requested position is its declaration ordinal. */
  readonly name: string;
  /** The immediate mapping at the call that entered this instance, or null at the root. */
  readonly mapping: { readonly parent: number; readonly call: number; readonly caller: number; readonly callerName: string } | null;
  /** The root slot this binding derives from, by ordinal and name. */
  readonly root: number;
  readonly rootName: string;
  /** The flattened components: global table positions in slot order, and their names. */
  readonly components: number[];
  readonly names: string[];
}

/** One local slot of an executed instance: its mapping, root slot and ordered components. Fresh copies. */
export function runSlot(run: Run, instance: number, slot: number): SlotFields {
  const r = openRun(run);
  const inst = instanceOf(r, instance);
  const b = inst.slots[position(slot, inst.slots.length, "a slot")]!;
  const parent = inst.parent >= 0 ? r.instances[inst.parent]! : null;
  return {
    name: inst.state.slots[slot]!.name,
    mapping: parent === null ? null : { parent: inst.parent, call: inst.call, caller: b.caller, callerName: parent.state.slots[b.caller]!.name },
    root: b.root,
    rootName: r.instances[0]!.state.slots[b.root]!.name,
    components: b.columns.slice(),
    names: b.columns.map((c) => r.names[c]!),
  };
}

/** A correction step has three slots and kinds of demand: the single-slot accessors refuse it. */
export function readStep(r: RunState, step: unknown): readonly [number, number] {
  const at = r.steps[position(step, r.steps.length, "a step")]!;
  const ins = r.instances[at[0]]!.state.instructions[at[1]]!;
  if (ins.correct !== null) {
    throw new TypeError("a correction step has slots S, H and P and kinds of demand: use runStepSlots and runDemandSlot");
  }
  if (ins.discover !== null) throw new TypeError("a discovery step has discovery demands: use runDiscovery and runDemandSlot");
  return at;
}

/** The local slot ordinal behind a zero-based read step: its read's slot within its instance. A correction step throws TypeError. */
export function runStepSlot(run: Run, step: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  return r.instances[instance]!.state.instructions[instruction]!.slot!;
}

/** The global table position behind one local demand of a step: demand i × c + j uses slot column j. */
export function runStepColumn(run: Run, step: number, demand: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  const inst = r.instances[instance]!;
  const slot = inst.slots[inst.state.instructions[instruction]!.slot!]!.columns;
  const keys = r.stepKeys[step]!;
  return slot[position(demand, keys * slot.length, "a demand") % slot.length]!;
}

/** The component names of the table, in table order. A fresh copy. */
export function runColumns(run: Run): string[] {
  return openRun(run).names.slice();
}

/** The number of distinct entries, numbered by first use. */
export function runEntries(run: Run): number {
  const r = openRun(run);
  return r.shared === null ? r.entries.length : sharedEntries(r.shared);
}

/**
 * One entry: its global table column and every (step, demand) use in order. Fresh copies. A run
 * with a correction or discovery qualifies each use by kind: this throws TypeError there (use runShared with
 * sharedEntryFields and sharedUses).
 */
export function runEntry(run: Run, entry: number): { readonly column: number; readonly name: string; readonly uses: [step: number, demand: number][] } {
  const r = openRun(run);
  if (r.shared !== null) throw new TypeError("a run with a correction or discovery qualifies each use by kind: use runShared");
  const e = r.entries[position(entry, r.entries.length, "an entry")]!;
  return { column: e.column, name: r.names[e.column]!, uses: e.uses.map(([t, d]) => [t, d]) };
}
