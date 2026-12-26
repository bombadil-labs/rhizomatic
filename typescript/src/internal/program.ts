// Program checking, resolution and execution: spec/alg2/09-programs.md and 11-program-bytes.md.

import { comparePrefixes, prefixOctets } from "./request.ts";
import { compareBytes } from "./restricted.ts";
import { type StrictRead } from "./strict.ts";
import { isValue, setSize, type Value } from "../value.ts";
import { Budget, ExecutionLimit, INSTRUCTION_RUN_NODES, limitDetail, markLimit } from "./budget.ts";
import { assembleStrictIn } from "./strict.ts";
import { buildSharedBindings } from "./value/evaluate.ts";
import { programTypeMatches } from "./value/plan.ts";
import { programEvaluator } from "./value/evaluator.ts";
import { bindProgramRule } from "./value/rule.ts";
import { inspectStanding } from "./standing-handle.ts";
import type { Column } from "./acquire.ts";
import { beginSequence } from "./session.ts";
import { beginProgramShared } from "./shared.ts";
import { demandsPerRef } from "./discover.ts";
import {
  checkedLevel, type Observation, type ObservationLevel, sealRefusal, sealSuccess,
} from "./observation.ts";
import {
  type Body, constructRun, type DeclaredState, type InstanceState, type InstructionRun, type Link,
  type ObservedState, openGraph, openPlan, openRun, type PlanState, type Prepared,
  type ProgramGraph, type ProgramPlan, type ProgramRun, type RunProgramResult, type Site,
  type SlotBinding,
} from "./program/state.ts";
import { at, GENERATION, prefixed, PROFILE, ROOT } from "./program/check.ts";
import {
  type Assigned, basisLevel, type Binding, type BoundRoot, type CallHook,
  type Decision, replayLevel, type Restricted, type RootHook,
  type RootLevel, rootLevel, snapshotAssignments, snapshotContextColumns, snapshotRestrictions,
} from "./program/binding.ts";
import {
  type BasisCapture, type BasisInputs, runBasisInputs, type VerifySupply,
} from "./program/basis-inputs.ts";
import { fmtType, refusalWhy, safeName, safeText, withWhy } from "./why.ts";

export {
  type Body as CheckedBody, boundByName, type CheckProgramResult, type DiscoverMode,
  type ExpressionSpan, type Link as CheckedLink, type OperandLink, type Operation, ProgramGraph,
  ProgramPlan, ProgramRun, type ResolveProgramResult, type Section,
  type Site,
} from "./program/state.ts";
export { checkProgramBytes } from "./program/check.ts";
export { resolveProgramGraph } from "./program/resolve.ts";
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
  runArgument, runGraph, runInstances, runPlan, type RunResult, runResult, runResults, runSelection,
} from "./program/run-fields.ts";
export { runCandidate, runObserved } from "./program/context-fields.ts";

/** Count the root and every declared call, including idle sites. Saturate one over the limit. */
export function checkCallInstances(bodies: readonly Body[], budget: Budget): void {
  const ceiling = budget.limits.callInstances;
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
  budget.checkCallInstances(size(0));
}

export type ObservedResult =
  | { readonly ok: true; readonly run: ProgramRun; readonly observation: Observation }
  | {
    readonly ok: false; readonly reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle"; readonly site: Site;
    readonly observation: Observation;
  };

export function runObservedIn(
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
  budget: Budget = new Budget(),
): ObservedResult {
  const r = execute(plan, args, selection, clock, { table, assignments, restrictions, decide, observe: { candidates, level } },
    budget);
  return observedOutcome(r);
}

function observedOutcome(r: RunProgramResult | { readonly ok: true; readonly run: null; readonly bound?: unknown }): ObservedResult {
  if (!r.ok) return withWhy({ ok: false, reason: r.reason, site: r.site, observation: sealRefusal(r.reason, r.site) }, refusalWhy(r));
  if (r.run === null) throw new Error("an executed run returns its run");
  const local = openRun(r.run);
  const o = local.observed!;
  const top = local.instances[0]!;
  const answer = top.results;
  const designated = o.level === "candidates"
    ? o.candidates.map((c, i) => ({ label: top.state.outputs[c]!.name, value: o.values[i]! }))
    : null;
  return { ok: true, run: r.run, observation: sealSuccess(answer, designated) };
}

