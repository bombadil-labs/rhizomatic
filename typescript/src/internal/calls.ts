// One authorized execution that records the calls it entered (spec/alg2/13-invocations.md §§3–4 on
// the authorized root of §§1–2, 09 §§4–5) under the local policy of docs/alg2/4-8-calls.md.
// ../calls.ts holds the public exports. The sealed trace, its constructor, the owned call items
// and the limits a test lowers never leave this module.
//
// The same key also guards the Basis producer of docs/alg2/4-10-produce-basis.md (runBasisFor below,
// with ./produce.ts): it binds and executes like runCalls without a recorder or recordCalls; and
// the Replay producer of docs/alg2/4-17-retain-replay.md (runReplayFor below, with ./retain.ts),
// which shares that path exactly and assembles the evaluation and Replay after the Basis; and the
// verifier of docs/alg2/4-20-verify-replay.md (verifyReplayFor below, with ./reproduce.ts), which
// binds once through that path at the original level and continues with a private evidence supply.
//
// A CallTrace is a local diagnostic for the trusted caller whose execution decision granted
// recordCalls. It holds the genuine RootBinding of that very binding walk and, in entry order,
// one complete 13 §3 item per entered call. It is never part of an observation or a portable
// result and grants no permission to disclose it.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit } from "../restricted.ts";
import { isRecordValue, isValue, MAX_NODES, MAX_TYPE_LEVELS, sizeArgumentPairs, ValueWork, type SizedArguments, type Value } from "../value.ts";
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
import type { RecordField } from "../value.ts";
import { beginRoot, ROOT_LIMITS, RootWork, rootBindingDigest, type RootBinding, type RootLimits } from "./root.ts";
import { beginQuestion, finishQuestion, NEGATIVE, QUESTION_LIMITS, type MatchQuestionResult, type QuestionLimits } from "./question.ts";
import { headSize } from "./result.ts";
import { checkListedFor } from "./listed.ts";
import { loweredVerify, prepareSupply, verifyMeter, type Answer, type Supply } from "./reproduce.ts";
import { replayEqualityOctets, sameReplayItemWith } from "./replay.ts";
import { basisEqualityOctets, sameBasisWith } from "./basis.ts";
import { replayRecordEvaluation, replayRecordReplay } from "./retain.ts";

// Only this recorder can obtain the root writer and continue into a child. As with
// programKey, the two helpers check this key only at run time.
const callsKey = Symbol("calls");
export function requireCallsKey(key: unknown): void {
  if (key !== callsKey) throw new TypeError("only the call recorder can continue an authorized root");
}

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of the call items of one execution, inclusive. The per-item ceilings are
 * the defaults of the 4.5 reader; total caps the sum of all call items of one execution, the root
 * excluded. They bound work here and add no wire rule.
 */
export interface CallLimits {
  /** Octets of one call item, envelope included. */
  readonly octets: number;
  readonly arguments: number;
  /** Type levels and expanded type plus payload nodes of one argument pair. */
  readonly pairLevels: number;
  readonly pairNodes: number;
  /** Expanded nodes across the argument pairs of one item, each appearance counted. */
  readonly argumentNodes: number;
  /** Octets summed over every call item of one execution, the root excluded. */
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
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(CALL_LIMITS) as (keyof CallLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > CALL_LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    out[k] = n;
  }
  return Object.freeze(out as unknown as CallLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    executions: 0, diagnostics: 0,
    attempts: 0, items: 0, pathOrdinals: 0,
    arguments: 0, argumentNodes: 0, fractions: 0,
    sizedOctets: 0, writtenOctets: 0, hashes: 0, hashedOctets: 0,
    comparisons: 0, matches: 0, comparedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let rootOfMeter: (meter: CallWork) => RootWork;
let valueOfMeter: (meter: CallWork) => ValueWork;

/**
 * Counts of authorized executions that record their calls, and of comparisons with call claims.
 * It only accumulates; every allowance belongs to one execution. The root, its binding walk and
 * the execution itself count on root (its program holds every execution count of ./program.ts),
 * the typed work of sizing call arguments on value. Nothing a caller reads changes a check.
 */
export class CallWork {
  readonly #counts = counters();
  readonly #root = new RootWork();
  readonly #value = new ValueWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a CallWork");
      return (meter as CallWork).#counts;
    };
    rootOfMeter = (meter) => meter.#root;
    valueOfMeter = (meter) => meter.#value;
  }

