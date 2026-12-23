// Test runners and trace inspection helpers composed over live ProgramRun and runObservedIn.

import { Unimplemented, type Limits } from "../../src/limits.ts";
import {
  type ItemInspection, type OperationRun, ruleCorrelateOperand, ruleOperand,
  type SummaryRun, type Value, type ValuesRun,
} from "../../src/value.ts";
import type { Column } from "../../src/internal/acquire.ts";
import { Budget, freshBudget } from "../../src/internal/budget.ts";
import type { Correction } from "../../src/internal/correct.ts";
import type { Demands } from "../../src/internal/demands.ts";
import type { ProbeReports } from "../../src/internal/probe.ts";
import { type ColumnPrefix, type Cutoff, type IndexName, prefixItems, prefixRevision } from "../../src/internal/request.ts";
import { Reader } from "../../src/internal/restricted.ts";
import type { Sequence } from "../../src/internal/sequence.ts";
import { sharedEntries, type SharedRun } from "../../src/internal/shared-api.ts";
import type { StrictRead } from "../../src/internal/strict.ts";
import { prepareArgumentItems } from "../../src/internal/value/item.ts";
import { type ContextColumn, runObservedIn } from "../../src/internal/program.ts";
import type { Assignment, Clock, Decision, Restriction } from "../../src/internal/program/binding.ts";
import { copyLink, position } from "../../src/internal/program/plan-fields.ts";
import {
  boundByName, type DeclaredState, type DiscoverMode, type InstanceState,
  type InstructionRun, openGraph, openPlan, openRun, type OperandLink, type ProgramGraph,
  type ProgramPlan, type ProgramRun, type RunProgramResult, type RunState, type SlotBinding,
} from "../../src/internal/program/state.ts";
type ContextState = NonNullable<ReturnType<typeof openRun>["context"]>;
import {
  correctionDemandOf, correctionRead, correctionReadOf, correctionSourceReadOf,
} from "./correct.ts";
import type { SharedKind } from "./shared.ts";
import type { RunResult } from "../../src/internal/program/run-fields.ts";

export type { RunProgramResult };

const DEFAULT_TRUST = Object.freeze({ authority: Uint8Array.of(0x54), choice: Uint8Array.of(0x01) });
const contextRuns = new WeakSet<ProgramRun>();
const nonContextRuns = new WeakSet<ProgramRun>();

function stripExecutionObserve(d: Decision): Decision {
  if (d.kind === "execution") {
    return Object.freeze({ kind: d.kind, path: d.path, pin: d.pin, selection: d.selection });
  }
  return d;
}

export function runContextIn(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  budget: Budget = new Budget(),
): RunProgramResult {
  const wrapped = typeof decide === "function"
    ? (d: Decision) => (decide as (d: Decision) => unknown)(stripExecutionObserve(d))
    : decide;
  const r = runObservedIn(plan, args, selection, [], "answer", clock, table, assignments, restrictions, wrapped, budget);
  if (!r.ok) return { ok: false, reason: r.reason, site: r.site };
  contextRuns.add(r.run);
  return { ok: true, run: r.run };
}

function liftTable(table: unknown): unknown {
  if (!Array.isArray(table)) return table;
  return table.map((col) => {
    if (typeof col !== "object" || col === null) return col;
    const extra: PropertyDescriptorMap = {};
    if (!("generation" in col)) extra.generation = { value: 2, enumerable: true };
    if (!("profile" in col)) extra.profile = { value: "preview.1", enumerable: true };
    if (!("trust" in col)) extra.trust = { value: DEFAULT_TRUST, enumerable: true };
    return Object.keys(extra).length === 0 ? col : Object.create(col, extra);
  });
}

