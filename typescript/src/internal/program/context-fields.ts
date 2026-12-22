// Inspection of a run's supplied context, decisions and observed level: spec/alg2/09-programs.md.

import { type Cutoff, inspectPrefix } from "../../request.ts";
import type { Value } from "../../value.ts";
import {
  type ContextState, type DeclaredState, type ObservedState, openRun, type OperandLink,
  type ProgramPlan, type RunState, type SlotBinding,
} from "./state.ts";
import { arrayLength, type Decision } from "./binding.ts";
import { copyLink, position, type Run } from "./plan-fields.ts";
import { readStep } from "./run-fields.ts";

// ---------------------------------------------------------------------------------------------
// A supplied context (docs/alg2/3-43-restrictions.md): declared instances, effective bindings,
// components, restrictions and decisions. Each answer is a direct lookup by position or a walk
// proportional to depth; copies are proportional to the requested lists or bytes. Nothing here
// asks a decision, evaluates or calls a route.

function contextOf(run: Run): ContextState {
  const c = openRun(run).context;
  if (c === null) throw new TypeError("only a run with a supplied context has declared instances and decisions");
  return c;
}

function copyDecision(d: Decision): Decision {
  switch (d.kind) {
    case "execution": {
      if (d.candidates === undefined) return { kind: d.kind, path: d.path.slice(), pin: d.pin, selection: d.selection.slice() };
      const observed = { kind: d.kind, path: d.path.slice(), pin: d.pin, selection: d.selection.slice(), level: d.level!, candidates: d.candidates.slice() };
      // Both authorized entries keep the root choices. Only 4.8 requested a trace.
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

/** The number of decisions the run checked, every declared site included. */
export function runDecisions(run: Run): number {
  return contextOf(run).decisions.length;
}

/** One checked decision by its zero-based position in the order asked. A fresh copy. */
export function runDecision(run: Run, decision: number): Decision {
  const c = contextOf(run);
  return copyDecision(c.decisions[position(decision, c.decisions.length, "a decision")]!);
}

/** The number of declared instances, the root and skipped calls included, numbered in preorder. */
export function runDeclaredInstances(run: Run): number {
  return contextOf(run).declared.length;
}

export interface DeclaredFields {
  readonly plan: ProgramPlan;
  /** The parent declared instance and its call instruction, or null at the root. */
  readonly parent: number | null;
  readonly call: number | null;
  readonly path: number[];
  /** The executed instance, or null for a call the selection skipped. */
  readonly executed: number | null;
}

function declaredOf(c: ContextState, d: unknown): DeclaredState {
  return c.declared[position(d, c.declared.length, "a declared instance")]!;
}

/** One declared instance by number. */
export function runDeclared(run: Run, declared: number): DeclaredFields {
  const x = declaredOf(contextOf(run), declared);
  return {
    plan: x.plan,
    parent: x.parent < 0 ? null : x.parent,
    call: x.call < 0 ? null : x.call,
    path: x.path.slice(),
    executed: x.executed < 0 ? null : x.executed,
  };
}

/** The declared instance of a call instruction of a declared instance, whether or not it ran. */
export function runDeclaredChild(run: Run, declared: number, instruction: number): number {
  const x = declaredOf(contextOf(run), declared);
  const child = x.children[position(instruction, x.children.length, "an instruction")]!;
  if (child < 0) throw new RangeError("the instruction is not a call");
  return child;
}

/** The declared instance at a path of call instruction ordinals from the root, one call at a time. */
export function runDeclaredAt(run: Run, path: readonly number[]): number {
  const c = contextOf(run);
  if (!Array.isArray(path)) throw new TypeError("a path is an array of instruction positions");
  const n = arrayLength(path);
  let d = 0;
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(path, i)) throw new TypeError("a path has a missing entry");
    const x = c.declared[d]!;
    const child = x.children[position(path[i], x.children.length, "an instruction")]!;
    if (child < 0) throw new RangeError("the instruction is not a call");
    d = child;
  }
  return d;
}

/** The declared instance behind an executed instance. */
export function runInstanceDeclared(run: Run, instance: number): number {
  const c = contextOf(run);
  return c.records[position(instance, c.records.length, "an instance")]!;
}

export interface BindingFields {
  /** The local slot name; the requested position is its declaration ordinal. */
  readonly name: string;
  /** The immediate mapping at the call into this declared instance, or null at the root. */
  readonly mapping: { readonly parent: number; readonly call: number; readonly caller: number; readonly callerName: string } | null;
  /** The root slot of the derivation, by ordinal and name. */
  readonly root: number;
  readonly rootName: string;
  /** The effective components: table positions in slot order, and their names. */
  readonly components: number[];
  readonly names: string[];
  /** The immediate parent position of each component; null at the root. An unchanged slot keeps i at i. */
  readonly parents: number[] | null;
  /** The host position of the restriction that changed this slot, or null. */
  readonly restriction: number | null;
}

function bindingOf(c: ContextState, declared: unknown, slot: unknown): { x: DeclaredState; j: number; b: SlotBinding } {
  const x = declaredOf(c, declared);
  const j = position(slot, x.slots.length, "a slot");
  return { x, j, b: x.slots[j]! };
}

/** One local slot of a declared instance: its mapping, restriction, root and components with their parents. Fresh copies. */
export function runBinding(run: Run, declared: number, slot: number): BindingFields {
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
  /** The table position and name: one name, one meaning. */
  readonly column: number;
  readonly name: string;
  readonly generation: number;
  readonly profile: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: Cutoff[];
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
  /** The immediate parent position, or null in a root slot. */
  readonly parent: number | null;
  /** Whether this slot's restriction narrowed the parent component to this one. */
  readonly narrowed: boolean;
}

/** One component of a slot of a declared instance, with fresh copies of its coordinates and trust. */
export function runComponent(run: Run, declared: number, slot: number, component: number): ComponentFields {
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
    ...inspectPrefix(col.prefix),
    trust: { authority: col.trust.authority.slice(), choice: col.trust.choice.slice() },
    parent,
    narrowed,
  };
}

