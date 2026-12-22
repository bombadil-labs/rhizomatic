// Authorized execution recording entered calls: spec/alg2/13-invocations.md §§1–4.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit } from "../restricted.ts";
import { isRecordValue, isValue, MAX_NODES, MAX_TYPE_LEVELS, ValueWork, type Value } from "../value.ts";
import { sizeArgumentPairs, type SizedArguments, type RecordField } from "./value/bytes.ts";
import { compareCallBytes, identityKind, INVOCATION_LIMITS, type InvocationIdentity } from "./invocation.ts";
import {
  bindRootWith, lowered, produceRootWith, PROGRAM_LIMITS, runCandidate, runInstances, runObserved, runRootWith, type BasisInputs, type BoundRoot,
  type CallHook, type ObservedResult, type ProgramLimits, type VerifySupply,
} from "./program.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "./limits.ts";
import type { SequenceLimits } from "./sequence.ts";
import { assembleBasis, loweredProduce, produceMeter, type BasisLinks, type Prepared, type ProduceLimits } from "./produce.ts";
import { assembleReplay, loweredRetain, retainMeter, type ReplayRecord, type RetainLimits } from "./retain.ts";
import { REPLAY_LIMITS } from "./replay.ts";
import { selectionChoices } from "./publication.ts";
import { observationField, observationFields } from "./observation.ts";
import { BASIS_LIMITS, type BasisItem } from "./basis.ts";
import { beginRoot, ROOT_LIMITS, RootWork, rootBindingDigest, type RootBinding, type RootLimits } from "./root.ts";
import { beginQuestion, finishQuestion, NEGATIVE, QUESTION_LIMITS, type MatchQuestionResult, type QuestionLimits } from "./question.ts";
import { checkListedFor } from "./listed.ts";
import { loweredVerify, prepareSupply, verifyMeter, type Answer, type Supply } from "./reproduce.ts";
import { replayEqualityOctets, sameReplayItemWith } from "./replay.ts";
import { basisEqualityOctets, sameBasisWith } from "./basis.ts";
import { replayRecordEvaluation, replayRecordReplay } from "./retain.ts";
import { envelope, headSize, ItemWriter } from "./wire.ts";
import { exposeCounts } from "./counts.ts";
import { lowerLimits } from "./host.ts";

export interface CallLimits {
  readonly octets: number;
  readonly arguments: number;
  readonly pairLevels: number;
  readonly pairNodes: number;
  readonly argumentNodes: number;
  readonly total: number;
}

