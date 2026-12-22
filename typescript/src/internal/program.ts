// Check, resolve and run pinned programs from their bytes (spec/alg2/09-programs.md, 11-program-bytes.md
// §§1–4 and 6) under the local policies of docs/alg2/3-39-policy.md, 3-40-computed-reads.md,
// 3-41-calls.md, 3-42-slots.md, 3-43-restrictions.md, 3-44-threshold.md, 3-46-handoff.md and
// 4-1-observed-outputs.md, with the root binding of 4-7-root.md, the recorded entries of 4-8-calls.md, the
// Basis inputs of 4-10-produce-basis.md and the private evidence supply of 4-20-verify-replay.md; graphBodies
// opens the checked bodies for 4-11-basis-inputs.md only.
// ../program.ts holds the public entry points. Execution and its entry points are here; the check, the
// resolution, the sealed state and its inspection are in ./program/. No inspection function there
// exposes a plan's mutable bytes or indexes. Only tests lower the limits or run a symbolic
// experiment, which returns no handle.

import { comparePrefixes, prefixOctets, RequestWork } from "../request.ts";
import { compareBytes, ExecutionLimit, Unimplemented } from "../restricted.ts";
import { MAX_SEQUENCE_COLUMNS } from "../sequence.ts";
import { assembleStrict, type StrictRead, strictValue } from "../strict.ts";
import {
  bindProgramRule, isValue, programEvaluator, RULE_LIMITS, setSize, type Value,
} from "../value.ts";
import { correctionStanding } from "../correct.ts";
import { sealProgramShared, sharedDemands, sharedEntries } from "../shared.ts";
import { demandAt } from "../demands.ts";
import { inspectStanding } from "../standing.ts";
import type { Column } from "./acquire.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork } from "./response.ts";
import { requireCallsKey } from "./calls.ts";
import { ProgramWork } from "./program-work.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "./sequence.ts";
import { beginSequence } from "./session.ts";
import { beginProgramShared } from "./shared.ts";
import { reportsValue } from "../probe.ts";
import { demandsPerRef } from "./discover.ts";
import {
  checkedLevel, type Observation, type ObservationLevel, sealRefusal, sealSuccess,
} from "./observation.ts";
import { programKey } from "./keys.ts";
import { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./program/limits.ts";
import {
  type Body, constructRun, type DeclaredState, type InstanceState, type InstructionRun, type Link,
  type ObservedState, openGraph, openPlan, openRun, type PlanState, type Prepared,
  type ProgramGraph, type ProgramPlan, type ProgramRun, type RunProgramResult, type Site,
  type SlotBinding,
} from "./program/state.ts";
import { at, GENERATION, prefixed, PROFILE, ROOT } from "./program/check.ts";
import {
  arrayLength, type Assigned, basisLevel, type Binding, type BoundRoot, type CallHook,
  type ContextColumn, type Decision, ownEntries, replayLevel, type Restricted, type RootHook,
  type RootLevel, rootLevel, snapshotAssignments, snapshotContextColumns, snapshotRestrictions,
} from "./program/binding.ts";
import {
  type BasisCapture, type BasisInputs, runBasisInputs, type VerifySupply,
} from "./program/basis-inputs.ts";

export { isProgramArgumentKey, requireProgramKey } from "./keys.ts";
export { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./program/limits.ts";
export {
  type Body as CheckedBody, boundByName, type CheckProgramResult, type DiscoverMode,
  type ExpressionSpan, type Link as CheckedLink, type OperandLink, type Operation, ProgramGraph,
  ProgramPlan, ProgramRun, type ResolveProgramResult, type RunProgramResult, type Section,
  type Site,
} from "./program/state.ts";
export { checkProgramWith } from "./program/check.ts";
export { resolveProgramWith, resolveSymbolic } from "./program/resolve.ts";
export type {
  Assignment, BoundRoot, CallHook, Clock, Decision, Restriction, Retained, RootHook, RootLevel,
  Union,
} from "./program/binding.ts";
export type { BasisInputs, VerifySupply } from "./program/basis-inputs.ts";
export {
  type CallFieldsView, type CorrectFieldsView, graphBodies, graphImport, graphProgram,
  graphProgramBytes, graphPrograms, type ImportFields, type InstructionFields, programBytes,
  programCounts, programImport, programImportCount, programInstruction, type ProgramInterface,
  programInterface, programOutput, programPin,
} from "./program/plan-fields.ts";
export {
  type CallRunFields, type CorrectionRunFields, type DemandSlotFields, type DiscoveryRunFields,
  type InstanceFields, type InstructionRunFields, runArgument, runArgumentItems, runCall, runChild,
  runColumns, runCorrection, runCorrelateOperand, runDemandSlot, runDiscovery, runEntries, runEntry,
  runExistsOperand, runGraph, runInstance, runInstanceAt, runInstanceInstruction,
  runInstanceOperand, runInstances, runInstruction, runOperand, runPlan, runProbe, type RunResult,
  runResult, runResults, runSelection, runSequence, runShared, runSlot, runSlots, runStepColumn,
  runStepInstance, runStepInstruction, runStepKind, runStepSlot, runStepSlots, type SlotFields,
} from "./program/run-fields.ts";
export {
  type BindingFields, type ComponentFields, type DeclaredFields, runBinding, runCandidate,
  runComponent, runDecision, runDecisions, runDeclared, runDeclaredAt, runDeclaredChild,
  runDeclaredInstances, runDerivation, runInstanceDeclared, runObserved, runRestriction,
  runRestrictions, runStepPosition,
} from "./program/context-fields.ts";

// ---------------------------------------------------------------------------------------------
// Running

export function runProgramWith(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): RunProgramResult {
  const r = execute(plan, args, selection, clock, { kind: "columns", columns }, meter, limits, sequenceLimits, null, ruleLimits);
  if (r.ok && r.run === null) throw new Error("a run without a label returns its run");
  return r as RunProgramResult;
}

export function runSlotsWith(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): RunProgramResult {
  const r = execute(plan, args, selection, clock, { kind: "table", table, assignments }, meter, limits, sequenceLimits, null, ruleLimits);
  if (r.ok && r.run === null) throw new Error("a run without a label returns its run");
  return r as RunProgramResult;
}

type SymbolicResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle"; readonly site: Site };

/**
 * A collision experiment of the tests only: the label files bodies at a symbolic address in the
 * continuing identity comparison only. The run returns its outcome and never a handle.
 */
export function runSymbolic(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  label: (ref: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): SymbolicResult {
  if (typeof label !== "function") throw new TypeError("a symbolic run needs a label");
  const r = execute(plan, args, selection, clock, { kind: "columns", columns }, meter, PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS, label);
  return r.ok ? { ok: true } : r;
}

export function runContextWith(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): RunProgramResult {
  const r = execute(plan, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: null }, meter, limits,
    sequenceLimits, null, ruleLimits);
  if (r.ok && r.run === null) throw new Error("a run without a label returns its run");
  return r as RunProgramResult;
}

/** The outcome of an observed run: the local run and its sealed observation, or a sealed semantic refusal. */
export type ObservedResult =
  | { readonly ok: true; readonly run: ProgramRun; readonly observation: Observation }
  | {
    readonly ok: false; readonly reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle"; readonly site: Site;
    readonly observation: Observation;
  };

/**
 * An authorized context run that also observes its root outputs (docs/alg2/4-1-observed-outputs.md):
 * the context run with a candidate list and an explicit level, both given to the execution
 * decision, checked against the one static demand walk of the answer at the root.
 */
export function runObservedWith(
  plan: unknown,
  args: unknown,
  selection: unknown,
  candidates: unknown,
  level: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): ObservedResult {
  const r = execute(plan, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: { candidates, level } },
    meter, limits, sequenceLimits, null, ruleLimits);
  return observedOutcome(r, meter);
}

/** Seal the 4.1 outcome of an observed execution: the run and its observation, or a refusal alone. */
function observedOutcome(r: RunProgramResult | { readonly ok: true; readonly run: null; readonly bound?: unknown }, meter: unknown): ObservedResult {
  if (!r.ok) return Object.freeze({ ok: false, reason: r.reason, site: r.site, observation: sealRefusal(programKey, r.reason, r.site) });
  if (r.run === null) throw new Error("a run without a label returns its run");
  const local = openRun(r.run);
  const o = local.observed!;
  const top = local.instances[0]!;
  const answer = top.results;
  const designated = o.level === "candidates"
    ? o.candidates.map((c, i) => ({ label: top.state.outputs[c]!.name, value: o.values[i]! }))
    : null;
  ProgramWork.exposedFields(meter as ProgramWork, answer.length + (designated?.length ?? 0));
  return Object.freeze({ ok: true, run: r.run, observation: sealSuccess(programKey, answer, designated) });
}

/**
 * Bind one authorized root and stop (docs/alg2/4-7-root.md): the observed context entry's
 * preflight and its one binding walk, with the hook's batch flag and publications added to the
 * execution decision. The graph is the caller's sealed selection's own. Returns the hook's value
 * on success or invalid-binding with its full site; nothing is reserved, routed or executed.
 */
export function bindRootWith(
  graph: ProgramGraph,
  args: unknown,
  selection: unknown,
  candidates: unknown,
  level: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  hook: RootHook,
  meter: ProgramWork,
  limits: ProgramLimits,
): { readonly ok: true; readonly bound: unknown } | { readonly ok: false; readonly reason: "invalid-binding"; readonly site: Site } {
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  const r = execute(graph, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    meter, limits, DEFAULT_SEQUENCE_LIMITS, null);
  if (!r.ok) {
    if (r.reason !== "invalid-binding") throw new Error("a binding refuses only invalid-binding");
    return Object.freeze({ ok: false, reason: r.reason, site: r.site });
  }
  if (!("bound" in r)) throw new Error("an authorized root stops after binding");
  return Object.freeze({ ok: true, bound: r.bound });
}

/**
 * One authorized execution that records its entered calls (docs/alg2/4-8-calls.md): the 4.7
 * preflight and binding walk once, with recordCalls in the execution decision; then the hook's
 * root from that snapshot and, in the same invocation, the observed run of 4.1 with every entry
 * reported to the hook. Returns the 4.1 outcome; the diagnostic stays with the hook.
 */
export function runRootWith(
  graph: ProgramGraph,
  args: unknown,
  selection: unknown,
  candidates: unknown,
  level: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  hook: RootHook & { readonly calls: CallHook },
  meter: ProgramWork,
  limits: ProgramLimits,
  key: unknown,
): ObservedResult {
  requireCallsKey(key);
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  const r = execute(graph, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    meter, limits, DEFAULT_SEQUENCE_LIMITS, null, RULE_LIMITS, hook.calls);
  return observedOutcome(r, meter);
}

/**
 * One authorized execution that produces a Basis (docs/alg2/4-10-produce-basis.md): the 4.7
 * preflight and binding walk once, with the 4.7 execution decision (no recordCalls); then the
 * hook's root from that snapshot and, in the same invocation, the observed run of 4.1 with no
 * call recorder. Only "basis" and "replay" pass the level check, only "replay" when replay is true
 * (docs/alg2/4-17-retain-replay.md). Keep the projection inputs on success.
 */
export function produceRootWith(
  graph: ProgramGraph,
  args: unknown,
  selection: unknown,
  candidates: unknown,
  level: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  hook: RootHook,
  meter: ProgramWork,
  limits: ProgramLimits,
  key: unknown,
  // docs/alg2/4-17-retain-replay.md: the same path, with the level fixed at "replay".
  replay = false,
  // docs/alg2/4-20-verify-replay.md: any original level, private sequence lowerings and the evidence supply.
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
  verify: VerifySupply | null = null,
): { outcome: ObservedResult; inputs: BasisInputs | null } {
  requireCallsKey(key);
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  if (verify !== null && replay === true) throw new Error("a verification keeps the original level");
  const capture: BasisCapture = { relations: null, demands: [], replay: replay === true, verify };
  const r = execute(graph, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    meter, limits, sequenceLimits, null, RULE_LIMITS, null, capture);
  const outcome = observedOutcome(r, meter);
  return { outcome, inputs: outcome.ok ? runBasisInputs(outcome.run, capture) : null };
}

/** The collision experiment through the context entry. It returns its outcome and never a handle. */
export function runSymbolicContext(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  restrictions: unknown,
  decide: unknown,
  label: (ref: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): SymbolicResult {
  if (typeof label !== "function") throw new TypeError("a symbolic run needs a label");
  const r = execute(plan, args, selection, clock, { kind: "context", table, assignments, restrictions, decide, observe: null }, meter,
    PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS, label);
  return r.ok ? { ok: true } : r;
}

/** The same experiment through the general entry: a table and named root assignments. */
export function runSymbolicSlots(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  table: unknown,
  assignments: unknown,
  label: (ref: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): SymbolicResult {
  if (typeof label !== "function") throw new TypeError("a symbolic run needs a label");
  const r = execute(plan, args, selection, clock, { kind: "table", table, assignments }, meter, PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS, label);
  return r.ok ? { ok: true } : r;
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

function execute(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  binding: Binding,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  ruleLimits: unknown = RULE_LIMITS,
  // Never take a recorder from a caller-supplied binding hook.
  calls: CallHook | null = null,
  // docs/alg2/4-10-produce-basis.md: continue after the root without recording calls.
  produce: BasisCapture | null = null,
): RunProgramResult | { readonly ok: true; readonly run: null; readonly bound?: unknown } {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  const pm: ProgramWork = meter;
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  const graph = openGraph(plan);
  let bodies: readonly Body[];
  if (graph !== null) {
    bodies = graph.bodies;
  } else {
    const s = openPlan(plan);
    bodies = [{ plan: plan as ProgramPlan, state: s, targets: [] }];
  }
  const s = bodies[0]!.state;
  ProgramWork.run(meter);
  const context = binding.kind === "context" ? binding : null;
  if (clock !== null && typeof clock !== "bigint" && !(context !== null && clock === "missing")) {
    throw new TypeError(context === null ? "the clock is null or a bigint Time" : "the clock is null, a bigint Time or \"missing\"");
  }
  /** The clock of every prefix; a missing clock is refused at the root before any prefix is used. */
  const at0: bigint | null = clock === "missing" ? null : (clock as bigint | null);

  // Host inputs, each length and own entry read once and snapshotted.
  const supplied: { readonly name: string; readonly value: Value }[] = [];
  for (const entry of ownEntries(args, limits.arguments, "the arguments")) {
    ProgramWork.argument(meter);
    if (!Array.isArray(entry) || arrayLength(entry) !== 2 || !Object.hasOwn(entry, 0)) {
      throw new TypeError("an argument is a [name, Value] pair");
    }
    const name: unknown = entry[0];
    if (!Object.hasOwn(entry, 1)) throw new TypeError("an argument is missing its value");
    const value: unknown = entry[1];
    if (typeof name !== "string") throw new TypeError("an argument name is Text");
    if (!isValue(value)) throw new TypeError("an argument is a checked Value");
    supplied.push({ name, value });
  }
  const labels: string[] = [];
  for (const label of ownEntries(selection, limits.selection, "the selection")) {
    ProgramWork.selection(meter);
    if (typeof label !== "string") throw new TypeError("a selected label is Text");
    labels.push(label);
  }
  // An observed run: the candidate list, bounded before any entry is read, then the level.
  const observe = binding.kind === "context" ? binding.observe : null;
  const designations: string[] = [];
  const root = binding.kind === "context" && Object.hasOwn(binding, "root") ? binding.root ?? null : null;
  let level: RootLevel = "answer";
  if (observe !== null) {
    for (const label of ownEntries(observe.candidates, limits.candidates, "the candidates")) {
      ProgramWork.designation(pm);
      if (typeof label !== "string") throw new TypeError("a candidate label is Text");
      designations.push(label);
    }
    level = root === null
      ? checkedLevel(observe.level)
      : produce && produce.verify === null ? (produce.replay ? replayLevel(observe.level) : basisLevel(observe.level)) : rootLevel(observe.level);
  }
  const columns: unknown = binding.kind === "columns" ? binding.columns : binding.table;
  if (!Array.isArray(columns)) throw new TypeError(binding.kind === "columns" ? "the columns must be an array" : "the table must be an array");
  const width = arrayLength(columns);
  if (width > MAX_SEQUENCE_COLUMNS) throw new ExecutionLimit(`the columns exceed ${MAX_SEQUENCE_COLUMNS} entries`);
  // Every assignment is snapshotted and shape-checked before any binding fault is decided.
  const assigned = binding.kind !== "columns" ? snapshotAssignments(binding.assignments, width, meter, limits) : null;
  // A context: the restrictions, the decision function, then each column's metadata once.
  const dm = ProgramWork.demandMeter(meter);
  const requests = new RequestWork(ResponseWork.valueMeter(DemandsWork.responseMeter(dm)));
  let restricted: readonly Restricted[] = [];
  let decide: ((decision: Decision) => unknown) | null = null;
  let meta: readonly ContextColumn[] = [];
  let objects: readonly object[] = [];
  if (context !== null) {
    restricted = snapshotRestrictions(context.restrictions, meter, limits);
    if (typeof context.decide !== "function") throw new TypeError("the decision lookup must be a function");
    decide = context.decide as (decision: Decision) => unknown;
    ({ columns: meta, objects } = snapshotContextColumns(columns, width, at0, meter, limits, requests));
  }

  const refuse = (reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle", site: Site): RunProgramResult => {
    ProgramWork.runRefusal(meter);
    return { ok: false, reason, site };
  };

  // A standalone plan with imports has no resolved children: as with every child missing.
  if (graph === null && s.imports.length > 0) return refuse("invalid-program", at("imports", 0));
  // The old shorthand binds at most one root slot.
  if (assigned === null && s.slots.length > 1) throw new Unimplemented("a root with several slots needs named assignments");

  // Binding in 09 §4 order: the root, then each parameter in declaration order, then each root
  // slot in declaration order, unused ones included.
  const selected = new Uint8Array(s.outputs.length);
  let rootFault = labels.length === 0;
  for (const label of labels) {
    const o = s.outputIndex.get(label);
    if (o === undefined || selected[o] === 1) rootFault = true;
    else selected[o] = 1;
  }
  const counts = new Uint32Array(s.parameters.length);
  const bound: (Value | undefined)[] = new Array(s.parameters.length).fill(undefined);
  for (const a of supplied) {
    const i = s.parameterIndex.get(a.name);
    if (i === undefined) {
      rootFault = true;
      continue;
    }
    counts[i]! += 1;
    bound[i] = a.value;
  }
  // The assignments of each root slot, by name; an unknown name belongs to the root.
  const bySlot: Assigned[][] = s.slots.map(() => []);
  if (assigned === null) {
    if (s.slots.length === 0 && width > 0) rootFault = true;
  } else {
    for (const a of assigned) {
      const j = s.slotIndex.get(a.name);
      if (j === undefined) rootFault = true;
      else bySlot[j]!.push(a);
    }
  }
  const parameterFault = (): Site | null => {
    for (let i = 0; i < s.parameters.length; i += 1) {
      if (context !== null) ProgramWork.bindingVisit(meter);
      if (counts[i] !== 1 || !s.parameters[i]!.checked.matches(bound[i]!, ProgramWork.valueMeter(meter))) return at("parameters", i);
    }
    return null;
  };
  const rootArgs = bound as Value[];
  const ceiling = limits.instances;
  const sizes = new Int32Array(bodies.length).fill(-1);
  const size = (b: number): number => {
    const known = sizes[b]!;
    if (known >= 0) return known;
    const body = bodies[b]!;
    let n = 1;
    for (const ins of body.state.instructions) {
      if (ins.call === null) continue;
      n = Math.min(ceiling + 1, n + size(body.targets[ins.call.import]!));
    }
    sizes[b] = n;
    return n;
  };

  const requestedRoot: number[] = [];
  for (let o = 0; o < s.outputs.length; o += 1) if (selected[o] === 1) requestedRoot.push(o);

  // The same walk marks demand in every instance (09 §5). An observed root runs it early,
  // recording relation parameters too so binding can check designations (10 §1).
  function markDemand(st: PlanState, requested: readonly number[], parameters?: Uint8Array): Uint8Array {
    const marked = new Uint8Array(st.instructions.length);
    const touch = (link: Link): void => {
      ProgramWork.edge(pm);
      if (link.kind === "instruction") marked[link.instruction] = 1;
      else if (parameters !== undefined && parameters[link.parameter] !== 1) {
        parameters[link.parameter] = 1;
        ProgramWork.parameterMark(pm);
      }
    };
    for (const o of requested) touch(st.outputs[o]!.operand);
    for (let k = marked.length - 1; k >= 0; k -= 1) {
      if (marked[k] !== 1) continue;
      ProgramWork.mark(pm);
      for (const link of st.instructions[k]!.operands) touch(link);
    }
    return marked;
  }

  let rootMarks: Uint8Array | undefined;
  const designated = new Uint8Array(observe === null ? 0 : s.outputs.length);
  function designationFault(): boolean {
    const parameters = new Uint8Array(s.parameters.length);
    rootMarks = markDemand(s, requestedRoot, parameters);
    if (produce !== null) produce.relations = parameters;
    for (const label of designations) {
      const o = s.outputIndex.get(label);
      if (o === undefined || designated[o] === 1 || selected[o] === 1) return true;
      designated[o] = 1;
      const link = s.outputs[o]!.operand;
      if ((link.kind === "instruction" ? rootMarks[link.instruction] : parameters[link.parameter]) !== 1) return true;
    }
    return false;
  }

  // A context binds before demand: decisions at every declared site of every declared instance.
  const records: DeclRecord[] = [];
  const decisions: Decision[] = [];
  /** The declared record each restriction addresses, once its path is walked. */
  const targets: number[] = new Array(restricted.length).fill(-1);
  if (context !== null) {
    const bindFault = bindContext();
    if (bindFault !== null) return refuse("invalid-binding", bindFault);
    // An authorized root stops here (docs/alg2/4-7-root.md, 09 §4 phase 3): no reservation,
    // route, operation or call entry. The hook builds from the snapshot binding just checked.
    // An authorized execution (docs/alg2/4-8-calls.md) builds the same root at the same point,
    // before any route getter is read, and continues in this invocation.
    if (root !== null) {
      const emitted = root.emit(boundRoot());
      if (calls === null && !produce) return { ok: true, run: null, bound: emitted };
    }
    // A verification (docs/alg2/4-20-verify-replay.md) continues from this same binding with the
    // private evidence supply its root hook prepared; no original route property is ever read.
    if (produce?.verify) {
      const supplied = root === null ? null : produce.verify.objects;
      if (supplied === null || supplied.length !== objects.length) throw new Error("a verification supplies every column after its root");
      objects = supplied;
    }
  }

  /** The bound question of the binding just checked, in the orders of 13 §§1–2. */
  function boundRoot(): BoundRoot {
    const candidates: number[] = [];
    for (let o = 0; o < designated.length; o += 1) if (designated[o] === 1) candidates.push(o);
    const changed: BoundRoot["changed"][number][] = [];
    // Records are in preorder: lexicographic call path order, a proper prefix first.
    for (let d = 1; d < records.length; d += 1) {
      const rec = records[d]!;
      for (let j = 0; j < rec.slots.length; j += 1) {
        const b = rec.slots[j]!;
        if (b.restriction < 0) continue;
        const r = restricted[b.restriction]!;
        changed.push(Object.freeze({ path: rec.path, slot: j, retained: r.retained }));
      }
    }
    return Object.freeze({
      pin: s.pin.slice(),
      args: Object.freeze(rootArgs.slice()),
      outputs: Object.freeze(requestedRoot.slice()),
      candidates: Object.freeze(candidates),
      level,
      at: at0,
      columns: meta,
      slots: Object.freeze(records[0]!.slots.map((b) => b.columns)),
      changed: Object.freeze(changed),
    });
  }

  /** One declared instance under construction; its slots are filled by the binding walk. */
  interface DeclRecord {
    readonly body: number;
    readonly parent: number;
    readonly call: number;
    readonly path: readonly number[];
    readonly children: Int32Array;
    /** The restrictions addressed to each local slot, by snapshot position. */
    bySlot: Map<number, number[]> | null;
    /** A restriction at this call path names no slot of the child. */
    missing: boolean;
    readonly slots: SlotBinding[];
    executed: number;
  }

  /**
   * 09 §4 phase 3 in a supplied context (docs/alg2/3-43-restrictions.md). Bound the expansion
   * before allocating a record, then allocate one record per declared path, walk every
   * restriction path against the graph, ask the execution decision, then judge the root faults,
   * the parameters, and each declared instance in preorder: its slots in declaration order, then
   * its instructions in order, a call's arguments and child before the next sibling.
   */
  function bindContext(): Site | null {
    const declaredCount = size(0);
    ProgramWork.declaredInstances(pm, declaredCount);
    if (declaredCount > ceiling) throw new ExecutionLimit(`a run exceeds ${ceiling} call instances`);
    const build = (b: number, parent: number, call: number, path: readonly number[]): number => {
      const id = records.length;
      const st = bodies[b]!.state;
      const children = new Int32Array(st.instructions.length).fill(-1);
      records.push({ body: b, parent, call, path, children, bySlot: null, missing: false, slots: new Array(st.slots.length), executed: -1 });
      for (let k = 0; k < st.instructions.length; k += 1) {
        const c = st.instructions[k]!.call;
        if (c !== null) children[k] = build(bodies[b]!.targets[c.import]!, id, k, Object.freeze([...path, k]));
      }
      return id;
    };
    build(0, -1, -1, Object.freeze([]));
    // Every path against the graph first; host order chooses nothing.
    let unknownPath = false;
    for (const r of restricted) {
      targets[r.index] = -1;
      let d = 0;
      let valid = r.path.length > 0;
      for (const k of r.path) {
        if (!valid) break;
        const st = bodies[records[d]!.body]!.state;
        if (k < 0 || k >= st.instructions.length || st.instructions[k]!.call === null) valid = false;
        else d = records[d]!.children[k]!;
      }
      if (!valid) {
        unknownPath = true;
        continue;
      }
      targets[r.index] = d;
      const rec = records[d]!;
      const slots = bodies[rec.body]!.state.slots.length;
      if (r.slot < 0 || r.slot >= slots) {
        rec.missing = true;
        continue;
      }
      rec.bySlot ??= new Map();
      const list = rec.bySlot.get(r.slot);
      if (list === undefined) rec.bySlot.set(r.slot, [r.index]);
      else list.push(r.index);
    }

    const ask = (input: Decision): boolean => {
      ProgramWork.decision(pm, input.kind);
      const reply: unknown = decide!(input);
      if (reply === true) {
        decisions.push(input);
        return true;
      }
      if (reply === false || reply === undefined) return false;
      throw new TypeError("a decision is true, false or absent");
    };

    // The root: execution, then the clock, an unrecognized path and the 3.42 root faults.
    const execution: Decision = observe === null
      ? Object.freeze({ kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: Object.freeze(labels.slice()) })
      : root === null
      ? Object.freeze({
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: Object.freeze(labels.slice()), level,
        candidates: Object.freeze(designations.slice()),
      })
      : calls === null
      ? Object.freeze({
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: Object.freeze(labels.slice()), level,
        candidates: Object.freeze(designations.slice()), batch: root.batch, publications: root.publications,
      })
      : Object.freeze({
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: Object.freeze(labels.slice()), level,
        candidates: Object.freeze(designations.slice()), batch: root.batch, publications: root.publications, recordCalls: true,
      });
    if (!ask(execution) || clock === "missing" || unknownPath || rootFault) return ROOT;
    // An observed run checks its designations with the other root faults, by the one root walk.
    if (observe !== null && designationFault()) return ROOT;
    const pf = parameterFault();
    if (pf !== null) return pf;

    let compared = 0;
    /** The result of one restriction over the immediate parent's list, or null for a structural fault. */
    const narrow = (parent: readonly number[], r: Restricted): { columns: readonly number[]; parents: readonly number[] } | null => {
      const ret = r.retained;
      if (ret.length === 0) return null;
      let previous = -1;
      let unchanged = true;
      const cols: number[] = [];
      const parents: number[] = [];
      const seen = new Set<number>();
      for (const [i, j, narrowed] of ret) {
        if (i <= previous || i >= parent.length) return null;
        previous = i;
        const from = parent[i]!;
        let c = from;
        if (narrowed) {
          unchanged = false;
          if (j < 0 || j >= width) return null;
          const p = meta[from]!;
          const q = meta[j]!;
          const charge = prefixOctets(p.prefix) + prefixOctets(q.prefix)
            + p.trust.authority.length + p.trust.choice.length + q.trust.authority.length + q.trust.choice.length;
          if (charge > limits.comparisonOctets - compared) throw new ExecutionLimit(`a run exceeds ${limits.comparisonOctets} comparison octets`);
          compared += charge;
          ProgramWork.comparisonOctets(pm, charge);
          if (j === from) return null;
          const f = comparePrefixes(p.prefix, q.prefix, requests);
          if (!f.source || !f.revision || f.scope) return null;
          const work = ProgramWork.budget(pm);
          if (compareBytes(p.trust.authority, q.trust.authority, work) !== 0 || compareBytes(p.trust.choice, q.trust.choice, work) !== 0) return null;
          if (q.generation !== GENERATION || q.profile !== PROFILE) return null;
          c = j;
        }
        if (seen.has(c)) return null;
        seen.add(c);
        cols.push(c);
        parents.push(i);
      }
      if (unchanged && ret.length === parent.length) return null;
      ProgramWork.parentLinks(pm, parents.length);
      return { columns: Object.freeze(cols), parents: Object.freeze(parents) };
    };

    const walk = (d: number): Site | null => {
      const rec = records[d]!;
      const st = bodies[rec.body]!.state;
      const path = rec.path;
      for (let j = 0; j < st.slots.length; j += 1) {
        ProgramWork.bindingVisit(pm);
        let b: SlotBinding;
        if (rec.parent < 0) {
          const mine = bySlot[j]!;
          if (mine.length !== 1 || mine[0]!.invalid) return at("slots", j);
          const flat = mine[0]!.columns;
          for (const c of flat) if (meta[c]!.generation !== GENERATION || meta[c]!.profile !== PROFILE) return at("slots", j);
          // docs/alg2/3-65-census.md, item 3: a batch root slot needs the caller's explicit grant,
          // refused here before its slot decision, used or not. Only the root entries carry one.
          if (st.slots[j]!.mode === "batch" && root?.batch !== true) return at("slots", j);
          b = Object.freeze({ caller: -1, root: j, columns: flat, parents: null, restriction: -1 });
        } else {
          const up = records[rec.parent]!;
          const caller = bodies[up.body]!.state.instructions[rec.call]!.call!.sources[j]!.caller;
          const from = up.slots[caller]!;
          const mine = rec.bySlot?.get(j);
          if (mine === undefined) {
            b = Object.freeze({ caller, root: from.root, columns: from.columns, parents: null, restriction: -1 });
          } else {
            if (mine.length !== 1) return at("slots", j);
            const r = restricted[mine[0]!]!;
            if (r.override) return at("slots", j);
            const result = narrow(from.columns, r);
            if (result === null) return at("slots", j);
            b = Object.freeze({ caller, root: from.root, columns: result.columns, parents: result.parents, restriction: r.index });
          }
        }
        if (!ask(Object.freeze({ kind: "slot", path, ordinal: j, columns: b.columns, parents: b.parents }))) return at("slots", j);
        rec.slots[j] = b;
      }
      for (let k = 0; k < st.instructions.length; k += 1) {
        ProgramWork.bindingVisit(pm);
        const ins = st.instructions[k]!;
        if (ins.operation === "read" || ins.operation === "probe") {
          // docs/alg2/3-64-ready.md, item 2: a probe asks the same fields as a strict read, its kind
          // "probe" in place of "key", even idle or on empty keys.
          const local = ins.slot!;
          const kind = ins.operation === "read" ? "key" as const : "probe" as const;
          if (!ask(Object.freeze({ kind, path, ordinal: k, slot: local, columns: rec.slots[local]!.columns }))) return at("instructions", k);
        } else if (ins.correct !== null) {
          const c = ins.correct;
          const binding = (j: number) => Object.freeze({ slot: j, columns: rec.slots[j]!.columns });
          const slots = Object.freeze([binding(c.S), binding(c.H), binding(c.P)]);
          if (!ask(Object.freeze({ kind: "correction", path, ordinal: k, slots }))) return at("instructions", k);
        } else if (ins.discover !== null) {
          const local = ins.discover.S;
          const kind = ins.discover.mode === "whole" ? "discovery" as const : "parts" as const;
          if (!ask(Object.freeze({ kind, path, ordinal: k, slot: local, columns: rec.slots[local]!.columns }))) {
            return at("instructions", k);
          }
        } else if (ins.call !== null) {
          if (!ask(Object.freeze({ kind: "argument", path, ordinal: k }))) return at("instructions", k);
          const child = rec.children[k]!;
          if (records[child]!.missing) return at("instructions", k);
          const fault = walk(child);
          if (fault !== null) return prefixed("instructions", k, fault);
        }
      }
      return null;
    };
    return walk(0);
  }

  if (context === null) {
    if (rootFault) return refuse("invalid-binding", ROOT);
    const pf = parameterFault();
    if (pf !== null) return refuse("invalid-binding", pf);
  }
  const rootSlots: SlotBinding[] = [];
  for (let j = 0; j < s.slots.length && context === null; j += 1) {
    let flat: readonly number[];
    if (assigned === null) {
      // The old shorthand: the whole column array is the sole slot, in array order.
      if (width === 0) return refuse("invalid-binding", at("slots", 0));
      flat = Object.freeze(Array.from({ length: width }, (_, c) => c));
    } else {
      const mine = bySlot[j]!;
      if (mine.length !== 1 || mine[0]!.invalid) return refuse("invalid-binding", at("slots", j));
      flat = mine[0]!.columns;
    }
    // docs/alg2/3-65-census.md, item 3: an entry with no batch input grants no batch root slot.
    if (s.slots[j]!.mode === "batch") return refuse("invalid-binding", at("slots", j));
    rootSlots.push(Object.freeze({ caller: -1, root: j, columns: flat, parents: null, restriction: -1 }));
  }

  // Bound expansion before allocating any instance: add child sizes per call, saturating.
  if (context === null) {
    const declared = size(0);
    ProgramWork.declaredInstances(meter, declared);
    if (declared > ceiling) throw new ExecutionLimit(`a run exceeds ${ceiling} call instances`);
  }

  // Demand per instance, back from its requested outputs: the root's selection or the call's
  // selected ports. A demanded call demands every argument producer and all its selected ports.
  // Each child uses its effective slots from binding, or inherits unchanged on the older entries.
  const prepared: Prepared[] = [];
  const instantiate = (
    b: number, parent: number, call: number, path: readonly number[], requested: readonly number[], origins: Int32Array,
    slots: readonly SlotBinding[], declared: number, premarked?: Uint8Array,
  ): number => {
    const id = prepared.length;
    const st = bodies[b]!.state;
    const n = st.instructions.length;
    // An observed root reuses its one walk: no second mark or edge.
    const marked = premarked ?? markDemand(st, requested);
    const children: number[] = new Array(n).fill(-1);
    prepared.push({ body: b, parent, call, path, requested, marked, children, origins, slots, declared });
    if (declared >= 0) records[declared]!.executed = id;
    for (let k = 0; k < n; k += 1) {
      const c = st.instructions[k]!.call;
      if (marked[k] !== 1 || c === null) continue;
      const target = bodies[b]!.targets[c.import]!;
      const childOrigins = new Int32Array(c.arguments.length).fill(-1);
      c.arguments.forEach((a, j) => {
        if (a.link !== null && a.link.kind === "parameter") childOrigins[j] = origins[a.link.parameter]!;
      });
      // A context child takes its checked bindings from its declared record; otherwise each
      // mapping passes its caller's binding unchanged.
      const record = declared >= 0 ? records[declared]!.children[k]! : -1;
      let childSlots: readonly SlotBinding[];
      if (record >= 0) {
        childSlots = records[record]!.slots;
      } else {
        childSlots = Object.freeze(c.sources.map((m) => {
          const from = slots[m.caller]!;
          return Object.freeze({ caller: m.caller, root: from.root, columns: from.columns, parents: null, restriction: -1 });
        }));
      }
      ProgramWork.mappings(meter, childSlots.length);
      children[k] = instantiate(target, id, k, record >= 0 ? records[record]!.path : Object.freeze([...path, k]), c.selected, childOrigins,
        childSlots, record);
    }
    return id;
  };
  const rootOrigins = new Int32Array(s.parameters.length).fill(-1);
  s.parameters.forEach((p, i) => {
    if (p.kind === "relation") rootOrigins[i] = i;
  });
  if (context !== null) {
    for (const r of records) Object.freeze(r.slots);
    instantiate(0, -1, -1, records[0]!.path, Object.freeze(requestedRoot), rootOrigins, records[0]!.slots, 0, rootMarks);
  } else {
    instantiate(0, -1, -1, Object.freeze([]), Object.freeze(requestedRoot), rootOrigins, Object.freeze(rootSlots), -1);
  }
  ProgramWork.instances(meter, prepared.length);

  // The demanded reads of every instance, each over its own effective slot. Before any source call
  // reserve each read's actual width, even on empty keys or a repeated slot, and the logical uses
  // of those on keys forwarded unchanged from a root argument; a read on computed keys, an
  // instruction's or a call's port, reserves its own uses when reached. Only a column used by a
  // demanded read is asked for its answer function.
  // A demanded correction is one step too (docs/alg2/3-46-handoff.md, "Work"): it reserves all
  // three slot widths, even with no demands, asks for the answer function of every component of
  // S, H and P, and when D and roles both forward root arguments unchanged reserves
  // |D| × |roles| × |S| here; otherwise it reserves that product at its own step.
  let demandedReads = 0;
  let widths = 0;
  let known = 0;
  let corrections = 0;
  let discoveries = 0;
  let probes = 0;
  const demandedSlots = new Set<readonly number[]>();
  const originOf = (p: Prepared, link: Link): number => (link.kind === "parameter" ? p.origins[link.parameter]! : -1);
  for (const p of prepared) {
    const st = bodies[p.body]!.state;
    for (let k = 0; k < st.instructions.length; k += 1) {
      const ins = st.instructions[k]!;
      if (p.marked[k] !== 1) continue;
      if (ins.operation === "correct") {
        const c = ins.correct!;
        demandedReads += 1;
        corrections += 1;
        const S = p.slots[c.S]!.columns;
        for (const j of [c.S, c.H, c.P]) {
          const slot = p.slots[j]!.columns;
          widths += slot.length;
          demandedSlots.add(slot);
        }
        const d = originOf(p, ins.operands[0]!);
        const r = originOf(p, ins.operands[1]!);
        if (d >= 0 && r >= 0) {
          // Each factor is bounded by the run's own inputs; the product is checked before it is kept.
          const product = setSize(rootArgs[d]!) * setSize(rootArgs[r]!) * S.length;
          known += product;
        }
        continue;
      }
      if (ins.operation === "discover") {
        // docs/alg2/3-62-echoes.md, "Work and limits": one step and one width of S, even with no
        // demands; when K and roles both forward root arguments unchanged, |K| × |roles| × |S| uses.
        const S = p.slots[ins.discover!.S]!.columns;
        demandedReads += 1;
        discoveries += 1;
        widths += S.length;
        demandedSlots.add(S);
        const kk = originOf(p, ins.operands[0]!);
        const r = originOf(p, ins.operands[1]!);
        // Whole-and-parts (docs/alg2/3-63-inside.md, "Work"): (1 + r) × |S| per seed for r positive roles, zero otherwise.
        if (kk >= 0 && r >= 0) known += setSize(rootArgs[kk]!) * demandsPerRef(ins.discover!.mode, setSize(rootArgs[r]!), S.length);
        continue;
      }
      if (ins.operation !== "read" && ins.operation !== "probe") continue;
      demandedReads += 1;
      const slot = p.slots[ins.slot!]!.columns;
      widths += slot.length;
      // docs/alg2/3-64-ready.md, item 3: only a column of a demanded strict operation needs the answer
      // route, even for zero keys; a probe-only column is never asked for it.
      if (ins.operation === "read") demandedSlots.add(slot);
      else probes += 1;
      const link = ins.operands[0]!;
      if (link.kind === "parameter" && p.origins[link.parameter]! >= 0) known += setSize(rootArgs[p.origins[link.parameter]!]!) * slot.length;
    }
  }
  ProgramWork.widths(meter, widths);
  // Visit each distinct list once. Even before the width check, these lists contain at most
  // the root union members plus the members retained by restrictions.
  const answering = new Set<number>();
  for (const slot of demandedSlots) for (const c of slot) answering.add(c);
  // The width is already fixed. Let the preflight snapshot each column completely before a
  // getter for the next entry can change its coordinates or routes.
  const tableColumns = new Array<Column>(width);
  for (let j = 0; context === null && j < width; j += 1) {
    Object.defineProperty(tableColumns, j, { get() {
      if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
      return (columns as unknown[])[j];
    } });
  }
  const checkedColumns = context === null ? null : { names: meta.map((x) => x.name), prefixes: meta.map((x) => x.prefix), objects, requests };
  // Run-wide totals, local to this run even on a shared meter.
  let rows = 0;
  const evaluator = programEvaluator(ProgramWork.expressionMeter(meter), limits.occurrences, limits.resultNodes);
  // Reads alone use the 3.40 session and Sequence. A correction, discovery or probe
  // (docs/alg2/3-64-ready.md) selects the 3.45 stepper and seals one shared run. Both share the
  // stepper, preflight and counts.
  const ordinary = corrections === 0 && discoveries === 0 && probes === 0;
  const session = ordinary
    ? beginSequence(programKey, at0, tableColumns, demandedReads, widths, answering, known, dm, label, sequenceLimits, checkedColumns)
    : null;
  const mixed = ordinary
    ? null
    : beginProgramShared(programKey, at0, tableColumns, demandedReads, widths, answering, known, dm, label, sequenceLimits, checkedColumns,
      evaluator.rules(ruleLimits));
  const names = session !== null ? session.names : mixed!.names;
  const chargeRows = (n: number) => {
    ProgramWork.operandRows(meter, n);
    if (n > limits.operandRows - rows) throw new ExecutionLimit(`a run exceeds ${limits.operandRows} operand rows`);
    rows += n;
  };
  const instances: (InstanceState | null)[] = new Array(prepared.length).fill(null);
  const steps: (readonly [number, number])[] = [];
  const stepKeys: number[] = [];
  /** The global column and every (step, demand) use of each entry, by entry number. */
  const entryColumns: number[] = [];
  const entryUses: (readonly [number, number])[][] = [];
  type Failure = { readonly reason: "identity-conflict" | "incomplete" | "ambiguous" | "cycle"; readonly site: Site };

  /** Each marked instruction once, in declaration order, a call evaluated in place. */
  const run = (id: number, values: readonly Value[]): Failure | null => {
    const p = prepared[id]!;
    const body = bodies[p.body]!;
    const st = body.state;
    const n = st.instructions.length;
    const runs: (InstructionRun | null)[] = new Array(n).fill(null);
    const valueOf = (link: Link): Value => {
      if (link.kind === "parameter") return values[link.parameter]!;
      const r = runs[link.instruction]!;
      return r.ports === null ? r.value! : r.ports[link.port]!;
    };
    const valueBindings = (): (readonly [string, Value])[] => st.valueParameters.map((i) => [st.parameters[i]!.name, values[i]!] as const);
    for (let k = 0; k < n; k += 1) {
      const ins = st.instructions[k]!;
      if (p.marked[k] !== 1) continue;
      if (ins.operation === "read") {
        const link = ins.operands[0]!;
        const keys = valueOf(link);
        chargeRows(setSize(keys));
        ProgramWork.steps(meter, 1);
        const forwarded = link.kind === "parameter" && p.origins[link.parameter]! >= 0;
        const slot = p.slots[ins.slot!]!.columns;
        let read: StrictRead;
        const t = steps.length;
        if (session !== null) {
          const stepped = session.step(ins.index!, keys, forwarded, slot);
          if (!stepped.ok) return { reason: stepped.reason, site: at("instructions", k) };
          steps.push(Object.freeze([id, k] as const));
          stepKeys.push(setSize(keys));
          const f = stepped.step;
          const c = slot.length;
          for (let d = 0; d < f.entries.length; d += 1) {
            const e = f.entries[d]!;
            if (e === entryUses.length) {
              entryUses.push([]);
              entryColumns.push(slot[d % c]!);
              if (produce !== null) produce.demands.push(demandAt(f.demands, d));
            }
            entryUses[e]!.push(Object.freeze([t, d] as const));
          }
          const assembled = assembleStrict(f.index, f.keys, f.names, f.demands, dm);
          ProgramWork.assembly(meter);
          if (!assembled.ok) return { reason: "incomplete", site: at("instructions", k) };
          read = assembled.read;
        } else {
          // The shared stepper assembles the passed step itself, under the same count.
          const stepped = mixed!.read(ins.index!, keys, forwarded, slot);
          if (!stepped.ok) {
            if (stepped.assembled) ProgramWork.assembly(meter);
            return { reason: stepped.reason, site: at("instructions", k) };
          }
          ProgramWork.assembly(meter);
          steps.push(Object.freeze([id, k] as const));
          stepKeys.push(setSize(keys));
          read = stepped.value.read;
        }
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: strictValue(read), read, correction: null, discovery: null, step: t, operation: null, values: null, summary: null,
          child: -1, arguments: null, ports: null, executed: 0,
        });
        continue;
      }
      if (ins.operation === "probe") {
        // docs/alg2/3-64-ready.md, items 3–5: the key operand's rows, one step of the shared run over
        // this instance's effective slot, then the 3.22 report relation. Never an answer route.
        const link = ins.operands[0]!;
        const keys = valueOf(link);
        chargeRows(setSize(keys));
        ProgramWork.steps(meter, 1);
        const forwarded = link.kind === "parameter" && p.origins[link.parameter]! >= 0;
        const slot = p.slots[ins.slot!]!.columns;
        const stepped = mixed!.probe(ins.index!, keys, forwarded, slot);
        if (!stepped.ok) return { reason: stepped.reason, site: at("instructions", k) };
        const t = steps.length;
        steps.push(Object.freeze([id, k] as const));
        stepKeys.push(setSize(keys));
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: reportsValue(stepped.value.reports), read: null, correction: null, discovery: null, probe: stepped.value, step: t, operation: null,
          values: null, summary: null, child: -1, arguments: null, ports: null, executed: 0,
        });
        continue;
      }
      if (ins.operation === "discover") {
        // docs/alg2/3-62-echoes.md: both operand sizes first, then one step of the shared run over
        // the effective S of this instance.
        const seeds = valueOf(ins.operands[0]!);
        const roles = valueOf(ins.operands[1]!);
        chargeRows(setSize(seeds) + setSize(roles));
        ProgramWork.steps(meter, 1);
        const known = originOf(p, ins.operands[0]!) >= 0 && originOf(p, ins.operands[1]!) >= 0;
        const stepped = mixed!.discover(seeds, roles, p.slots[ins.discover!.S]!.columns, known, ins.discover!.mode);
        if (!stepped.ok) return { reason: stepped.reason, site: at("instructions", k) };
        if (stepped.value === null) throw new Error("a program discovery must produce a result");
        const t = steps.length;
        steps.push(Object.freeze([id, k] as const));
        stepKeys.push(-1);
        const discovery = stepped.value;
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: discovery.value, read: null, correction: null, discovery, step: t, operation: null, values: null, summary: null, child: -1,
          arguments: null, ports: null, executed: 0,
        });
        continue;
      }
      if (ins.operation === "correct") {
        // docs/alg2/3-46-handoff.md, "Authorize, mark and run": both operand sizes first, then the
        // rule bound to this instance's values, then one shared step over the effective S, H and P.
        const c = ins.correct!;
        const seeds = valueOf(ins.operands[0]!);
        const roles = valueOf(ins.operands[1]!);
        // docs/alg2/3-48-program-grants.md, "Work and stops": D, roles and every exists or correlate operand A at
        // each appearance, repeats included, in one check before the correction. Each A is the
        // actual Value of its producer in this instance, borrowed.
        const relations: Value[] = [];
        let operandRows = setSize(seeds) + setSize(roles);
        for (let j = 2; j < ins.operands.length; j += 1) {
          const g = valueOf(ins.operands[j]!);
          relations.push(g);
          operandRows += setSize(g);
        }
        chargeRows(operandRows);
        ProgramWork.steps(meter, 1);
        const bound = bindProgramRule(c.rule, valueBindings(), relations, ProgramWork.ruleMeter(meter));
        if (!bound.ok) throw new Error("a checked rule refused its checked bindings");
        const known = originOf(p, ins.operands[0]!) >= 0 && originOf(p, ins.operands[1]!) >= 0;
        const start = evaluator.remaining;
        const stepped = mixed!.correct({
          seeds, roles, rule: bound.rule, S: p.slots[c.S]!.columns, H: p.slots[c.H]!.columns, P: p.slots[c.P]!.columns, known,
        });
        if (!stepped.ok) return { reason: stepped.reason, site: at("instructions", k) };
        const t = steps.length;
        steps.push(Object.freeze([id, k] as const));
        stepKeys.push(-1);
        const correction = stepped.value.correction;
        const fields = inspectStanding(correctionStanding(correction));
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: null, read: null, correction, discovery: null, step: t, operation: null, values: null, summary: null, child: -1, arguments: null,
          ports: Object.freeze([fields.survivors, fields.causes, fields.decisions]), executed: start - evaluator.remaining,
        });
        continue;
      }
      if (ins.operation === "call") {
        const c = ins.call!;
        let relations = 0;
        for (const link of ins.operands) relations += setSize(valueOf(link));
        chargeRows(relations);
        // Value arguments once each, in order, before the child runs.
        let spent = 0;
        const bound: Value[] = [];
        for (const a of c.arguments) {
          if (a.link !== null) {
            ProgramWork.relationArgument(meter);
            bound.push(valueOf(a.link));
            continue;
          }
          const start = evaluator.remaining;
          const r = evaluator.argument(a.expression!, valueBindings());
          if (!r.ok) throw new Error("a checked argument refused its checked bindings");
          const used = start - evaluator.remaining;
          spent += used;
          ProgramWork.valueArgument(meter);
          bound.push(r.value);
        }
        const child = p.children[k]!;
        // docs/alg2/4-8-calls.md: every argument is produced and charged; record the entry
        // before the child's first instruction.
        if (calls !== null) calls.enter(id, k, child, prepared[child]!.path, bound);
        const failed = run(child, bound);
        if (failed !== null) return { reason: failed.reason, site: prefixed("instructions", k, failed.site) };
        const results = instances[child]!.results;
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: null, read: null, correction: null, discovery: null, step: null, operation: null, values: null, summary: null,
          child, arguments: Object.freeze(bound), ports: Object.freeze(results.map((x) => x.value)), executed: spent,
        });
        continue;
      }
      const start = evaluator.remaining;
      if (ins.operation === "values") {
        const ran = evaluator.values(ins.checkedValues!, valueBindings());
        if (!ran.ok) throw new Error("a checked values item refused its checked bindings");
        const used = start - evaluator.remaining;
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: null, values: ran.run, summary: null, child: -1, arguments: null, ports: null,
          executed: used,
        });
        continue;
      }
      // Every operand position, both roles even when one operand fills both, before the operation.
      let operandRows = 0;
      for (const link of ins.operands) operandRows += setSize(valueOf(link));
      chargeRows(operandRows);
      const bindings = valueBindings();
      const self = ins.operands.length === 2 && ins.bindingNames[0] === ins.bindingNames[1];
      const count = self ? 1 : ins.operands.length;
      for (let j = 0; j < count; j += 1) bindings.push([ins.bindingNames[j]!, valueOf(ins.operands[j]!)]);
      if (ins.checkedSummary !== null) {
        const ran = evaluator.summary(ins.checkedSummary, bindings);
        if (!ran.ok) throw new Error("a checked summary refused its checked bindings");
        const used = start - evaluator.remaining;
        ProgramWork.resultNodes(meter, ran.run.resultNodes);
        ProgramWork.execute(meter);
        runs[k] = Object.freeze({
          value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: null, values: null, summary: ran.run, child: -1, arguments: null, ports: null,
          executed: used,
        });
        continue;
      }
      const ran = evaluator.operation(ins.checkedOperation!, bindings);
      // docs/alg2/3-60-unique.md: a requested key with two distinct right rows refuses at this
      // instruction, with every call prefix added on the way out; nothing later runs or is asked.
      if (!ran.ok && ran.reason === "ambiguous") return { reason: "ambiguous", site: at("instructions", k) };
      if (!ran.ok) throw new Error("a checked operation refused its checked bindings");
      const used = start - evaluator.remaining;
      // Only expand, join and attach draw on the shared result nodes; the charge follows completion.
      if (ins.operation === "expand" || ins.operation === "join" || ins.operation === "attach") ProgramWork.resultNodes(meter, ran.run.resultNodes);
      ProgramWork.execute(meter);
      runs[k] = Object.freeze({
        value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: ran.run, values: null, summary: null, child: -1, arguments: null, ports: null,
        executed: used,
      });
    }
    const results = p.requested.map((o) => Object.freeze({ label: st.outputs[o]!.name, output: o, value: valueOf(st.outputs[o]!.operand) }));
    ProgramWork.executedInstance(meter);
    instances[id] = Object.freeze({
      body: p.body, plan: body.plan, state: st, parent: p.parent, call: p.call, path: p.path,
      arguments: Object.freeze(values.slice()), requested: p.requested, instructions: Object.freeze(runs),
      children: Object.freeze(p.children.slice()), results: Object.freeze(results), slots: p.slots,
    });
    return null;
  };
  const failed = run(0, rootArgs);
  if (failed !== null) return refuse(failed.reason, failed.site);
  // Never return a handle from a symbolic experiment.
  if (label !== null) return { ok: true, run: null };
  const sequence = session !== null ? session.seal() : null;
  const shared = mixed !== null ? sealProgramShared(programKey, mixed.seal()) : null;

  const sealed = instances as InstanceState[];
  for (const x of sealed[0]!.results) ProgramWork.result(meter, setSize(x.value));
  let links = 0;
  for (const inst of sealed) {
    for (let k = 0; k < inst.instructions.length; k += 1) {
      const r = inst.instructions[k];
      if (r === null || r === undefined) continue;
      const ins = inst.state.instructions[k]!;
      links += 1 + ins.operands.length + (ins.call === null ? 0 : 1 + ins.call.arguments.length) + (ins.correct === null ? 0 : 3);
    }
    links += inst.results.length + (inst.parent >= 0 ? 1 : 0);
  }
  ProgramWork.retain(meter, links + steps.length);
  // The entry index for inspection: one column link per entry and one link per use. A shared run
  // keeps its own index of the same size.
  let uses = 0;
  for (const u of entryUses) uses += u.length;
  if (shared !== null) {
    uses = 0;
    for (let t = 0; t < steps.length; t += 1) {
      for (const kind of ["read", "incoming", "endpoint", "source", "discovery", "probe"] as const) uses += sharedDemands(shared, t, kind);
    }
    ProgramWork.entryLinks(meter, sharedEntries(shared) + uses);
  } else {
    ProgramWork.entryLinks(meter, entryColumns.length + uses);
  }
  return {
    ok: true,
    run: constructRun(Object.freeze({
      plan: bodies[0]!.plan,
      graph: graph === null ? null : (plan as ProgramGraph),
      instances: Object.freeze(sealed),
      sequence,
      shared,
      steps: Object.freeze(steps),
      stepKeys: Object.freeze(stepKeys),
      names,
      entries: Object.freeze(entryColumns.map((column, e) => Object.freeze({ column, uses: Object.freeze(entryUses[e]!) }))),
      context: context === null ? null : Object.freeze({
        declared: Object.freeze(records.map((r): DeclaredState => Object.freeze({
          body: r.body, plan: bodies[r.body]!.plan, state: bodies[r.body]!.state, parent: r.parent, call: r.call, path: r.path,
          children: r.children, slots: r.slots, executed: r.executed,
        }))),
        records: Object.freeze(prepared.map((p) => p.declared)),
        decisions: Object.freeze(decisions),
        columns: meta,
        restrictions: Object.freeze(restricted),
        targets: Object.freeze(targets),
      }),
      observed: observe === null ? null : observedOf(sealed[0]!),
    })),
  };

  /** The designated outputs of the root in declaration order and their local values. */
  function observedOf(top: InstanceState): ObservedState {
    const candidates: number[] = [];
    for (let o = 0; o < s.outputs.length; o += 1) if (designated[o] === 1) candidates.push(o);
    const values = candidates.map((o) => {
      const link = s.outputs[o]!.operand;
      if (link.kind === "parameter") return top.arguments[link.parameter]!;
      const r = top.instructions[link.instruction]!;
      return r.ports === null ? r.value! : r.ports[link.port]!;
    });
    // An authorized execution requesting Basis or Replay exposes only the lower Candidates
    // projection (docs/alg2/4-8-calls.md); the request stays in the decision and the root.
    const exposed: ObservationLevel = level === "answer" ? "answer" : "candidates";
    return Object.freeze({ level: exposed, answer: top.requested, candidates: Object.freeze(candidates), values: Object.freeze(values) });
  }
}
