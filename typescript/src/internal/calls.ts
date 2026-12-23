// Authorized execution recording entered calls: spec/alg2/13-invocations.md §§1–4.

import { sha256 } from "./assertion.ts";
import { isRecordValue, isValue, type Value } from "../value.ts";
import { Budget, freshBudget, type Limits } from "./budget.ts";
import { sizeArgumentPairs, type SizedArguments, type RecordField } from "./value/bytes.ts";
import { compareCallBytes, identityKind, type InvocationIdentity } from "./invocation.ts";
import {
  bindRootIn as bindProgramRoot, produceRootIn, runCandidate, runInstances, runObserved, runRootIn,
  type Assignment, type BasisInputs, type BoundRoot, type CallHook, type Clock, type Decision,
  type ObservedResult, type Restriction, type VerifySupply,
} from "./program.ts";
import { assembleBasis, type BasisLinks, type Prepared } from "./produce.ts";
import { assembleReplay, type ReplayRecord, replayRecordEvaluation, replayRecordReplay } from "./retain.ts";
import { sameReplayItemIn, type ReplayItem } from "./replay.ts";
import { selectionChoices, type Selection } from "./publication.ts";
import { observationField, observationFields } from "./observation.ts";
import { sameBasisIn, type BasisItem } from "./basis.ts";
import { beginRoot, rootBindingDigest, type RootBinding, type RootColumn } from "./root.ts";
import { beginQuestion, finishQuestion, NEGATIVE, type MatchQuestionResult } from "./question.ts";
import { checkListedIn } from "./listed.ts";
import { prepareSupply, type Answer, type Supply } from "./reproduce.ts";
import { envelope, headSize, ItemWriter } from "./wire.ts";

interface EntryState {
  /** The entry position of the immediate caller, or -1 for the root. */
  readonly parent: number;
  /** The call instruction's ordinal in the caller. */
  readonly instruction: number;
  /** The full call path from the root, frozen and shared with the run. */
  readonly path: readonly number[];
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  /** The child's instance number in the run. */
  readonly instance: number;
}

interface TraceState {
  readonly root: RootBinding;
  readonly entries: readonly EntryState[];
  /** On success, the entry position of each run instance, -1 for the root; null after a refusal. */
  readonly byInstance: Int32Array | null;
}

const sealedTrace = Symbol("call trace");
let constructTrace: (state: TraceState) => CallTrace;
let openTrace: (x: unknown) => TraceState | null;

export class CallTrace {
  readonly #state: TraceState;
  private constructor(token: typeof sealedTrace, state: TraceState) {
    if (token !== sealedTrace) throw new TypeError("only an authorized execution produces a CallTrace");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructTrace = (state) => new CallTrace(sealedTrace, state);
    openTrace = (x) => (typeof x === "object" && x !== null && #state in x ? (x as CallTrace).#state : null);
  }
}

function traceOf(x: unknown): TraceState {
  const s = openTrace(x);
  if (s === null) throw new TypeError("expected a CallTrace");
  return s;
}
function entryOf(x: unknown, i: unknown): EntryState {
  const s = traceOf(x);
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= s.entries.length) throw new RangeError("an entry position is within the trace");
  return s.entries[i]!;
}