export const CALL_LIMITS: CallLimits = Object.freeze({
  octets: INVOCATION_LIMITS.octets,
  arguments: INVOCATION_LIMITS.arguments,
  pairLevels: MAX_TYPE_LEVELS,
  pairNodes: MAX_NODES,
  argumentNodes: INVOCATION_LIMITS.argumentNodes,
  total: 16_777_216,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredCalls(limits: unknown): CallLimits {
  return lowerLimits(CALL_LIMITS, limits);
}

function counters() {
  return {
    executions: 0, diagnostics: 0,
    attempts: 0, items: 0,
    pathOrdinals: 0,
    arguments: 0, argumentNodes: 0, fractions: 0,
    sizedOctets: 0, writtenOctets: 0, hashes: 0, hashedOctets: 0,
    comparisons: 0, matches: 0, comparedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
export interface CallWork extends Readonly<Counters> {}
let countsOf: (meter: unknown) => Counters;
let rootOfMeter: (meter: CallWork) => RootWork;
let valueOfMeter: (meter: CallWork) => ValueWork;

export class CallWork {
  readonly #counts = counters();
  readonly #root = new RootWork();
  readonly #value = new ValueWork();

  static {
    exposeCounts(CallWork, counters(), (m: CallWork) => m.#counts);
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a CallWork");
      return (meter as CallWork).#counts;
    };
    rootOfMeter = (meter) => meter.#root;
    valueOfMeter = (meter) => meter.#value;
  }

  get root() { return this.#root; }
  get value() { return this.#value; }

  toJSON() {
    return { ...this.#counts };
  }
}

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

export function runCallsFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: CallLimits = CALL_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunCallsResult {
  const c = countsOf(meter);
  const limits = loweredCalls(requested);
  const work = meter as CallWork;
  const begun = beginRoot(selection, batch, rootOfMeter(work), rootLimits);
  c.executions++;
  const vm = valueOfMeter(work);
  const entries: EntryState[] = [];
  /** The entry position of each entered instance; the root instance is absent. */
  const entered = new Map<number, number>();
  let used = 0;
  let rootDigest: Uint8Array | null = null;

  const enter = (caller: number, instruction: number, child: number, path: readonly number[], values: readonly Value[]): void => {
    c.attempts++;
    const parent = caller === 0 ? -1 : entered.get(caller);
    if (parent === undefined) throw new Error("a caller is entered before its children");
    if (parent < 0) rootDigest ??= rootBindingDigest(begun.binding()!);
    const parentDigest = parent < 0 ? rootDigest! : entries[parent]!.digest;
    if (values.length > limits.arguments) throw new ExecutionLimit(`a call item exceeds ${limits.arguments} arguments`);
    // The item may use the smaller of its own ceiling and what remains of the execution's.
    const cap = Math.min(limits.octets, limits.total - used);
    const start = ENVELOPE.length + 34 + headSize(instruction) + headSize(values.length);
    let total = start;
    let sized: SizedArguments;
    try {
      if (start > cap) throw new ExecutionLimit(`a call item exceeds ${cap} octets`);
      sized = sizeArgumentPairs(values, start, {
        levels: limits.pairLevels, pairNodes: limits.pairNodes, nodes: limits.argumentNodes, octets: cap,
      }, vm, {
        pair: (nodes) => {
          c.arguments++;
          c.argumentNodes += nodes;
        },
        measured: (octets, units) => {
          total = octets;
          c.fractions += units;
        },
      });
    } finally {
      c.sizedOctets += total;
    }
    // Write once into storage of the exact size, then hash once.
    const out = new ItemWriter(new Uint8Array(sized.total));
    const bytes = out.bytes;
    out.raw(ENVELOPE);
    out.bstr(parentDigest);
    out.head(0, instruction);
    out.head(4, values.length);
    out.at = sized.write(bytes, out.at);
    if (out.at !== bytes.length) throw new Error("a call item's size disagrees with its encoding");
    c.writtenOctets += bytes.length;
    c.hashes++;
    c.hashedOctets += bytes.length;
    const digest = sha256(bytes);
    used += bytes.length;
    entered.set(child, entries.length);
    entries.push(Object.freeze({ parent, instruction, path, bytes, digest, instance: child }));
    c.items++;
    c.pathOrdinals += path.length;
  };
  const hook: CallHook = Object.freeze({ enter });

  const outcome = runRootWith(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide,
    Object.freeze({ ...begun.hook, calls: hook }), begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits));
  const root = begun.binding();
  if (root === null) {
    // Only a binding refusal comes back without a root; it gives no diagnostic.
    if (outcome.ok || outcome.reason !== "invalid-binding") throw new Error("only a binding refusal precedes the root");
    begun.refused();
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
  c.diagnostics++;
  const diagnostic = constructTrace(Object.freeze({ root, entries: Object.freeze(entries), byInstance }));
  return Object.freeze({ outcome, diagnostic });
}

export function compareCallWith(trace: unknown, i: unknown, identity: unknown, meter: unknown): boolean {
  const c = countsOf(meter);
  traceOf(trace);
  if (identityKind(identity as InvocationIdentity) !== "call") throw new TypeError("a root identity is not a call; compare it with the trace's root");
  const mine = entryOf(trace, i).bytes;
  const { equal, compared } = compareCallBytes(identity, mine);
  c.comparisons++;
  c.comparedOctets += compared;
  if (equal) c.matches++;
  return equal;
}

export type RunBasisResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null };

export function runBasisFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: ProduceLimits = BASIS_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunBasisResult {
  produceMeter(meter);
  const limits = loweredProduce(requested);
  const r = produceCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter, limits, rootLimits,
    programLimits, null);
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
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  limits: ProduceLimits, rootLimits: RootLimits, programLimits: ProgramLimits,
  context: { readonly value: unknown; readonly begun: () => void } | null,
): Core {
  const r = executeCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter, rootLimits,
    programLimits, context, DEFAULT_SEQUENCE_LIMITS, null);
  if (r.ok === false) return r;
  const { basis, links, order } = basisOf(selection, r, limits, meter, false);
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
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown, rootLimits: RootLimits, programLimits: ProgramLimits,
  context: { readonly value: unknown; readonly begun: () => void } | null, sequenceLimits: SequenceLimits, verify: Continue | null,
  started: (() => void) | null = null,
): Executed {
  const m = produceMeter(meter);
  const begun = beginRoot(selection, batch, m.root, rootLimits);
  m.counts.executions++;
  started?.();
  context?.begun();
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
  const { outcome, inputs } = produceRootWith(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, hook,
    begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits), context !== null, sequenceLimits, supply);
  if (!outcome.ok) {
    if (begun.binding() === null) {
      if (outcome.reason !== "invalid-binding") throw new Error("only a binding refusal precedes the root");
      begun.refused();
    }
    return Object.freeze({ ok: false, outcome });
  }
  const root = bound as BoundRoot | null;
  const binding = begun.binding();
  if (root === null || binding === null || inputs === null) throw new Error("a success follows its root");
  m.counts.parameters += inputs.examined;
  m.counts.arguments += inputs.parameters.length;
  m.counts.changed += inputs.changed;
  m.counts.restrictions += inputs.restrictions.length;
  return Object.freeze({ ok: true, outcome, bound: root, binding, inputs });
}

function basisOf(selection: unknown, r: Executed & { readonly ok: true }, limits: ProduceLimits, meter: unknown, designated: boolean) {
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
  }, limits, meter);
}

export type RunReplayResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks; readonly record: ReplayRecord }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null; readonly record: null };