export function bindRootIn(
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
  budget: Budget = new Budget(),
): { readonly ok: true; readonly bound: unknown } | { readonly ok: false; readonly reason: "invalid-binding"; readonly site: Site } {
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  const r = execute(graph, args, selection, clock, { table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    budget);
  if (!r.ok) {
    if (r.reason !== "invalid-binding") throw new Error("a binding refuses only invalid-binding");
    return withWhy({ ok: false, reason: r.reason, site: r.site }, refusalWhy(r));
  }
  if (!("bound" in r)) throw new Error("an authorized root stops after binding");
  return { ok: true, bound: r.bound };
}

export function runRootIn(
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
  budget: Budget = new Budget(),
): ObservedResult {
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  const r = execute(graph, args, selection, clock, { table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    budget, hook.calls);
  return observedOutcome(r);
}

export function produceRootIn(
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
  budget: Budget = new Budget(),
  replay = false,
  verify: VerifySupply | null = null,
): { outcome: ObservedResult; inputs: BasisInputs | null } {
  if (openGraph(graph) === null) throw new TypeError("expected a resolved graph");
  if (verify !== null && replay === true) throw new Error("a verification keeps the original level");
  const capture: BasisCapture = { relations: null, demands: [], replay: replay === true, verify };
  const r = execute(graph, args, selection, clock, { table, assignments, restrictions, decide, observe: { candidates, level }, root: hook },
    budget, null, capture);
  const outcome = observedOutcome(r);
  return { outcome, inputs: outcome.ok ? runBasisInputs(outcome.run, capture) : null };
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

function execute(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  binding: Binding,
  budget: Budget,
  // Never take a recorder from a caller-supplied binding hook.
  calls: CallHook | null = null,
  produce: BasisCapture | null = null,
): RunProgramResult | { readonly ok: true; readonly run: null; readonly bound?: unknown } {
  const graph = openGraph(plan);
  let bodies: readonly Body[];
  if (graph !== null) {
    bodies = graph.bodies;
  } else {
    const s = openPlan(plan);
    bodies = [{ plan: plan as ProgramPlan, state: s, targets: [] }];
  }
  const s = bodies[0]!.state;
  if (clock !== null && typeof clock !== "bigint" && clock !== "missing") {
    throw new TypeError("the clock is null, a bigint Time or \"missing\"");
  }
  /** The clock of every prefix; a missing clock is refused at the root before any prefix is used. */
  const at0: bigint | null = clock === "missing" ? null : (clock as bigint | null);

  const supplied: { readonly name: string; readonly value: Value }[] = [];
  if (!Array.isArray(args)) throw new TypeError("the arguments must be an array");
  budget.step(args.length);
  for (let i = 0; i < args.length; i += 1) {
    const entry: unknown = args[i];
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new TypeError("an argument is a [name, Value] pair");
    }
    const name: unknown = entry[0];
    const value: unknown = entry[1];
    if (typeof name !== "string") throw new TypeError("an argument name is Text");
    if (!isValue(value)) throw new TypeError("an argument is a checked Value");
    supplied.push({ name, value });
  }
  const labels: string[] = [];
  if (!Array.isArray(selection)) throw new TypeError("the selection must be an array");
  budget.step(selection.length);
  for (let i = 0; i < selection.length; i += 1) {
    const label: unknown = selection[i];
    if (typeof label !== "string") throw new TypeError("a selected label is Text");
    labels.push(label);
  }
  // An observed run: the candidate list, bounded before any entry is read, then the level.
  const observe = binding.observe;
  const designations: string[] = [];
  const root = binding.root ?? null;
  if (!Array.isArray(observe.candidates)) throw new TypeError("the candidates must be an array");
  budget.step(observe.candidates.length);
  for (let i = 0; i < observe.candidates.length; i += 1) {
    const label: unknown = observe.candidates[i];
    if (typeof label !== "string") throw new TypeError("a candidate label is Text");
    designations.push(label);
  }
  const level: RootLevel = root === null
    ? checkedLevel(observe.level)
    : produce && produce.verify === null ? (produce.replay ? replayLevel(observe.level) : basisLevel(observe.level)) : rootLevel(observe.level);
  const columns: unknown = binding.table;
  if (!Array.isArray(columns)) throw new TypeError("the table must be an array");
  const width = columns.length;
  budget.checkKeyColumns(width);
  const assigned = snapshotAssignments(binding.assignments, width, budget);
  // A context: the restrictions, the decision function, then each column's metadata once.
  const restricted = snapshotRestrictions(binding.restrictions, budget);
  if (typeof binding.decide !== "function") throw new TypeError("the decision lookup must be a function");
  const decide = binding.decide as (decision: Decision) => unknown;
  let { columns: meta, objects } = snapshotContextColumns(columns, width, at0, budget);

  const refuse = (reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle", site: Site, why?: string): RunProgramResult =>
    withWhy({ ok: false, reason, site }, why);

  // A standalone plan with imports has no resolved children: as with every child missing.
  if (graph === null && s.imports.length > 0) return refuse("invalid-program", at("imports", 0), `import ${safeName(s.imports[0]!.name)} requires a resolved program graph`);

  // Binding in 09 §4 order: the root, then each parameter in declaration order, then each root
  // slot in declaration order, unused ones included.
  const selected = new Uint8Array(s.outputs.length);
  let rootWhy: string | undefined;
  let rootFault = labels.length === 0;
  if (rootFault) rootWhy = "at least one answer output must be selected";
  for (const label of labels) {
    const o = s.outputIndex.get(label);
    if (o === undefined) { rootFault = true; rootWhy ??= `unknown answer output ${safeName(label)}`; }
    else if (selected[o] === 1) { rootFault = true; rootWhy ??= `duplicate answer output ${safeName(label)}`; }
    else selected[o] = 1;
  }
  const counts = new Uint32Array(s.parameters.length);
  const bound: (Value | undefined)[] = new Array(s.parameters.length).fill(undefined);
  for (const a of supplied) {
    const i = s.parameterIndex.get(a.name);
    if (i === undefined) {
      rootFault = true;
      rootWhy ??= `unknown argument ${safeName(a.name)}`;
      continue;
    }
    counts[i]! += 1;
    bound[i] = a.value;
  }
  // The assignments of each root slot, by name; an unknown name belongs to the root.
  const bySlot: Assigned[][] = s.slots.map(() => []);
  for (const a of assigned) {
    const j = s.slotIndex.get(a.name);
    if (j === undefined) { rootFault = true; rootWhy ??= `unknown slot ${safeName(a.name)}`; }
    else bySlot[j]!.push(a);
  }
  let bindWhy: string | undefined;
  const failBind = (site: Site, why?: string): Site => { bindWhy = why; return site; };
  const parameterFault = (): Site | null => {
    for (let i = 0; i < s.parameters.length; i += 1) {
      const p = s.parameters[i]!;
      if (counts[i] === 0) return failBind(at("parameters", i), `missing required argument ${safeName(p.name)}`);
      if (counts[i]! > 1) return failBind(at("parameters", i), `duplicate argument ${safeName(p.name)}`);
      if (!programTypeMatches(p.checked, bound[i]!)) return failBind(at("parameters", i), `argument ${safeName(p.name)} does not match declared type ${fmtType(p.type)}`);
    }
    return null;
  };
  const rootArgs = bound as Value[];

  const requestedRoot: number[] = [];
  for (let o = 0; o < s.outputs.length; o += 1) if (selected[o] === 1) requestedRoot.push(o);

  // The same walk marks demand in every instance (09 §5). An observed root runs it early,
  // recording relation parameters too so binding can check designations (10 §1).
  function markDemand(st: PlanState, requested: readonly number[], parameters?: Uint8Array): Uint8Array {
    const marked = new Uint8Array(st.instructions.length);
    const touch = (link: Link): void => {
      if (link.kind === "instruction") marked[link.instruction] = 1;
      else if (parameters !== undefined && parameters[link.parameter] !== 1) parameters[link.parameter] = 1;
    };
    for (const o of requested) touch(st.outputs[o]!.operand);
    for (let k = marked.length - 1; k >= 0; k -= 1) {
      if (marked[k] !== 1) continue;
      for (const link of st.instructions[k]!.operands) touch(link);
    }
    return marked;
  }

  let rootMarks: Uint8Array | undefined;
  const designated = new Uint8Array(s.outputs.length);
  function designationFault(): string | null {
    const parameters = new Uint8Array(s.parameters.length);
    rootMarks = markDemand(s, requestedRoot, parameters);
    if (produce !== null) produce.relations = parameters;
    for (const label of designations) {
      const o = s.outputIndex.get(label);
      if (o === undefined) return `unknown candidate output ${safeName(label)}`;
      if (designated[o] === 1) return `duplicate candidate output ${safeName(label)}`;
      if (selected[o] === 1) return `output ${safeName(label)} cannot be both an answer and a candidate`;
      designated[o] = 1;
      const link = s.outputs[o]!.operand;
      if ((link.kind === "instruction" ? rootMarks[link.instruction] : parameters[link.parameter]) !== 1) {
        return `candidate output ${safeName(label)} is not depended on by any selected answer (${labels.map(safeName).join(", ")})`;
      }
    }
    return null;
  }

  // Binding runs before demand: decisions at every declared site of every declared instance.
  const records: DeclRecord[] = [];
  const decisions: Decision[] = [];
  /** The declared record each restriction addresses, once its path is walked. */
  const targets: number[] = new Array(restricted.length).fill(-1);
  const bindFault = bindContext();
  if (bindFault !== null) return refuse("invalid-binding", bindFault, bindWhy);
  if (root !== null) {
    const emitted = root.emit(boundRoot());
    if (calls === null && !produce) return { ok: true, run: null, bound: emitted };
  }
  if (produce?.verify) {
    const supplied = root === null ? null : produce.verify.objects;
    if (supplied === null || supplied.length !== objects.length) throw new Error("a verification supplies every column after its root");
    objects = supplied;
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
        changed.push({ path: rec.path, slot: j, retained: r.retained });
      }
    }
    return {
      pin: s.pin.slice(),
      args: rootArgs.slice(),
      outputs: requestedRoot.slice(),
      candidates: candidates,
      level,
      at: at0,
      columns: meta,
      slots: records[0]!.slots.map((b) => b.columns),
      changed: changed,
    };
  }

  /** One declared instance under construction; its slots are filled by the binding walk. */
  interface DeclRecord {
    readonly body: number;
    readonly parent: number;
    readonly call: number;
    readonly path: readonly number[];
    readonly children: Int32Array;
    bySlot: Map<number, number[]> | null;
    /** A restriction at this call path names no slot of the child. */
    missing: boolean;
    readonly slots: SlotBinding[];
    executed: number;
  }

  function pathStr(list: readonly { readonly body: number; readonly parent: number; readonly call: number }[], id: number): string {
    const parts: string[] = [];
    for (let cur = id; cur > 0; cur = list[cur]!.parent) {
      const rec = list[cur]!, up = bodies[list[rec.parent]!.body]!.state, ins = up.instructions[rec.call]!;
      parts.push(`${safeText(ins.name)}:${safeText(up.imports[ins.call!.import]!.name)}`);
    }
    if (parts.length === 0) return "root";
    parts.reverse();
    return `root/${(parts.length <= 8 ? parts : [...parts.slice(0, 4), `...(${parts.length - 8} more)...`, ...parts.slice(-4)]).join("/")}`;
  }

  function bindContext(): Site | null {
    budget.place = "root";
    checkCallInstances(bodies, budget);
    const build = (b: number, parent: number, call: number, path: readonly number[]): number => {
      const id = records.length;
      const st = bodies[b]!.state;
      const children = new Int32Array(st.instructions.length).fill(-1);
      records.push({ body: b, parent, call, path, children, bySlot: null, missing: false, slots: new Array(st.slots.length), executed: -1 });
      budget.place = pathStr(records, id);
      budget.step(st.instructions.length);
      budget.spendRunNodes(st.instructions.length, "run");
      for (let k = 0; k < st.instructions.length; k += 1) {
        const c = st.instructions[k]!.call;
        if (c !== null) children[k] = build(bodies[b]!.targets[c.import]!, id, k, [...path, k]);
      }
      return id;
    };
    build(0, -1, -1, []);
    budget.place = "root";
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

    const cloneDecision = (d: Decision): Decision => {
      switch (d.kind) {
        case "execution":
          return {
            ...d,
            path: d.path.slice(),
            selection: d.selection.slice(),
            ...(d.candidates === undefined ? {} : { candidates: d.candidates.slice() }),
            ...(d.publications === undefined ? {} : { publications: d.publications.map((p) => ({ path: [...p.path], ref: p.ref })) }),
          };
        case "slot":
          return { ...d, path: d.path.slice(), columns: d.columns.slice(), parents: d.parents === null ? null : d.parents.slice() };
        case "key":
        case "probe":
        case "discovery":
        case "parts":
          return { ...d, path: d.path.slice(), columns: d.columns.slice() };
        case "correction":
          return { ...d, path: d.path.slice(), slots: d.slots.map((s) => ({ slot: s.slot, columns: s.columns.slice() })) };
        case "argument":
          return { ...d, path: d.path.slice() };
      }
    };

    const ask = (input: Decision): boolean => {
      const reply: unknown = decide!(cloneDecision(input));
      if (reply === true) {
        decisions.push(input);
        return true;
      }
      if (reply === false || reply === undefined) return false;
      throw new TypeError("a decision is true, false or absent");
    };

    const execution: Decision = root === null
      ? {
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: labels.slice(), level,
        candidates: designations.slice(),
      }
      : calls === null
      ? {
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: labels.slice(), level,
        candidates: designations.slice(), batch: root.batch, publications: root.publications,
      }
      : {
        kind: "execution", path: records[0]!.path, pin: hexOf(s.pin), selection: labels.slice(), level,
        candidates: designations.slice(), batch: root.batch, publications: root.publications, recordCalls: true,
      };
    if (!ask(execution)) return failBind(ROOT, "execution was denied");
    if (clock === "missing") return failBind(ROOT, "clock is missing");
    if (unknownPath) return failBind(ROOT, "restriction names an unknown call path");
    if (rootFault) return failBind(ROOT, rootWhy);
    // An observed run checks its designations with the other root faults, by the one root walk.
    const df = designationFault();
    if (df !== null) return failBind(ROOT, df);
    const pf = parameterFault();
    if (pf !== null) return pf;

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
          budget.compareOctets(charge);
          if (j === from) return null;
          const f = comparePrefixes(p.prefix, q.prefix);
          if (!f.source || !f.revision || f.scope) return null;
          if (compareBytes(p.trust.authority, q.trust.authority) !== 0 || compareBytes(p.trust.choice, q.trust.choice) !== 0) return null;
          if (q.generation !== GENERATION || q.profile !== PROFILE) return null;
          c = j;
        }
        if (seen.has(c)) return null;
        seen.add(c);
        cols.push(c);
        parents.push(i);
      }
      if (unchanged && ret.length === parent.length) return null;
      return { columns: cols, parents: parents };
    };

    const walk = (d: number): Site | null => {
      const rec = records[d]!;
      const st = bodies[rec.body]!.state;
      const path = rec.path;
      for (let j = 0; j < st.slots.length; j += 1) {
        let b: SlotBinding;
        const slot = st.slots[j]!;
        if (rec.parent < 0) {
          const mine = bySlot[j]!;
          if (mine.length === 0) return failBind(at("slots", j), `missing binding for slot ${safeName(slot.name)}`);
          if (mine.length > 1) return failBind(at("slots", j), `duplicate binding for slot ${safeName(slot.name)}`);
          if (mine[0]!.invalid) return failBind(at("slots", j), `invalid binding for slot ${safeName(slot.name)}`);
          const flat = mine[0]!.columns;
          for (const c of flat) if (meta[c]!.generation !== GENERATION || meta[c]!.profile !== PROFILE) return failBind(at("slots", j), `slot ${safeName(slot.name)} column has unsupported generation or profile`);
          // A batch root slot requires an explicit batch grant, checked before its slot decision even if unused.
          if (slot.mode === "batch" && root?.batch !== true) return failBind(at("slots", j), `batch slot ${safeName(slot.name)} requires batch permission ("batch": true)`);
          b = { caller: -1, root: j, columns: flat, parents: null, restriction: -1 };
        } else {
          const up = records[rec.parent]!;
          const caller = bodies[up.body]!.state.instructions[rec.call]!.call!.sources[j]!.caller;
          const from = up.slots[caller]!;
          const mine = rec.bySlot?.get(j);
          if (mine === undefined) {
            b = { caller, root: from.root, columns: from.columns, parents: null, restriction: -1 };
          } else {
            if (mine.length !== 1 || restricted[mine[0]!]!.override) return failBind(at("slots", j), `invalid restriction for slot ${safeName(slot.name)}`);
            const r = restricted[mine[0]!]!;
            const result = narrow(from.columns, r);
            if (result === null) return failBind(at("slots", j), `invalid narrowing restriction for slot ${safeName(slot.name)}`);
            b = { caller, root: from.root, columns: result.columns, parents: result.parents, restriction: r.index };
          }
        }
        if (!ask({ kind: "slot", path, ordinal: j, columns: b.columns, parents: b.parents })) return failBind(at("slots", j), `slot ${safeName(slot.name)} binding was denied`);
        rec.slots[j] = b;
      }
      for (let k = 0; k < st.instructions.length; k += 1) {
        const ins = st.instructions[k]!;
        if (ins.operation === "read" || ins.operation === "probe") {
          const local = ins.slot!;
          const kind = ins.operation === "read" ? "key" as const : "probe" as const;
          if (!ask({ kind, path, ordinal: k, slot: local, columns: rec.slots[local]!.columns })) return failBind(at("instructions", k), `${kind} flow at instruction ${safeName(ins.name)} was denied`);
        } else if (ins.correct !== null) {
          const c = ins.correct;
          const binding = (j: number) => ({ slot: j, columns: rec.slots[j]!.columns });
          const slots = [binding(c.S), binding(c.H), binding(c.P)];
          if (!ask({ kind: "correction", path, ordinal: k, slots })) return failBind(at("instructions", k), `correction flow at instruction ${safeName(ins.name)} was denied`);
        } else if (ins.discover !== null) {
          const local = ins.discover.S;
          const kind = ins.discover.mode === "whole" ? "discovery" as const : "parts" as const;
          if (!ask({ kind, path, ordinal: k, slot: local, columns: rec.slots[local]!.columns })) {
            return failBind(at("instructions", k), `${kind} flow at instruction ${safeName(ins.name)} was denied`);
          }
        } else if (ins.call !== null) {
          if (!ask({ kind: "argument", path, ordinal: k })) return failBind(at("instructions", k), `argument flow at call ${safeName(ins.name)} was denied`);
          const child = rec.children[k]!;
          if (records[child]!.missing) return failBind(at("instructions", k), `restriction at call ${safeName(ins.name)} names an unknown child slot`);
          const fault = walk(child);
          if (fault !== null) return prefixed("instructions", k, fault);
        }
      }
      return null;
    };
    const r = walk(0);
    budget.place = undefined;
    return r;
  }

  // Demand per instance, back from selected outputs/ports; a demanded call demands every argument producer and all its selected ports.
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
    records[declared]!.executed = id;
    for (let k = 0; k < n; k += 1) {
      const c = st.instructions[k]!.call;
      if (marked[k] !== 1 || c === null) continue;
      const target = bodies[b]!.targets[c.import]!;
      const childOrigins = new Int32Array(c.arguments.length).fill(-1);
      c.arguments.forEach((a, j) => {
        if (a.link !== null && a.link.kind === "parameter") childOrigins[j] = origins[a.link.parameter]!;
      });
      const record = records[declared]!.children[k]!;
      children[k] = instantiate(target, id, k, records[record]!.path, c.selected, childOrigins,
        records[record]!.slots, record);
    }
    return id;
  };
  const rootOrigins = new Int32Array(s.parameters.length).fill(-1);
  s.parameters.forEach((p, i) => {
    if (p.kind === "relation") rootOrigins[i] = i;
  });
  instantiate(0, -1, -1, records[0]!.path, requestedRoot, rootOrigins, records[0]!.slots, 0, rootMarks);

  let demandedReads = 0;
  let widths = 0;
  let known = 0;
  let corrections = 0;
  let discoveries = 0;
  let probes = 0;
  const demandedSlots = new Set<readonly number[]>();
  const originOf = (p: Prepared, link: Link): number => (link.kind === "parameter" ? p.origins[link.parameter]! : -1);
  let kcPlace: string | undefined;
  const addKnown = (n: number, p: Prepared, name: string): void => {
    known += n;
    if (kcPlace === undefined && known > budget.keyColumns) kcPlace = `${pathStr(prepared, prepared.indexOf(p))} instruction ${safeName(name)}`;
  };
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
        if (d >= 0 && r >= 0) addKnown(setSize(rootArgs[d]!) * setSize(rootArgs[r]!) * S.length, p, ins.name);
        continue;
      }
      if (ins.operation === "discover") {
        const S = p.slots[ins.discover!.S]!.columns;
        demandedReads += 1;
        discoveries += 1;
        widths += S.length;
        demandedSlots.add(S);
        const kk = originOf(p, ins.operands[0]!);
        const r = originOf(p, ins.operands[1]!);
        if (kk >= 0 && r >= 0) addKnown(setSize(rootArgs[kk]!) * demandsPerRef(ins.discover!.mode, setSize(rootArgs[r]!), S.length), p, ins.name);
        continue;
      }
      if (ins.operation !== "read" && ins.operation !== "probe") continue;
      demandedReads += 1;
      const slot = p.slots[ins.slot!]!.columns;
      widths += slot.length;
      // Only columns used by a demanded strict operation need an answer route; probe-only columns are never asked.
      if (ins.operation === "read") demandedSlots.add(slot);
      else probes += 1;
      const link = ins.operands[0]!;
      if (link.kind === "parameter" && p.origins[link.parameter]! >= 0) addKnown(setSize(rootArgs[p.origins[link.parameter]!]!) * slot.length, p, ins.name);
    }
  }
  // Visit each distinct list once. Even before the width check, these lists contain at most
  // the root union members plus the members retained by restrictions.
  const answering = new Set<number>();
  for (const slot of demandedSlots) for (const c of slot) answering.add(c);
  const checkedColumns = { names: meta.map((x) => x.name), prefixes: meta.map((x) => x.prefix), objects };
  const evaluator = programEvaluator(budget);
  const ordinary = corrections === 0 && discoveries === 0 && probes === 0;
  let session: ReturnType<typeof beginSequence> | null, mixed: ReturnType<typeof beginProgramShared> | null;
  try {
    session = ordinary ? beginSequence(demandedReads, widths, answering, known, budget, checkedColumns) : null;
    mixed = ordinary ? null : beginProgramShared(demandedReads, widths, answering, known, budget, checkedColumns, evaluator.rules());
  } catch (e) {
    const d = limitDetail(e);
    if (e instanceof ExecutionLimit && kcPlace && d?.name === "keyColumns" && !d.place) markLimit(e, d.name, d.reached, d.limit, kcPlace);
    throw e;
  }
  const names = session !== null ? session.names : mixed!.names;
  const chargeRows = (n: number) => {
    budget.step(n);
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
    const prevPlace = budget.place, progPath = pathStr(prepared, id);
    budget.place = progPath;
    try {
    budget.step(st.parameters.length);
    budget.spendRunNodes(st.parameters.length, "run");
    const sharedValues = buildSharedBindings(st.valueDecls, st.valueOrder, values);
    for (let k = 0; k < n; k += 1) {
      const ins = st.instructions[k]!;
      if (p.marked[k] !== 1) continue;
      budget.place = `${progPath} instruction ${safeName(ins.name)}`;
      budget.spendRunNodes(INSTRUCTION_RUN_NODES, "executed instruction");
      if (ins.operation === "read") {
        const link = ins.operands[0]!;
        const keys = valueOf(link);
        chargeRows(setSize(keys));
        const forwarded = link.kind === "parameter" && p.origins[link.parameter]! >= 0;
        const slot = p.slots[ins.slot!]!.columns;
        let read: StrictRead;
        const t = steps.length;
        if (session !== null) {
          const stepped = session.step(ins.index!, keys, forwarded, slot);
          if (!stepped.ok) return withWhy({ reason: stepped.reason, site: at("instructions", k) }, refusalWhy(stepped));
          steps.push([id, k] as const);
          stepKeys.push(setSize(keys));
          const f = stepped.step;
          const c = slot.length;
          for (let d = 0; d < f.entries.length; d += 1) {
            const e = f.entries[d]!;
            if (e === entryUses.length) {
              entryUses.push([]);
              entryColumns.push(slot[d % c]!);
              if (produce !== null) produce.demands.push(f.demands.entries[d]!);
            }
            entryUses[e]!.push([t, d] as const);
          }
          read = assembleStrictIn(f.index, f.keys, f.names, f.demands, budget);
        } else {
          const stepped = mixed!.read(ins.index!, keys, forwarded, slot);
          if (!stepped.ok) return withWhy({ reason: stepped.reason, site: at("instructions", k) }, refusalWhy(stepped));
          steps.push([id, k] as const);
          stepKeys.push(setSize(keys));
          read = stepped.value.read;
        }
        runs[k] = {
          value: read.value, read, correction: null, discovery: null, step: t, operation: null, values: null, summary: null,
          child: -1, arguments: null, ports: null,
        };
        continue;
      }
      if (ins.operation === "probe") {
        const link = ins.operands[0]!;
        const keys = valueOf(link);
        chargeRows(setSize(keys));
        const forwarded = link.kind === "parameter" && p.origins[link.parameter]! >= 0;
        const slot = p.slots[ins.slot!]!.columns;
        const stepped = mixed!.probe(ins.index!, keys, forwarded, slot);
        if (!stepped.ok) return withWhy({ reason: stepped.reason, site: at("instructions", k) }, refusalWhy(stepped));
        const t = steps.length;
        steps.push([id, k] as const);
        stepKeys.push(setSize(keys));
        runs[k] = {
          value: stepped.value.reports.value, read: null, correction: null, discovery: null, probe: stepped.value, step: t, operation: null,
          values: null, summary: null, child: -1, arguments: null, ports: null,
        };
        continue;
      }
      if (ins.operation === "discover") {
        const seeds = valueOf(ins.operands[0]!);
        const roles = valueOf(ins.operands[1]!);
        chargeRows(setSize(seeds) + setSize(roles));
        const known = originOf(p, ins.operands[0]!) >= 0 && originOf(p, ins.operands[1]!) >= 0;
        const stepped = mixed!.discover(seeds, roles, p.slots[ins.discover!.S]!.columns, known, ins.discover!.mode);
        if (!stepped.ok) return withWhy({ reason: stepped.reason, site: at("instructions", k) }, refusalWhy(stepped));
        if (stepped.value === null) throw new Error("a program discovery must produce a result");
        const t = steps.length;
        steps.push([id, k] as const);
        stepKeys.push(-1);
        const discovery = stepped.value;
        runs[k] = {
          value: discovery.value, read: null, correction: null, discovery, step: t, operation: null, values: null, summary: null, child: -1,
          arguments: null, ports: null,
        };
        continue;
      }
      if (ins.operation === "correct") {
        const c = ins.correct!;
        const seeds = valueOf(ins.operands[0]!);
        const roles = valueOf(ins.operands[1]!);
        const relations: Value[] = [];
        let operandRows = setSize(seeds) + setSize(roles);
        for (let j = 2; j < ins.operands.length; j += 1) {
          const g = valueOf(ins.operands[j]!);
          relations.push(g);
          operandRows += setSize(g);
        }
        chargeRows(operandRows);
        const bound = bindProgramRule(c.rule, sharedValues, relations);
        if (!bound.ok) throw new Error("a checked rule refused its checked bindings");
        const known = originOf(p, ins.operands[0]!) >= 0 && originOf(p, ins.operands[1]!) >= 0;
        const stepped = mixed!.correct({
          seeds, roles, rule: bound.rule, S: p.slots[c.S]!.columns, H: p.slots[c.H]!.columns, P: p.slots[c.P]!.columns, known,
        });
        if (!stepped.ok) return withWhy({ reason: stepped.reason, site: at("instructions", k) }, refusalWhy(stepped));
        const t = steps.length;
        steps.push([id, k] as const);
        stepKeys.push(-1);
        const correction = stepped.value.correction;
        const fields = inspectStanding(correction.standing);
        runs[k] = {
          value: null, read: null, correction, discovery: null, step: t, operation: null, values: null, summary: null, child: -1, arguments: null,
          ports: [fields.survivors, fields.causes, fields.decisions],
        };
        continue;
      }
      if (ins.operation === "call") {
        const c = ins.call!;
        let relations = 0;
        for (const link of ins.operands) relations += setSize(valueOf(link));
        chargeRows(relations);
        // Value arguments once each, in order, before the child runs.
        const bound: Value[] = [];
        for (const a of c.arguments) {
          if (a.link !== null) {
            bound.push(valueOf(a.link));
            continue;
          }
          const r = evaluator.argument(a.expression!, sharedValues);
          if (!r.ok) throw new Error("a checked argument refused its checked bindings");
          bound.push(r.value);
        }
        const child = p.children[k]!;
        if (calls !== null) calls.enter(id, k, child, prepared[child]!.path, bound);
        const failed = run(child, bound);
        if (failed !== null) return withWhy({ reason: failed.reason, site: prefixed("instructions", k, failed.site) }, refusalWhy(failed));
        const results = instances[child]!.results;
        runs[k] = {
          value: null, read: null, correction: null, discovery: null, step: null, operation: null, values: null, summary: null,
          child, arguments: bound, ports: results.map((x) => x.value),
        };
        continue;
      }
      if (ins.operation === "values") {
        const ran = evaluator.values(ins.checkedValues!, sharedValues);
        if (!ran.ok) throw new Error("a checked values item refused its checked bindings");
        runs[k] = {
          value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: null, values: ran.run, summary: null, child: -1, arguments: null, ports: null,
        };
        continue;
      }
      // Every operand position, both roles even when one operand fills both, before the operation.
      let operandRows = 0;
      for (const link of ins.operands) operandRows += setSize(valueOf(link));
      chargeRows(operandRows);
      const relBindings: (readonly [string, Value])[] = [];
      const self = ins.operands.length === 2 && ins.bindingNames[0] === ins.bindingNames[1];
      const count = self ? 1 : ins.operands.length;
      for (let j = 0; j < count; j += 1) relBindings.push([ins.bindingNames[j]!, valueOf(ins.operands[j]!)]);
      if (ins.checkedSummary !== null) {
        const ran = evaluator.summary(ins.checkedSummary, sharedValues, relBindings);
        if (!ran.ok) throw new Error("a checked summary refused its checked bindings");
        runs[k] = {
          value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: null, values: null, summary: ran.run, child: -1, arguments: null, ports: null,
        };
        continue;
      }
      const ran = evaluator.operation(ins.checkedOperation!, sharedValues, relBindings);
      if (!ran.ok && ran.reason === "ambiguous") return { reason: "ambiguous", site: at("instructions", k) };
      if (!ran.ok) throw new Error("a checked operation refused its checked bindings");
      runs[k] = {
        value: ran.run.result, read: null, correction: null, discovery: null, step: null, operation: ran.run, values: null, summary: null, child: -1, arguments: null, ports: null,
      };
    }
    const results = p.requested.map((o) => ({ label: st.outputs[o]!.name, output: o, value: valueOf(st.outputs[o]!.operand) }));
    instances[id] = {
      body: p.body, plan: body.plan, state: st, parent: p.parent, call: p.call, path: p.path,
      arguments: values.slice(), requested: p.requested, instructions: runs,
      children: p.children.slice(), results: results, slots: p.slots,
    };
    return null;
    } catch (e) {
      const d = limitDetail(e);
      if (e instanceof ExecutionLimit && d !== undefined && d.place === undefined && budget.place !== undefined)
        markLimit(e, d.name, d.reached, d.limit, budget.place);
      throw e;
    } finally { budget.place = prevPlace; }
  };
  const failed = run(0, rootArgs);
  if (failed !== null) return refuse(failed.reason, failed.site, refusalWhy(failed));
  const sequence = session !== null ? session.seal() : null;
  const shared = mixed !== null ? mixed.seal() : null;

  const sealed = instances as InstanceState[];
  return {
    ok: true,
    run: constructRun({
      plan: bodies[0]!.plan,
      graph: graph === null ? null : (plan as ProgramGraph),
      instances: sealed,
      sequence,
      shared,
      steps: steps,
      stepKeys: stepKeys,
      names,
      entries: entryColumns.map((column, e) => ({ column, uses: entryUses[e]! })),
      context: {
        declared: records.map((r): DeclaredState => ({
          body: r.body, plan: bodies[r.body]!.plan, state: bodies[r.body]!.state, parent: r.parent, call: r.call, path: r.path,
          children: r.children, slots: r.slots, executed: r.executed,
        })),
        records: prepared.map((p) => p.declared),
        decisions: decisions,
        columns: meta,
        restrictions: restricted,
        targets: targets,
      },
      observed: observedOf(sealed[0]!),
    }),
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
    // Requesting Basis or Replay exposes only the Candidates projection here; the requested level stays in the decision and root.
    const exposed: ObservationLevel = level === "answer" ? "answer" : "candidates";
    return { level: exposed, answer: top.requested, candidates: candidates, values: values };
  }
}

export interface ContextColumn extends Column {
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