/**
 * The derivation of one component back to the root: [declared instance, local slot, position]
 * from the given one through each immediate parent to the root slot, which comes last.
 */
export function runDerivation(run: Run, declared: number, slot: number, component: number): [declared: number, slot: number, component: number][] {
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

/** The slot position behind one local demand of a step: demand i × c + j uses position j. */
export function runStepPosition(run: Run, step: number, demand: number): number {
  const r = openRun(run);
  const [instance, instruction] = readStep(r, step);
  const inst = r.instances[instance]!;
  const width = inst.slots[inst.state.instructions[instruction]!.slot!]!.columns.length;
  return position(demand, r.stepKeys[step]! * width, "a demand") % width;
}

/** The number of supplied restrictions, in host order. */
export function runRestrictions(run: Run): number {
  return contextOf(run).restrictions.length;
}

/** One supplied restriction: its path, child slot, retained list, its declared instance. Fresh copies. */
export function runRestriction(run: Run, restriction: number): {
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

// ---------------------------------------------------------------------------------------------
// Observed runs (docs/alg2/4-1-observed-outputs.md)

function observedOfRun(run: Run): { r: RunState; o: ObservedState } {
  const r = openRun(run);
  if (r.observed === null) throw new TypeError("only an observed run keeps a level and designations");
  return { r, o: r.observed };
}

/** An observed run's requested level and both selections by label in root declaration order, fresh copies. */
export function runObserved(run: Run): { readonly level: "answer" | "candidates"; readonly answer: string[]; readonly candidates: string[] } {
  const { r, o } = observedOfRun(run);
  const outputs = r.instances[0]!.state.outputs;
  return { level: o.level, answer: o.answer.map((k) => outputs[k]!.name), candidates: o.candidates.map((k) => outputs[k]!.name) };
}

/**
 * Designated output i in root declaration order: its label, output ordinal, its checked operand
 * and its local value. Follow the operand with runArgument, runInstanceInstruction, runCall or
 * runCorrection on instance 0. Bad positions throw RangeError.
 */
export function runCandidate(run: Run, i: number): { readonly label: string; readonly output: number; readonly operand: OperandLink; readonly value: Value } {
  const { r, o } = observedOfRun(run);
  const k = position(i, o.candidates.length, "a candidate position");
  const output = o.candidates[k]!;
  const decl = r.instances[0]!.state.outputs[output]!;
  return { label: decl.name, output, operand: copyLink(decl.operand), value: o.values[k]! };
}