  /** The root binding (bindings, refusals, sizing of the root) and, on its program, the binding walk and execution. */
  get root() { return this.#root; }
  /** Typed work of sizing call arguments: nodes, comparisons of the Number guard, octets. */
  get value() { return this.#value; }
  /** Executions begun after the meter, selection and batch flag passed; diagnostics sealed. */
  get executions() { return this.#counts.executions; }
  get diagnostics() { return this.#counts.diagnostics; }
  /** Entry attempts (a sizing stop included) and completed call items. */
  get attempts() { return this.#counts.attempts; }
  get items() { return this.#counts.items; }
  /** Call path ordinals of the completed entries. */
  get pathOrdinals() { return this.#counts.pathOrdinals; }
  /** Argument pairs sized and their expanded nodes, each appearance; fraction units a fresh reader spends. */
  get arguments() { return this.#counts.arguments; }
  get argumentNodes() { return this.#counts.argumentNodes; }
  get fractions() { return this.#counts.fractions; }
  /** Octets measured (up to a crossing), written and hashed; SHA-256 calls. */
  get sizedOctets() { return this.#counts.sizedOctets; }
  get writtenOctets() { return this.#counts.writtenOctets; }
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** Comparisons with a call claim, those that were equal, and the exact octets compared. */
  get comparisons() { return this.#counts.comparisons; }
  get matches() { return this.#counts.matches; }
  get comparedOctets() { return this.#counts.comparedOctets; }

  /** An independent snapshot of this meter's own counts; root and value give theirs. */
  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed trace

interface EntryState {
  /** The entry position of the immediate caller, or -1 for the root. */
  readonly parent: number;
  /** The call instruction's ordinal in the caller. */
  readonly instruction: number;
  /** The full call path from the root, frozen and shared with the run. */
  readonly path: readonly number[];
  /** The owned call item and its SHA-256, never handed out. */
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

/**
 * The local diagnostic of one authorized execution (docs/alg2/4-8-calls.md): the genuine root
 * binding and every entered call in entry order. Only an execution whose binding succeeded issues
 * one, on success and on a semantic refusal alike. It proves no evaluation beyond what its own
 * execution established and grants no right to disclose it. Immutable.
 */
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

/** Whether x is a genuine trace. Reads no caller-defined property. */
export function isCallTrace(x: unknown): x is CallTrace { return openTrace(x) !== null; }
/** The genuine authorized root of the execution, a shared sealed handle. Compare a root claim with ../root.ts. */
export function traceRoot(t: CallTrace): RootBinding { return traceOf(t).root; }
/** The number of entered calls. */
export function traceEntries(t: CallTrace): number { return traceOf(t).entries.length; }
/**
 * Entry i, counting from zero in entry order: the immediate caller's entry position (null for the
 * root), the call instruction's ordinal in that caller, a fresh copy of the full call path and the
 * item's length.
 */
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

// ---------------------------------------------------------------------------------------------
// One authorized execution

export interface RunCallsResult {
  /** The 4.1 outcome: the local run with its Observation, or a semantic refusal alone. */
  readonly outcome: ObservedResult;
  /** The local diagnostic after a successful binding; null after a binding refusal. */
  readonly diagnostic: CallTrace | null;
}

const utf8 = new TextEncoder();
/** The array head of a 13 §3 item, the domain, the generation and the profile: 28 octets. */
const ENVELOPE: Uint8Array = (() => {
  const d = utf8.encode("rhizomatic.call");
  const p = utf8.encode("preview.1");
  return Uint8Array.of(0x86, 0x60 | d.length, ...d, 0x02, 0x60 | p.length, ...p);
})();

/** Writes a CBOR head into storage of the exact size measured. */
function head(bytes: Uint8Array, at: number, major: number, argument: number): number {
  const top = major << 5;
  if (argument < 24) {
    bytes[at] = top | argument;
    return at + 1;
  }
  const w = argument < 0x100 ? 1 : argument < 0x10000 ? 2 : 4;
  bytes[at] = top | (24 + Math.log2(w));
  let a = argument;
  for (let i = w; i >= 1; i -= 1, a = Math.floor(a / 256)) bytes[at + i] = a & 0xff;
  return at + 1 + w;
}

/**
 * One authorized execution (docs/alg2/4-8-calls.md). The meter, the selection handle and the batch
 * flag first (TypeError); then the 4.7 preflight and binding walk once, whose execution decision
 * also carries recordCalls true; then the root from that snapshot; then the observed execution of
 * 4.1 in the same invocation, recording each entered call before the child runs.
 */
export function runCallsFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: CallLimits = CALL_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunCallsResult {
  const c = countsOf(meter);
  const limits = requested === CALL_LIMITS ? requested : loweredCalls(requested);
  const work = meter as CallWork;
  const begun = beginRoot(selection, batch, rootOfMeter(work), rootLimits, callsKey);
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
    const bytes = new Uint8Array(sized.total);
    bytes.set(ENVELOPE, 0);
    let at = ENVELOPE.length;
    at = head(bytes, at, 2, 32);
    bytes.set(parentDigest, at);
    at += 32;
    at = head(bytes, at, 0, instruction);
    at = head(bytes, at, 4, values.length);
    at = sized.write(bytes, at);
    if (at !== bytes.length) throw new Error("a call item's size disagrees with its encoding");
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
    Object.freeze({ ...begun.hook, calls: hook }), begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits), callsKey);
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

// ---------------------------------------------------------------------------------------------
// Comparing an entry with a claim (13 §4)

/**
 * Exact byte equality of entry i of a trace and a decoded call claim: lengths first, then octets
 * up to and including the first difference, or to the end. No digest shortcut, search, lookup,
 * decision, re-encoding or run. The meter, the trace, the identity (a call) and then the position.
 */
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

// ---------------------------------------------------------------------------------------------
// One authorized success that produces a Basis (docs/alg2/4-10-produce-basis.md)

export type RunBasisResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null };

/**
 * One authorized execution that produces a Basis (docs/alg2/4-10-produce-basis.md). The meter,
 * the selection handle and the batch flag first (TypeError); then the 4.7 preflight with the level
 * restricted to "basis" and "replay" and its one binding walk, whose execution decision carries
 * the level, both label lists, batch and publications but no recordCalls; then the genuine 4.7
 * root from that snapshot, kept private; then the observed execution of 4.1 in the same
 * invocation. Only a success is projected: the arguments, slots, demanded restrictions, request
 * table and both result records, assembled once and checked by the default Basis reader.
 */
export function runBasisFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: ProduceLimits = BASIS_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunBasisResult {
  produceMeter(callsKey, meter);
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

/**
 * The shared 4.10 path: bind once, build the genuine root, execute once and, on success only,
 * assemble the Basis once. With a context (docs/alg2/4-17-retain-replay.md) the level must be
 * "replay" and the context one checked named record, checked after the meter, selection and batch
 * flag and before any argument or table entry is read.
 */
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

/**
 * A verification's continuation (docs/alg2/4-20-verify-replay.md): called by the root hook once,
 * after the root is emitted from the snapshot the binding walk checked and before any route is
 * read. It makes the checks on that snapshot and returns the supply that replaces every route, or
 * throws to end the check.
 */
type Continue = (bound: BoundRoot, binding: RootBinding) => readonly object[];

/** Bind once, build the genuine root, execute once: the first half of the 4.10 path. */
function executeCore(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown, rootLimits: RootLimits, programLimits: ProgramLimits,
  context: { readonly value: unknown; readonly begun: () => void } | null, sequenceLimits: SequenceLimits, verify: Continue | null,
  started: (() => void) | null = null,
): Executed {
  const m = produceMeter(callsKey, meter);
  const begun = beginRoot(selection, batch, m.root, rootLimits, callsKey);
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
    begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits), callsKey, context !== null, sequenceLimits, supply);
  if (!outcome.ok) {
    if (begun.binding() === null) {
      if (outcome.reason !== "invalid-binding") throw new Error("only a binding refusal precedes the root");
      begun.refused();
    }
    // A semantic refusal: the 4.1 refusal alone. No run, root, links, partial result or Basis.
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

/**
 * The second half of the 4.10 path: the Basis of one success, assembled once. A verification
 * (docs/alg2/4-20-verify-replay.md) takes the designated values from the run at every level, the
 * Answer level included, and exposes none of them.
 */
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
  return assembleBasis(callsKey, {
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

// ---------------------------------------------------------------------------------------------
// One authorized success that retains its Replay (docs/alg2/4-17-retain-replay.md)

export type RunReplayResult =
  | { readonly outcome: ObservedResult & { readonly ok: true }; readonly basis: BasisItem; readonly links: BasisLinks; readonly record: ReplayRecord }
  | { readonly outcome: ObservedResult & { readonly ok: false }; readonly basis: null; readonly links: null; readonly record: null };

/**
 * One authorized execution that retains its Replay (docs/alg2/4-17-retain-replay.md). The meter and
 * the private limits first, then the 4.10 path unchanged with the level fixed at "replay" and the
 * context checked as a named record after the selection and batch flag. On success the Basis and its
 * links are produced once, then the evaluation and the Replay are assembled from the same execution,
 * and the record sealed. A semantic refusal returns the 4.1 refusal alone, with no assembly.
 */
export function runReplayFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown, meter: unknown,
  requested: RetainLimits = REPLAY_LIMITS, basisLimits: ProduceLimits = BASIS_LIMITS, rootLimits: RootLimits = ROOT_LIMITS,
  programLimits: ProgramLimits = PROGRAM_LIMITS,
): RunReplayResult {
  const rm = retainMeter(callsKey, meter);
  const limits = loweredRetain(requested);
  const produced = loweredProduce(basisLimits);
  const r = produceCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, rm.produce, produced,
    rootLimits, programLimits, { value: context, begun: () => void rm.counts.executions++ });
  if (r.ok === false) return Object.freeze({ outcome: r.outcome, basis: null, links: null, record: null });
  const record = assembleReplay(callsKey, {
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

// ---------------------------------------------------------------------------------------------
// Whether the recipient authorized the same question (docs/alg2/4-18-replay-question.md)

/**
 * Match a prior report's question with the recipient's own (docs/alg2/4-18-replay-question.md).
 * The checks before binding first (./question.ts): host arguments, the four address links and the
 * context, each mismatch a negative answer before any binding input is read. Then the 4.7 start and
 * binding walk once, unchanged: the meter's RootWork counts exactly as bindRoot's would, and the
 * root is emitted once from the snapshot that walk checked. A binding refusal is a negative answer.
 * Then the checks after binding on that same snapshot. Host exceptions and local stops propagate.
 */
export function matchQuestionFor(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown, meter: unknown,
  requested: QuestionLimits = QUESTION_LIMITS, rootLimits: RootLimits = ROOT_LIMITS, programLimits: ProgramLimits = PROGRAM_LIMITS,
): MatchQuestionResult {
  const begun = beginQuestion(callsKey, meter, requested, rootLimits, programLimits, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return NEGATIVE;
  const root = beginRoot(selection, batch, begun.root, begun.rootLimits, callsKey);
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
  return finishQuestion(callsKey, begun, snapshot, binding, meter);
}

// ---------------------------------------------------------------------------------------------
// Whether the recipient can reproduce a prior report (docs/alg2/4-20-verify-replay.md)

export type VerifyResult = { readonly ok: true } | { readonly ok: false };
const VERIFIED: VerifyResult = Object.freeze({ ok: true });
const UNVERIFIED: VerifyResult = Object.freeze({ ok: false });

/**
 * One verification (docs/alg2/4-20-verify-replay.md). The meter, the private limits, then the
 * roster, resolver and answer functions (TypeError); then 4.18 from its first input check: the
 * addresses and the context before any binding input. Then one binding through the 4.10 path at the
 * original level, whose root hook, on that same snapshot, makes the 4.18 checks after binding and the
 * full 4.19 check, and prepares the private supply that replaces every route. Then the one run from
 * that binding. A success that used every listed position is rebuilt into Basis, evaluation and
 * Replay, which are compared by length and octets in that order. Every mismatch, denial and semantic
 * refusal is { ok: false }; host exceptions and local stops propagate with no result.
 */
export function verifyReplayFor(
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown,
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, context: unknown,
  roster: unknown, resolve: unknown, answer: unknown, meter: unknown, requested: unknown = undefined,
): VerifyResult {
  // Step 1: this entry's preflight, then 4.18 from its first input check.
  const v = verifyMeter(callsKey, meter);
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
  const begun = beginQuestion(callsKey, v.question, limits.question, limits.root, limits.program, expected, replay, evaluation, basis, invocation, context);
  if (begun === null) return negative();

  // Steps 1–3: one binding, the checks on its snapshot, then the run with the private supply.
  const stop = Object.freeze({});
  const rm = retainMeter(callsKey, v.retain);
  let supply: Supply | null = null;
  let executed: Executed;
  try {
    executed = executeCore(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, rm.produce,
      limits.root, limits.program, null, limits.sequence, (bound, binding) => {
        const q = finishQuestion(callsKey, begun, bound, binding, v.question);
        if (!q.ok) throw stop;
        c.listings++;
        const l = checkListedFor(q.description, roster, resolve, v.listed, limits.listed);
        if (!l.ok) throw stop;
        c.executions++;
        supply = prepareSupply(callsKey, v, q.description, l.description, bound.columns.length, answer as Answer, stop);
        return supply.objects;
      }, () => void begun.counts.bindings++);
  } catch (error) {
    if (error === stop) return negative();
    throw error;
  }
  if (!executed.ok) {
    if (supply === null) {
      // A binding refusal, as 4.18 counts it.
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
    record = assembleReplay(callsKey, {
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