export function isCallTrace(x: unknown): x is CallTrace { return openTrace(x) !== null; }
export function traceRoot(t: CallTrace): RootBinding { return traceOf(t).root; }
/** The number of entered calls. */
export function traceEntries(t: CallTrace): number { return traceOf(t).entries.length; }
export function traceEntry(t: CallTrace, i: number): { readonly parent: number | null; readonly instruction: number; readonly path: number[]; readonly length: number } {
  const e = entryOf(t, i);
  return { parent: e.parent < 0 ? null : e.parent, instruction: e.instruction, path: e.path.slice(), length: e.bytes.length };
}
/** A fresh copy of the exact call item of entry i. */
export function traceBytes(t: CallTrace, i: number): Uint8Array { return new Uint8Array(entryOf(t, i).bytes); }
export function traceLength(t: CallTrace, i: number): number { return entryOf(t, i).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of entry i's item. */
export function traceDigest(t: CallTrace, i: number): Uint8Array { return new Uint8Array(entryOf(t, i).digest); }

function successOf(t: unknown): { s: TraceState; by: Int32Array } {
  const s = traceOf(t);
  if (s.byInstance === null) throw new TypeError("a refused execution has no run to link");
  return { s, by: s.byInstance };
}
/** On success: the run instance entered at entry i. Follow its arguments with runCall on the caller. */
export function traceInstance(t: CallTrace, i: number): number {
  const entry = entryOf(t, i);
  successOf(t);
  return entry.instance;
}
/** On success: the entry position of a run instance, or null for the root instance. */
export function instanceEntry(t: CallTrace, instance: number): number | null {
  const { by } = successOf(t);
  if (typeof instance !== "number" || !Number.isInteger(instance) || instance < 0 || instance >= by.length) throw new RangeError("an instance is within the run");
  const e = by[instance]!;
  return e < 0 ? null : e;
}

export interface RunCallsResult {
  readonly outcome: ObservedResult;
  /** The local diagnostic after a successful binding; null after a binding refusal. */
  readonly diagnostic: CallTrace | null;
}

/** The array head of a 13 §3 item, the domain, the generation and the profile: 28 octets. */
const ENVELOPE = envelope(6, "rhizomatic.call");

export function runCallsIn(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown,
  budget: Budget = new Budget(),
): RunCallsResult {
  const begun = beginRoot(selection, batch, budget);
  const entries: EntryState[] = [];
  /** The entry position of each entered instance; the root instance is absent. */
  const entered = new Map<number, number>();
  let rootDigest: Uint8Array | null = null;

  const enter = (caller: number, instruction: number, child: number, path: readonly number[], values: readonly Value[]): void => {
    const parent = caller === 0 ? -1 : entered.get(caller);
    if (parent === undefined) throw new Error("a caller is entered before its children");
    if (parent < 0) rootDigest ??= rootBindingDigest(begun.binding()!);
    const parentDigest = parent < 0 ? rootDigest! : entries[parent]!.digest;
    budget.step(values.length);
    // The item may use the smaller of its own ceiling and what remains of the output ceiling.
    const cap = Math.min(budget.limits.itemOctets, budget.outputOctets);
    const start = ENVELOPE.length + 34 + headSize(instruction) + headSize(values.length);
    budget.checkItemOctets(start, "call item");
    const sized: SizedArguments = sizeArgumentPairs(values, start, budget, cap);
    budget.spendOutputOctets(sized.total, "call trace");
    // Write once into storage of the exact size, then hash once.
    const out = new ItemWriter(new Uint8Array(sized.total));
    const bytes = out.bytes;
    out.raw(ENVELOPE);
    out.bstr(parentDigest);
    out.head(0, instruction);
    out.head(4, values.length);
    out.at = sized.write(bytes, out.at);
    if (out.at !== bytes.length) throw new Error("a call item's size disagrees with its encoding");
    const digest = sha256(bytes);
    entered.set(child, entries.length);
    entries.push(Object.freeze({ parent, instruction, path, bytes, digest, instance: child }));
  };
  const hook: CallHook = Object.freeze({ enter });

  const outcome = runRootIn(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide,
    Object.freeze({ ...begun.hook, calls: hook }), budget);
  const root = begun.binding();
  if (root === null) {
    // Only a binding refusal comes back without a root; it gives no diagnostic.
    if (outcome.ok || outcome.reason !== "invalid-binding") throw new Error("only a binding refusal precedes the root");
    return Object.freeze({ outcome, diagnostic: null });
  }
  let byInstance: Int32Array | null = null;
  if (outcome.ok) {
    // On success every demanded call was entered exactly once.
    if (runInstances(outcome.run) !== entries.length + 1) throw new Error("a successful run enters each of its instances once");
    byInstance = new Int32Array(entries.length + 1).fill(-1);
    entries.forEach((e, i) => {
      byInstance![e.instance] = i;
    });
  }
  const diagnostic = constructTrace(Object.freeze({ root, entries: Object.freeze(entries), byInstance }));
  return Object.freeze({ outcome, diagnostic });
}

export function compareCallIn(trace: unknown, i: unknown, identity: unknown): boolean {
  traceOf(trace);
  if (identityKind(identity as InvocationIdentity) !== "call") throw new TypeError("a root identity is not a call; compare it with the trace's root");
  const mine = entryOf(trace, i).bytes;
  return compareCallBytes(identity, mine);
}

export type RunBasisResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null };