export function runSlotsIn(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  budget: Budget = new Budget(),
): RunProgramResult {
  if (clock !== null && typeof clock !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  const r = runObservedIn(plan, args, selection, [], "answer", clock, liftTable(table), assignments, [], () => true, budget);
  if (!r.ok) return { ok: false, reason: r.reason, site: r.site };
  nonContextRuns.add(r.run);
  return { ok: true, run: r.run };
}

export function runProgramIn(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  budget: Budget = new Budget(),
): RunProgramResult {
  if (clock !== null && typeof clock !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  const graph = openGraph(plan);
  const s = graph !== null ? graph.bodies[0]!.state : openPlan(plan);
  if (graph === null && s.imports.length > 0) {
    return { ok: false, reason: "invalid-program", site: Object.freeze([Object.freeze(["imports", 0] as const)]) };
  }
  if (s.slots.length > 1) throw new Unimplemented("a root with several slots needs named assignments");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const assignments = s.slots.length === 1
    ? [[s.slots[0]!.name, columns.map((_, i) => i)]]
    : columns.length > 0
      ? [["__unexpected_columns__", [0]]]
      : [];
  const r = runObservedIn(plan, args, selection, [], "answer", clock, liftTable(columns), assignments, [], () => true, budget);
  if (!r.ok) return { ok: false, reason: r.reason, site: r.site };
  nonContextRuns.add(r.run);
  return { ok: true, run: r.run };
}

export function runProgram(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  columns: readonly Column[],
  limits?: Limits,
): RunProgramResult {
  return runProgramIn(plan, args, selection, at, columns, freshBudget(limits));
}

export function runProgramSlots(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  table: readonly Column[],
  assignments: readonly Assignment[],
  limits?: Limits,
): RunProgramResult {
  return runSlotsIn(plan, args, selection, at, table, assignments, freshBudget(limits));
}

export function runProgramContext(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  clock: Clock,
  table: readonly ContextColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  limits?: Limits,
): RunProgramResult {
  return runContextIn(plan, args, selection, clock, table, assignments, restrictions, decide, freshBudget(limits));
}

export type InstructionRunFields =
  | { readonly executed: false }
  | {
    readonly executed: true;
    readonly value: Value;
    readonly read: StrictRead | null;
    readonly step: number | null;
    readonly operation: OperationRun | null;
    readonly values: ValuesRun | null;
    readonly summary: SummaryRun | null;
  };

export type CallRunFields = {
  readonly executed: true;
  readonly child: number;
  readonly arguments: Value[];
  readonly ports: { readonly label: string; readonly value: Value }[];
};

function instanceOf(r: RunState, instance: unknown): InstanceState {
  return r.instances[position(instance, r.instances.length, "an instance")]!;
}

function rowsFields(x: InstructionRun): InstructionRunFields {
  return {
    executed: true, value: x.value!, read: x.read, step: x.step, operation: x.operation, values: x.values, summary: x.summary,
  };
}

export function runInstruction(run: ProgramRun, instruction: number): InstructionRunFields {
  return runInstanceInstruction(run, 0, instruction);
}

export function runInstanceInstruction(run: ProgramRun, instance: number, instruction: number): InstructionRunFields {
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
  readonly step: number;
  readonly correction: Correction;
  readonly ports: { readonly label: string; readonly value: Value }[];
};

export function runCorrection(run: ProgramRun, instance: number, instruction: number): { readonly executed: false } | CorrectionRunFields {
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
  };
}

export type DiscoveryRunFields = {
  readonly executed: true;
  readonly step: number;
  readonly slot: number;
  readonly name: string;
  readonly columns: number[];
  readonly mode: DiscoverMode;
  readonly seeds: Value;
  readonly roles: Value;
  readonly reached: Value;
  readonly value: Value;
  readonly visits: number;
  readonly demands: number;
};

export function runDiscovery(run: ProgramRun, instance: number, instruction: number): { readonly executed: false } | DiscoveryRunFields {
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

export function runCall(run: ProgramRun, instance: number, instruction: number): { readonly executed: false } | CallRunFields {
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
  };
}

export function runArgumentItems(
  run: ProgramRun, instance: number, instruction: number, argument: number,
): ItemInspection<"call"> | null {
  const r = openRun(run);
  const inst = instanceOf(r, instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const c = inst.state.instructions[k]!.call;
  if (c === null) throw new RangeError("the instruction is not a call");
  const a = c.arguments[position(argument, c.arguments.length, "an argument")]!;
  if (a.expression === null) throw new TypeError("a relation argument has an operand link, not an expression");
  if (inst.instructions[k] === null || inst.instructions[k] === undefined) return null;
  return prepareArgumentItems(a.expression, boundByName(inst.state, inst.arguments), {
    instance, instruction: k, argument, name: a.name,
  });
}

export function runOperand(run: ProgramRun, instruction: number, operand: number): Value {
  return runInstanceOperand(run, 0, instruction, operand);
}

export function runInstanceOperand(run: ProgramRun, instance: number, instruction: number, operand: number): Value {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  if (inst.instructions[k] === null) throw new RangeError("the instruction did not run");
  const links = inst.state.instructions[k]!.operands;
  const link = links[position(operand, links.length, "an operand")]!;
  if (link.kind === "parameter") return inst.arguments[link.parameter]!;
  const r = inst.instructions[link.instruction]!;
  return r.ports === null ? r.value! : r.ports[link.port]!;
}

export function runExistsOperand(
  run: ProgramRun, instance: number, instruction: number, test: number, site: number,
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

export function runCorrelateOperand(
  run: ProgramRun, instance: number, instruction: number, test: number, site: number,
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

export function runSequence(run: ProgramRun): Sequence {
  const r = openRun(run);
  if (r.sequence === null) throw new TypeError("a run with a correction, discovery or probe has a shared run: use runShared");
  return r.sequence;
}

export function runShared(run: ProgramRun): SharedRun {
  const r = openRun(run);
  if (r.shared === null) throw new TypeError("a run without a correction, discovery or probe has a Sequence: use runSequence");
  return r.shared;
}

export function runStepKind(run: ProgramRun, step: number): "read" | "correct" | "discover" | "probe" {
  const r = openRun(run);
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const op = r.instances[instance]!.state.instructions[instruction]!.operation;
  return op === "correct" || op === "discover" || op === "probe" ? op : "read";
}

export function runProbe(run: ProgramRun, step: number): {
  readonly index: IndexName; readonly keys: Value; readonly slot: number; readonly columns: number[]; readonly names: string[];
  readonly demands: Demands; readonly reports: ProbeReports; readonly entries: number[];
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

export function runStepSlots(run: ProgramRun, step: number): { readonly S: number; readonly H: number; readonly P: number } {
  const r = openRun(run);
  const [instance, instruction] = r.steps[position(step, r.steps.length, "a step")]!;
  const c = r.instances[instance]!.state.instructions[instruction]!.correct;
  if (c === null) throw new TypeError("a read or discovery step has one slot: use runStepSlot or runDiscovery");
  return { S: c.S, H: c.H, P: c.P };
}

export interface DemandSlotFields {
  readonly slot: number;
  readonly position: number;
  readonly column: number;
  readonly name: string;
}

export function runDemandSlot(run: ProgramRun, step: number, kind: SharedKind, demand: number): DemandSlotFields {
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
    if (kind !== "discovery") throw new RangeError("a discovery step has only discovery demands");
    const x = inst.instructions[instruction]!.discovery!;
    return fields(ins.discover.S, position(demand, x.discovery.length, "a demand") % x.S.length);
  }
  if (kind === "discovery") throw new RangeError("only a discovery step has discovery demands");
  if (ins.operation === "probe") {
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

export function runStepInstruction(run: ProgramRun, step: number): number {
  const r = openRun(run);
  return r.steps[position(step, r.steps.length, "a step")]![1];
}

export function runStepInstance(run: ProgramRun, step: number): number {
  const r = openRun(run);
  return r.steps[position(step, r.steps.length, "a step")]![0];
}

export interface InstanceFields {
  readonly plan: ProgramPlan;
  readonly parent: number | null;
  readonly call: number | null;
  readonly path: number[];
  readonly arguments: Value[];
  readonly sources: [string, string][];
  readonly requested: string[];
  readonly results: RunResult[];
}

export function runInstance(run: ProgramRun, instance: number): InstanceFields {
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

export function runChild(run: ProgramRun, instance: number, instruction: number): number {
  const inst = instanceOf(openRun(run), instance);
  const k = position(instruction, inst.instructions.length, "an instruction");
  const child = inst.children[k]!;
  if (child < 0) throw new RangeError("the instruction is not an executed call");
  return child;
}

export function runInstanceAt(run: ProgramRun, path: readonly number[]): number {
  if (!Array.isArray(path)) throw new TypeError("a path is an array of instruction positions");
  let id = 0;
  for (let i = 0; i < path.length; i += 1) {
    id = runChild(run, id, path[i] as number);
  }
  return id;
}

export function runSlots(run: ProgramRun, instance: number): number {
  return instanceOf(openRun(run), instance).slots.length;
}

export interface SlotFields {
  readonly name: string;
  readonly mapping: { readonly parent: number; readonly call: number; readonly caller: number; readonly callerName: string } | null;
  readonly root: number;
  readonly rootName: string;
  readonly components: number[];
  readonly names: string[];
}

export function runSlot(run: ProgramRun, instance: number, slot: number): SlotFields {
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

function readStep(r: RunState, step: unknown): readonly [number, number] {
  const at = r.steps[position(step, r.steps.length, "a step")]!;
  const ins = r.instances[at[0]]!.state.instructions[at[1]]!;
  if (ins.correct !== null) {
    throw new TypeError("a correction step has slots S, H and P and kinds of demand: use runStepSlots and runDemandSlot");
  }
  if (ins.discover !== null) throw new TypeError("a discovery step has discovery demands: use runDiscovery and runDemandSlot");
  return at;
}

export function runStepSlot(run: ProgramRun, step: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  return r.instances[instance]!.state.instructions[instruction]!.slot!;
}

export function runStepColumn(run: ProgramRun, step: number, demand: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  const inst = r.instances[instance]!;
  const slot = inst.slots[inst.state.instructions[instruction]!.slot!]!.columns;
  const keys = r.stepKeys[step]!;
  return slot[position(demand, keys * slot.length, "a demand") % slot.length]!;
}

export function runColumns(run: ProgramRun): string[] {
  return openRun(run).names.slice();
}

export function runEntries(run: ProgramRun): number {
  const r = openRun(run);
  return r.shared === null ? r.entries.length : sharedEntries(r.shared);
}

export function runEntry(run: ProgramRun, entry: number): { readonly column: number; readonly name: string; readonly uses: [step: number, demand: number][] } {
  const r = openRun(run);
  if (r.shared !== null) throw new TypeError("a run with a correction or discovery qualifies each use by kind: use runShared");
  const e = r.entries[position(entry, r.entries.length, "an entry")]!;
  return { column: e.column, name: r.names[e.column]!, uses: e.uses.map(([t, d]) => [t, d]) };
}

function contextOf(run: ProgramRun): ContextState {
  if (nonContextRuns.has(run)) throw new TypeError("only a run with a supplied context has declared instances and decisions");
  return openRun(run).context;
}

function copyDecision(d: Decision, stripObserve: boolean): Decision {
  switch (d.kind) {
    case "execution": {
      if (stripObserve || d.candidates === undefined) return { kind: d.kind, path: d.path.slice(), pin: d.pin, selection: d.selection.slice() };
      const observed = { kind: d.kind, path: d.path.slice(), pin: d.pin, selection: d.selection.slice(), level: d.level!, candidates: d.candidates.slice() };
      if (d.publications === undefined) return observed;
      const authorized = { ...observed, batch: d.batch!, publications: d.publications.map((x) => ({ path: x.path.slice(), ref: x.ref })) };
      return d.recordCalls === undefined ? authorized : { ...authorized, recordCalls: d.recordCalls };
    }
    case "slot": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal, columns: d.columns.slice(), parents: d.parents === null ? null : d.parents.slice() };
    case "argument": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal };
    case "key":
    case "probe": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal, slot: d.slot, columns: d.columns.slice() };
    case "correction": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal, slots: d.slots.map((b) => ({ slot: b.slot, columns: b.columns.slice() })) };
    case "discovery": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal, slot: d.slot, columns: d.columns.slice() };
    case "parts": return { kind: d.kind, path: d.path.slice(), ordinal: d.ordinal, slot: d.slot, columns: d.columns.slice() };
  }
}

export function runDecisions(run: ProgramRun): number {
  return contextOf(run).decisions.length;
}

export function runDecision(run: ProgramRun, decision: number): Decision {
  const c = contextOf(run);
  return copyDecision(c.decisions[position(decision, c.decisions.length, "a decision")]!, contextRuns.has(run));
}

export function runDeclaredInstances(run: ProgramRun): number {
  return contextOf(run).declared.length;
}

export interface DeclaredFields {
  readonly plan: ProgramPlan;
  readonly parent: number | null;
  readonly call: number | null;
  readonly path: number[];
  readonly executed: number | null;
}

function declaredOf(c: ContextState, d: unknown): DeclaredState {
  return c.declared[position(d, c.declared.length, "a declared instance")]!;
}

export function runDeclared(run: ProgramRun, declared: number): DeclaredFields {
  const x = declaredOf(contextOf(run), declared);
  return {
    plan: x.plan,
    parent: x.parent < 0 ? null : x.parent,
    call: x.call < 0 ? null : x.call,
    path: x.path.slice(),
    executed: x.executed < 0 ? null : x.executed,
  };
}

export function runDeclaredChild(run: ProgramRun, declared: number, instruction: number): number {
  const x = declaredOf(contextOf(run), declared);
  const child = x.children[position(instruction, x.children.length, "an instruction")]!;
  if (child < 0) throw new RangeError("the instruction is not a call");
  return child;
}

export function runDeclaredAt(run: ProgramRun, path: readonly number[]): number {
  const c = contextOf(run);
  if (!Array.isArray(path)) throw new TypeError("a path is an array of instruction positions");
  let d = 0;
  for (let i = 0; i < path.length; i += 1) {
    const x = c.declared[d]!;
    const child = x.children[position(path[i], x.children.length, "an instruction")]!;
    if (child < 0) throw new RangeError("the instruction is not a call");
    d = child;
  }
  return d;
}

export function runInstanceDeclared(run: ProgramRun, instance: number): number {
  const c = contextOf(run);
  return c.records[position(instance, c.records.length, "an instance")]!;
}

export interface BindingFields {
  readonly name: string;
  readonly mapping: { readonly parent: number; readonly call: number; readonly caller: number; readonly callerName: string } | null;
  readonly root: number;
  readonly rootName: string;
  readonly components: number[];
  readonly names: string[];
  readonly parents: number[] | null;
  readonly restriction: number | null;
}

function bindingOf(c: ContextState, declared: unknown, slot: unknown): { x: DeclaredState; j: number; b: SlotBinding } {
  const x = declaredOf(c, declared);
  const j = position(slot, x.slots.length, "a slot");
  return { x, j, b: x.slots[j]! };
}

export function runBinding(run: ProgramRun, declared: number, slot: number): BindingFields {
  const c = contextOf(run);
  const { x, j, b } = bindingOf(c, declared, slot);
  const up = x.parent < 0 ? null : c.declared[x.parent]!;
  return {
    name: x.state.slots[j]!.name,
    mapping: up === null ? null : { parent: x.parent, call: x.call, caller: b.caller, callerName: up.state.slots[b.caller]!.name },
    root: b.root,
    rootName: c.declared[0]!.state.slots[b.root]!.name,
    components: b.columns.slice(),
    names: b.columns.map((k) => c.columns[k]!.name),
    parents: up === null ? null : b.parents === null ? b.columns.map((_, i) => i) : b.parents.slice(),
    restriction: b.restriction < 0 ? null : b.restriction,
  };
}

export interface ComponentFields {
  readonly column: number;
  readonly name: string;
  readonly generation: number;
  readonly profile: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: Cutoff[];
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
  readonly parent: number | null;
  readonly narrowed: boolean;
}

function decodePrefix(prefix: ColumnPrefix): {
  readonly source: Uint8Array; readonly revision: Uint8Array; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[];
} {
  const items = prefixItems(prefix);
  const source = new Reader(items.source).bstr()!;
  const revision = prefixRevision(prefix);
  const sc = new Reader(items.scope);
  const boundary = sc.bstr()!;
  const count = sc.arrayHead()!;
  const cutoffs: Cutoff[] = [];
  for (let i = 0; i < count; i += 1) {
    sc.arrayHead();
    const op = sc.smallUint()!;
    const time = sc.integer()!;
    const untimed = sc.bool()!;
    cutoffs.push([op, time, untimed] as const);
  }
  return { source, revision, boundary, cutoffs };
}

export function runComponent(run: ProgramRun, declared: number, slot: number, component: number): ComponentFields {
  const c = contextOf(run);
  const { x, b } = bindingOf(c, declared, slot);
  const i = position(component, b.columns.length, "a component");
  const k = b.columns[i]!;
  const col = c.columns[k]!;
  const parent = x.parent < 0 ? null : b.parents === null ? i : b.parents[i]!;
  const narrowed = parent !== null && b.parents !== null && c.declared[x.parent]!.slots[b.caller]!.columns[parent] !== k;
  return {
    column: k,
    name: col.name,
    generation: col.generation,
    profile: col.profile,
    ...decodePrefix(col.prefix),
    trust: { authority: col.trust.authority.slice(), choice: col.trust.choice.slice() },
    parent,
    narrowed,
  };
}

export function runDerivation(run: ProgramRun, declared: number, slot: number, component: number): [declared: number, slot: number, component: number][] {
  const c = contextOf(run);
  let { x, j, b } = bindingOf(c, declared, slot);
  let d = position(declared, c.declared.length, "a declared instance");
  let i = position(component, b.columns.length, "a component");
  const out: [number, number, number][] = [[d, j, i]];
  while (x.parent >= 0) {
    i = b.parents === null ? i : b.parents[i]!;
    j = b.caller;
    d = x.parent;
    x = c.declared[d]!;
    b = x.slots[j]!;
    out.push([d, j, i]);
  }
  return out;
}

export function runStepPosition(run: ProgramRun, step: number, demand: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  const inst = r.instances[instance]!;
  const width = inst.slots[inst.state.instructions[instruction]!.slot!]!.columns.length;
  return position(demand, r.stepKeys[step]! * width, "a demand") % width;
}

export function runRestrictions(run: ProgramRun): number {
  return contextOf(run).restrictions.length;
}

export function runRestriction(run: ProgramRun, restriction: number): {
  readonly path: number[]; readonly slot: number; readonly retained: ([number] | [number, number])[]; readonly declared: number;
} {
  const c = contextOf(run);
  const r = c.restrictions[position(restriction, c.restrictions.length, "a restriction")]!;
  return {
    path: r.path.slice(),
    slot: r.slot,
    retained: r.retained.map(([i, j, narrowed]): [number] | [number, number] => (narrowed ? [i, j] : [i])),
    declared: c.targets[r.index]!,
  };
}