export function runReplayFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown, meter: unknown,
  requested: RetainLimits = REPLAY_LIMITS, basisLimits: ProduceLimits = BASIS_LIMITS, rootLimits: RootLimits = ROOT_LIMITS,
  programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunReplayResult {
  const rm = retainMeter(meter);
  const limits = loweredRetain(requested);
  const produced = loweredProduce(basisLimits);
  const r = produceCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, rm.produce, produced,
    rootLimits, programLimits, { value: context, begun: () => void rm.counts.executions++ });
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
  }, limits, meter);
  return Object.freeze({ outcome: r.outcome, basis: r.basis, links: r.links, record });
}

export function matchQuestionFor(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown, meter: unknown,
  requested: QuestionLimits = QUESTION_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): MatchQuestionResult {
  const begun = beginQuestion(meter, requested, rootLimits, programLimits, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return NEGATIVE;
  const root = beginRoot(selection, batch, begun.root, begun.rootLimits);
  begun.counts.bindings++;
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
  const r = bindRootWith(root.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, hook, root.program,
    begun.programLimits);
  if (!r.ok) {
    root.refused();
    begun.counts.refusals++;
    begun.counts.negatives++;
    return NEGATIVE;
  }
  const snapshot = bound as BoundRoot | null;
  const binding = root.binding();
  if (snapshot === null || binding === null || r.bound !== binding) throw new Error("a successful binding emits its root once");
  return finishQuestion(begun, snapshot, binding, meter);
}

export type VerifyResult = { readonly ok: true } | { readonly ok: false };
const VERIFIED: VerifyResult = Object.freeze({ ok: true });
const UNVERIFIED: VerifyResult = Object.freeze({ ok: false });

export function verifyReplayFor(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown,
  roster: unknown, resolve: unknown, answer: unknown, meter: unknown, requested: unknown = undefined,
): VerifyResult {
  const v = verifyMeter(meter);
  const limits = loweredVerify(requested);
  if (typeof roster !== "function") throw new TypeError("the roster must be a function");
  if (typeof resolve !== "function") throw new TypeError("the resolver must be a function");
  if (typeof answer !== "function") throw new TypeError("the answer function must be a function");
  const c = v.counts;
  c.checks++;
  const negative = (): VerifyResult => {
    c.unverified++;
    return UNVERIFIED;
  };
  c.questions++;
  const begun = beginQuestion(v.question, limits.question, limits.root, limits.program, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return negative();

  const stop = Object.freeze({});
  const rm = retainMeter(v.retain);
  let supply: Supply | null = null;
  let executed: Executed;
  try {
    executed = executeCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, rm.produce,
      limits.root, limits.program, null, limits.sequence, (bound, binding) => {
        const q = finishQuestion(begun, bound, binding, v.question);
        if (!q.ok) throw stop;
        c.listings++;
        const l = checkListedFor(q.description, roster, resolve, v.listed, limits.listed);
        if (!l.ok) throw stop;
        c.executions++;
        supply = prepareSupply(v, q.description, l.description, bound.columns.length, answer as Answer, stop);
        return supply.objects;
      }, () => void begun.counts.bindings++);
  } catch (error) {
    if (error === stop) return negative();
    throw error;
  }
  if (!executed.ok) {
    if (supply === null) {
      if (executed.outcome.reason !== "invalid-binding") throw new Error("only a binding refusal precedes the root");
      begun.counts.refusals++;
      begun.counts.negatives++;
    }
    // A semantic refusal during repetition leaves the report unverified.
    return negative();
  }
  const s = supply as Supply | null;
  if (s === null) throw new Error("a success follows its supply");

  // Step 6: every listed position used; then Basis, evaluation and Replay from this run.
  if (!s.complete()) return negative();
  c.assemblies++;
  const rebuilt = basisOf(selection, executed, limits.basis, rm.produce, true);
  // Retention may stop while sizing either item. Count each start, including the one that stopped.
  const beforeRetention = rm.counts.assemblies;
  let record: ReplayRecord;
  try {
    record = assembleReplay({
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
    }, limits.retained, v.retain);
  } finally {
    c.assemblies += rm.counts.assemblies - beforeRetention;
  }

  // The three comparisons, in order, each by length and octets through the first difference.
  const items = (a: unknown, b: unknown) => {
    c.comparisons++;
    const before = replayEqualityOctets(v.items);
    const same = sameReplayItemWith(a, b, v.items);
    c.comparedOctets += replayEqualityOctets(v.items) - before;
    return same;
  };
  if (!items(replayRecordEvaluation(record), evaluation)) return negative();
  c.comparisons++;
  const before = basisEqualityOctets(v.bases);
  const sameBasis = sameBasisWith(rebuilt.basis, basis, v.bases);
  c.comparedOctets += basisEqualityOctets(v.bases) - before;
  if (!sameBasis) return negative();
  if (!items(replayRecordReplay(record), replay)) return negative();
  c.verified++;
  return VERIFIED;
}