export function runBasisIn(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown,
  budget: Budget = new Budget(),
): RunBasisResult {
  const r = produceCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, budget, null);
  if (r.ok === false) return Object.freeze({ outcome: r.outcome, basis: null, links: null });
  return Object.freeze({ outcome: r.outcome, basis: r.basis, links: r.links });
}

type Core =
  | { readonly ok: false; readonly outcome: ObservedResult & { readonly ok: false } }
  | {
    readonly ok: true; readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks;
    readonly order: readonly Prepared[]; readonly bound: BoundRoot; readonly binding: RootBinding; readonly inputs: BasisInputs;
  };

function produceCore(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown,
  budget: Budget,
  context: { readonly value: unknown } | null,
): Core {
  const r = executeCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, budget, context, null);
  if (r.ok === false) return r;
  const { basis, links, order } = basisOf(selection, r, budget, false);
  return Object.freeze({ ok: true, outcome: r.outcome, basis, links, order, bound: r.bound, binding: r.binding, inputs: r.inputs });
}

type Executed =
  | { readonly ok: false; readonly outcome: ObservedResult & { readonly ok: false } }
  | {
    readonly ok: true; readonly outcome: ObservedResult & { readonly ok: true }; readonly bound: BoundRoot; readonly binding: RootBinding;
    readonly inputs: BasisInputs;
  };

type Continue = (bound: BoundRoot, binding: RootBinding) => readonly object[];

function executeCore(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, budget: Budget,
  context: { readonly value: unknown } | null, verify: Continue | null,
): Executed {
  const begun = beginRoot(selection, batch, budget);
  if (context !== null && (!isValue(context.value) || !isRecordValue(context.value))) {
    throw new TypeError("the context is one checked Value of a named record");
  }
  let bound: BoundRoot | null = null;
  const inner = begun.hook;
  const supply: VerifySupply | null = verify === null ? null : { objects: null };
  const hook = Object.freeze({
    batch: inner.batch, publications: inner.publications,
    emit: (b: BoundRoot) => {
      const emitted = inner.emit(b);
      bound = b;
      if (verify !== null) supply!.objects = verify(b, emitted as RootBinding);
      return emitted;
    },
  });
  const { outcome, inputs } = produceRootIn(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, hook,
    budget, context !== null, supply);
  if (!outcome.ok) {
    if (begun.binding() === null && outcome.reason !== "invalid-binding") {
      throw new Error("only a binding refusal precedes the root");
    }
    return Object.freeze({ ok: false, outcome });
  }
  const root = bound as BoundRoot | null;
  const binding = begun.binding();
  if (root === null || binding === null || inputs === null) throw new Error("a success follows its root");
  return Object.freeze({ ok: true, outcome, bound: root, binding, inputs });
}

function basisOf(selection: unknown, r: Executed & { readonly ok: true }, budget: Budget, designated: boolean) {
  const { outcome, bound: root, inputs } = r;
  const o = outcome.observation;
  const fields = (record: "answer" | "candidates"): RecordField[] => {
    const out: RecordField[] = [];
    if (designated && record === "candidates") {
      const n = runObserved(outcome.run).candidates.length;
      for (let i = 0; i < n; i += 1) {
        const f = runCandidate(outcome.run, i);
        out.push({ label: f.label, value: f.value });
      }
      return out;
    }
    const n = observationFields(o, record);
    for (let i = 0; i < n; i += 1) {
      const f = observationField(o, record, i);
      out.push({ label: f.label, value: f.value });
    }
    return out;
  };
  return assembleBasis({
    pin: root.pin,
    publications: selectionChoices(selection).links,
    at: root.at,
    args: inputs.parameters.map((i) => ({ ordinal: i, value: inputs.args[i]! })),
    columns: inputs.columns,
    slots: inputs.slots,
    restrictions: inputs.restrictions,
    entries: inputs.entries,
    entry: inputs.entry,
    outputs: fields("answer"),
    candidates: fields("candidates"),
  }, budget);
}

export type RunReplayResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks; readonly record: ReplayRecord }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null; readonly record: null };

export function runReplayIn(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown,
  budget: Budget = new Budget(),
): RunReplayResult {
  const r = produceCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, budget, { value: context });
  if (r.ok === false) return Object.freeze({ outcome: r.outcome, basis: null, links: null, record: null });
  const record = assembleReplay({
    root: r.binding,
    invocation: rootBindingDigest(r.binding),
    columns: r.bound.columns,
    slots: r.bound.slots,
    changed: r.bound.changed,
    context: context as Value,
    order: r.order,
    entry: r.inputs.entry,
    basis: r.basis,
    links: r.links,
  }, budget);
  return Object.freeze({ outcome: r.outcome, basis: r.basis, links: r.links, record });
}

export function matchQuestionIn(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown,
  budget: Budget = new Budget(),
): MatchQuestionResult {
  const begun = beginQuestion(budget, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return NEGATIVE;
  const root = beginRoot(selection, batch, budget);
  let bound: BoundRoot | null = null;
  const inner = root.hook;
  const hook = Object.freeze({
    batch: inner.batch, publications: inner.publications,
    emit: (b: BoundRoot) => {
      const emitted = inner.emit(b);
      bound = b;
      return emitted;
    },
  });
  const r = bindProgramRoot(root.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, hook, budget);
  if (!r.ok) return NEGATIVE;
  const snapshot = bound as BoundRoot | null;
  const binding = root.binding();
  if (snapshot === null || binding === null || r.bound !== binding) throw new Error("a successful binding emits its root once");
  return finishQuestion(begun, snapshot, binding);
}

export type VerifyResult = { readonly ok: true } | { readonly ok: false };
const VERIFIED: VerifyResult = Object.freeze({ ok: true });
const UNVERIFIED: VerifyResult = Object.freeze({ ok: false });

export function verifyReplayIn(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown,
  roster: unknown, resolve: unknown, answer: unknown, budget: Budget = new Budget(),
): VerifyResult {
  if (typeof roster !== "function") throw new TypeError("the roster must be a function");
  if (typeof resolve !== "function") throw new TypeError("the resolver must be a function");
  if (typeof answer !== "function") throw new TypeError("the answer function must be a function");
  const begun = beginQuestion(budget, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return UNVERIFIED;

  const stop = Object.freeze({});
  let supply: Supply | null = null;
  let executed: Executed;
  try {
    executed = executeCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide,
      budget, null, (bound, binding) => {
        const q = finishQuestion(begun, bound, binding);
        if (!q.ok) throw stop;
        const l = checkListedIn(q.description, roster, resolve, budget);
        if (!l.ok) throw stop;
        supply = prepareSupply(q.description, l.description, bound.columns.length, answer as Answer, stop);
        return supply.objects;
      });
  } catch (error) {
    if (error === stop) return UNVERIFIED;
    throw error;
  }
  if (!executed.ok) {
    if (supply === null && executed.outcome.reason !== "invalid-binding") {
      throw new Error("only a binding refusal precedes the root");
    }
    // A semantic refusal during repetition leaves the report unverified.
    return UNVERIFIED;
  }
  const s = supply as Supply | null;
  if (s === null) throw new Error("a success follows its supply");

  // Step 6: every listed position used; then Basis, evaluation and Replay from this run.
  if (!s.complete()) return UNVERIFIED;
  const rebuilt = basisOf(selection, executed, budget, true);
  const record = assembleReplay({
    root: executed.binding,
    invocation: rootBindingDigest(executed.binding),
    columns: executed.bound.columns,
    slots: executed.bound.slots,
    changed: executed.bound.changed,
    context: context as Value,
    order: rebuilt.order,
    entry: executed.inputs.entry,
    basis: rebuilt.basis,
    links: rebuilt.links,
  }, budget);

  // The three comparisons, in order, each by length and octets through the first difference.
  if (!sameReplayItemIn(replayRecordEvaluation(record), evaluation)) return UNVERIFIED;
  if (!sameBasisIn(rebuilt.basis, basis)) return UNVERIFIED;
  if (!sameReplayItemIn(replayRecordReplay(record), replay)) return UNVERIFIED;
  return VERIFIED;
}

export function matchReplayQuestion(
  expected: Uint8Array,
  replay: ReplayItem,
  evaluation: ReplayItem,
  basis: BasisItem,
  invocation: InvocationIdentity,
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "answer" | "candidates" | "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly RootColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  context: Value,
  limits?: Limits,
): MatchQuestionResult {
  return matchQuestionIn(expected, replay, evaluation, basis, invocation, selection, args, answers, candidates, level, batch, clock, table,
    assignments, restrictions, decide, context, freshBudget(limits));
}
