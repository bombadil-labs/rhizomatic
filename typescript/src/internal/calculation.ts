// The conditional calculation of a Basis (spec/alg2/14-basis.md §3 steps 2–4) for programs with no
// demanded correction, under the local policy of docs/alg2/4-12-calculation.md. ../calculation.ts
// holds the public exports and documents the entry. The sealed description, its constructor, the
// calculation key and the limits a test lowers never leave this module.
//
// The calculation reads a sealed 4.11 BasisInputs, its BasisItem through the 4.9 accessors and the
// checked bodies of its graph in place. It resolves, marks, binds and decodes nothing again,
// reaches no route, checks no signature or evidence and hashes nothing.

import { ExecutionLimit, Unimplemented } from "../restricted.ts";
import {
  buildUnion, calculationEvaluator, encodeValuePair, ExpressionWork, makeValue, pairOctets, sameCanonical, setElement, setSize, ValueWork,
  type BuiltUnion, type OperationRun, type SummaryRun, type Value, type ValuesRun, type ValueType,
} from "../value.ts";
import { keyResponseType, keySetResponseType, type IndexName } from "../request.ts";
import { StrictWork } from "./strict.ts";
import { basisArgument, basisAt, basisField, basisRequest, basisRequests, type Qualification } from "./basis.ts";
import { inputsStateFor, type BasisInputs, type InputsState } from "./inputs.ts";
import type { CheckedLink } from "./program.ts";

const calculationKey = Symbol("basis calculation");
export function requireCalculationKey(key: unknown): void {
  if (key !== calculationKey) throw new TypeError("only the Basis calculation can use this entry");
}

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one calculation, inclusive. The program budgets are those of one program
 * run (PROGRAM_LIMITS of ./program.ts) shared by every call; reads, slot positions and uses are
 * the strict-read reservations of the runner's sequence; key octets bound the embedded key pairs
 * charged per logical use. The 4.11 instance ceiling has already bounded the expansion.
 */
export interface CalculationLimits {
  /** Executed expression occurrences over every instance, value arguments included. */
  readonly occurrences: number;
  /** Operand rows: read keys, relation arguments and every operand position of an operation. */
  readonly operandRows: number;
  /** Expanded result nodes of expand, join and summarize over every instance. */
  readonly resultNodes: number;
  /** Reads reached. */
  readonly reads: number;
  /** Slot positions summed over the reads reached, empty reads included. */
  readonly widths: number;
  /** Logical uses: key count times width summed over the reads reached. */
  readonly uses: number;
  /** Octets of the complete embedded key pair, charged once per logical use. */
  readonly keyOctets: number;
}

export const CALCULATION_LIMITS: CalculationLimits = Object.freeze({
  occurrences: 67_108_864,
  operandRows: 8_388_608,
  resultNodes: 4_194_304,
  reads: 16,
  widths: 1_024,
  uses: 1_024,
  keyOctets: 16_777_216,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredCalculation(limits: unknown): CalculationLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(CALCULATION_LIMITS) as (keyof CalculationLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > CALCULATION_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as CalculationLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    calculations: 0, described: 0, negatives: 0, stops: 0,
    scanned: 0,
    entries: 0, entryOctets: 0, groups: 0, copiedOctets: 0,
    instances: 0, instructions: 0, calls: 0, relationArguments: 0, valueArguments: 0, results: 0,
    operandRows: 0,
    reads: 0, widths: 0, reserved: 0,
    keys: 0, keyOctets: 0, encodedOctets: 0,
    lookups: 0, probes: 0, comparedOctets: 0, hits: 0, reuses: 0, misses: 0,
    unions: 0, visits: 0, fields: 0, links: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let metersOf: (meter: CalculationWork) => { readonly value: ValueWork; readonly expression: ExpressionWork; readonly strict: StrictWork };

/**
 * Counts of Basis calculations. It only accumulates: every allowance belongs to one calculation,
 * so a reused meter carries counts and never a limit. Counts are kept through negative answers,
 * local stops and exceptions. Nothing a caller reads changes a calculation.
 */
export class CalculationWork {
  readonly #counts = counters();
  readonly #value = new ValueWork();
  readonly #expression = new ExpressionWork();
  readonly #strict = new StrictWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a CalculationWork");
      return (meter as CalculationWork).#counts;
    };
    metersOf = (meter) => ({ value: meter.#value, expression: meter.#expression, strict: meter.#strict });
  }

  /** Typed work outside the expressions: response types, key sizing and encoding, result comparisons. */
  get value() { return this.#value; }
  /** Executed expressions, operations, values and summaries, and their binding checks. */
  get expression() { return this.#expression; }
  /** The unions of the reads: received rows, row comparisons, result rows and contributors. */
  get strict() { return this.#strict; }
  /** Calculations begun after the handles passed; descriptions sealed; negative answers; local stops. */
  get calculations() { return this.#counts.calculations; }
  get described() { return this.#counts.described; }
  get negatives() { return this.#counts.negatives; }
  get stops() { return this.#counts.stops; }
  /** Instructions examined for a marked correction before execution, over every instance. */
  get scanned() { return this.#counts.scanned; }
  /** Table entries indexed, the octets of their encoded key pairs, (component, index) groups, and
   * octets copied by the 4.9 accessors while indexing (issuer keys and commitments). */
  get entries() { return this.#counts.entries; }
  get entryOctets() { return this.#counts.entryOctets; }
  get groups() { return this.#counts.groups; }
  get copiedOctets() { return this.#counts.copiedOctets; }
  /** Instances run, marked instructions executed, calls entered, arguments produced by kind, and
   * results returned by instances (the root's answers and each call's selected ports). */
  get instances() { return this.#counts.instances; }
  get instructions() { return this.#counts.instructions; }
  get calls() { return this.#counts.calls; }
  get relationArguments() { return this.#counts.relationArguments; }
  get valueArguments() { return this.#counts.valueArguments; }
  get results() { return this.#counts.results; }
  /** Operand rows charged before each instruction. */
  get operandRows() { return this.#counts.operandRows; }
  /** Reservations when a read is reached: reads, slot positions and logical uses (key count × width). */
  get reads() { return this.#counts.reads; }
  get widths() { return this.#counts.widths; }
  get reserved() { return this.#counts.reserved; }
  /** Keys sized, key pair octets charged per use, and octets of key pairs materialized once per key. */
  get keys() { return this.#counts.keys; }
  get keyOctets() { return this.#counts.keyOctets; }
  get encodedOctets() { return this.#counts.encodedOctets; }
  /** Lookups visited (through the first missing triple), binary search probes and octets compared,
   * first uses of an entry, repeated uses, and the missing triple (at most one). */
  get lookups() { return this.#counts.lookups; }
  get probes() { return this.#counts.probes; }
  get comparedOctets() { return this.#counts.comparedOctets; }
  get hits() { return this.#counts.hits; }
  get reuses() { return this.#counts.reuses; }
  get misses() { return this.#counts.misses; }
  /** Unions built, entries checked for a use after execution, result fields compared and links retained. */
  get unions() { return this.#counts.unions; }
  get visits() { return this.#counts.visits; }
  get fields() { return this.#counts.fields; }
  get links() { return this.#counts.links; }

  toJSON() {
    return { ...this.#counts, value: this.#value.toJSON(), expression: this.#expression.toJSON(), strict: this.#strict.toJSON() };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed description

/** One executed instruction. A read names its read; a call its child, arguments and ports. */
type Ran =
  | { readonly kind: "read"; readonly value: Value; readonly read: number }
  | { readonly kind: "values"; readonly value: Value; readonly run: ValuesRun }
  | { readonly kind: "where" | "project" | "match" | "expand" | "join"; readonly value: Value; readonly run: OperationRun }
  | { readonly kind: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly kind: "call"; readonly child: number; readonly arguments: readonly Value[]; readonly ports: readonly Value[] };

interface InstanceRun {
  /** The value at each parameter position; undefined only for a root parameter absent from the Basis. */
  readonly values: readonly (Value | undefined)[];
  readonly runs: readonly (Ran | null)[];
  /** The requested outputs in the instance's requested order: the root's answers or the call's ports. */
  readonly results: readonly Value[];
}

interface ReadRun {
  readonly instance: number;
  readonly instruction: number;
  /** The local slot ordinal. */
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  /** The projected component of each slot position, shared with the 4.11 description. */
  readonly members: readonly number[];
  /** The first logical use of this read; use first + i × width + j is key i at slot position j. */
  readonly first: number;
  readonly union: BuiltUnion;
}

interface CalculationState {
  readonly inputs: BasisInputs;
  readonly instances: readonly InstanceRun[];
  readonly reads: readonly ReadRun[];
  /** Per logical use, in execution order. */
  readonly useRead: Int32Array;
  readonly useKey: Int32Array;
  readonly useMember: Int32Array;
  readonly useEntry: Int32Array;
  /** Per entry: its uses in execution order are entryUses[entryStarts[e] .. entryStarts[e + 1]]. */
  readonly entryStarts: Int32Array;
  readonly entryUses: Int32Array;
  /** The actual value behind each field of the outputs and candidates records, in their Text order. */
  readonly outputs: readonly Value[];
  readonly candidates: readonly Value[];
}

const sealedCalculation = Symbol("basis calculation");
let constructCalculation: (state: CalculationState) => BasisCalculation;
let openCalculation: (x: unknown) => CalculationState | null;

/**
 * The successful conditional calculation of one Basis under one resolved graph. A private
 * description: no verified flag, execution grant, run, observation or evidence. Immutable.
 */
export class BasisCalculation {
  readonly #state: CalculationState;
  private constructor(token: typeof sealedCalculation, state: CalculationState) {
    if (token !== sealedCalculation) throw new TypeError("only calculateBasis describes a calculation");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructCalculation = (state) => new BasisCalculation(sealedCalculation, state);
    openCalculation = (x) => (typeof x === "object" && x !== null && #state in x ? (x as BasisCalculation).#state : null);
  }
}

export type CalculateBasis = { readonly ok: true; readonly calculation: BasisCalculation } | { readonly ok: false };
const NEGATIVE: CalculateBasis = Object.freeze({ ok: false });

// ---------------------------------------------------------------------------------------------
// The calculation

/** A negative answer at the point the calculation stops. Never seen by a caller. */
class Negative {}
function no(): never {
  throw new Negative();
}

const INDEX_CODES: Readonly<Record<IndexName, number>> = Object.freeze({
  all: 0, author: 1, body: 2, incoming: 3, location: 4, pointers: 5, proof: 6,
});

export function calculateWith(inputs: unknown, meter: unknown, requested: CalculationLimits): CalculateBasis {
  const c = countsOf(meter);
  const state = inputsStateFor(calculationKey, inputs);
  const limits = requested === CALCULATION_LIMITS ? requested : loweredCalculation(requested);
  const meters = metersOf(meter as CalculationWork);
  c.calculations++;
  try {
    const calculated = calculate(inputs as BasisInputs, state, c, meters, limits);
    c.described++;
    return Object.freeze({ ok: true, calculation: constructCalculation(calculated) });
  } catch (e) {
    if (e instanceof Unimplemented) c.stops++;
    if (!(e instanceof Negative)) throw e;
    c.negatives++;
    return NEGATIVE;
  }
}

/** Unsigned octet order through the first difference, a proper prefix first; counts each octet examined. */
function compareOctets(a: Uint8Array, b: Uint8Array, c: Counters): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    c.comparedOctets++;
    const d = a[i]! - b[i]!;
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

function calculate(
  inputs: BasisInputs,
  state: InputsState,
  c: Counters,
  meters: ReturnType<typeof metersOf>,
  limits: CalculationLimits,
): CalculationState {
  const { basis, bodies } = state;
  const vm = meters.value;

  // 1. A marked correction anywhere stops before any execution. Idle sites do not.
  for (const inst of state.instances) {
    const st = bodies[inst.body]!.state;
    for (let k = 0; k < st.instructions.length; k += 1) {
      c.scanned++;
      if (inst.marked[k] === 1 && st.instructions[k]!.operation === "correct") {
        throw new Unimplemented("a Basis calculation through a demanded correction is not implemented");
      }
    }
  }

  // 2. Index the supplied entries once: each (component, index) group is a contiguous run of the
  // table in encoded key order, so a lookup is one group probe and a binary search inside it.
  const n = basisRequests(basis);
  const entryKeys: Uint8Array[] = new Array(n);
  const entryRows: Value[] = new Array(n);
  const groups = new Map<number, { readonly start: number; end: number }>();
  let current = -1;
  for (let e = 0; e < n; e += 1) {
    const q = basisRequest(basis, e);
    c.entries++;
    for (const i of q.issuers) c.copiedOctets += i.key.length;
    if (q.response.form !== "rows") throw new Error("4.11 admits only rows here");
    c.copiedOctets += q.response.commitment.length;
    entryRows[e] = q.response.rows;
    const bytes = encodeValuePair(q.key, vm).bytes;
    c.entryOctets += bytes.length;
    entryKeys[e] = bytes;
    const g = state.entries[e]! * 8 + INDEX_CODES[q.index];
    if (g === current) {
      groups.get(g)!.end = e + 1;
      continue;
    }
    if (groups.has(g)) throw new Error("the table is ordered by name and index");
    groups.set(g, { start: e, end: e + 1 });
    c.groups++;
    current = g;
  }
  const lookup = (component: number, index: IndexName, key: Uint8Array): number => {
    c.lookups++;
    const g = groups.get(component * 8 + INDEX_CODES[index]);
    if (g === undefined) return -1;
    let lo = g.start;
    let hi = g.end;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      c.probes++;
      const order = compareOctets(key, entryKeys[mid]!, c);
      if (order === 0) return mid;
      if (order < 0) hi = mid;
      else lo = mid + 1;
    }
    return -1;
  };

  // 3. Execute every demanded instance in place, the root on its sparse arguments.
  const evaluator = calculationEvaluator(calculationKey, meters.expression, limits.occurrences, limits.resultNodes);
  let rows = 0;
  const chargeRows = (k: number): void => {
    c.operandRows += k;
    if (k > limits.operandRows - rows) throw new ExecutionLimit(`a calculation exceeds ${limits.operandRows} operand rows`);
    rows += k;
  };
  let reads = 0;
  let widths = 0;
  let reserved = 0;
  let keyOctets = 0;
  const readRuns: ReadRun[] = [];
  const useRead: number[] = [];
  const useKey: number[] = [];
  const useMember: number[] = [];
  const useEntry: number[] = [];
  const entryCount = new Int32Array(n);
  const runs: (InstanceRun | null)[] = new Array(state.instances.length).fill(null);

  const rootState = bodies[0]!.state;
  const rootValues: (Value | undefined)[] = new Array(rootState.parameters.length).fill(undefined);
  for (let k = 0; k < state.args.length; k += 1) rootValues[state.args[k]!] = basisArgument(basis, k).value;

  const run = (x: number, values: readonly (Value | undefined)[]): void => {
    const inst = state.instances[x]!;
    const st = bodies[inst.body]!.state;
    const sparse = x === 0;
    c.instances++;
    const ran: (Ran | null)[] = new Array(st.instructions.length).fill(null);
    const valueOf = (link: CheckedLink): Value => {
      if (link.kind === "parameter") {
        const v = values[link.parameter];
        if (v === undefined) throw new Error("a demanded parameter is bound");
        return v;
      }
      const r = ran[link.instruction];
      if (r === null || r === undefined) throw new Error("a demanded operand ran first");
      return r.kind === "call" ? r.ports[link.port]! : r.value;
    };
    // Only bound value parameters: no placeholder, no invented argument.
    const valueBindings = (): (readonly [string, Value])[] => {
      const out: (readonly [string, Value])[] = [];
      for (const i of st.valueParameters) {
        const v = values[i];
        if (v !== undefined) out.push([st.parameters[i]!.name, v] as const);
      }
      return out;
    };
    for (let k = 0; k < st.instructions.length; k += 1) {
      if (inst.marked[k] !== 1) continue;
      const ins = st.instructions[k]!;
      c.instructions++;
      switch (ins.operation) {
        case "read": {
          const keys = valueOf(ins.operands[0]!);
          const kc = setSize(keys);
          chargeRows(kc);
          const members = inst.slots[ins.slot!]!.list.components;
          const w = members.length;
          // Reservations when reached, each before the work it covers.
          c.reads++;
          if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads`);
          reads += 1;
          c.widths += w;
          if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
          widths += w;
          c.reserved += kc * w;
          if (kc * w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
          reserved += kc * w;
          const index = ins.index!;
          const type: ValueType | null = keySetResponseType(index, keys, vm);
          if (type === null) throw new Error("a checked read has a key schema of its index");
          const empty = makeValue(type, [], vm);
          if (!empty.ok) throw new Error("a response schema is a legal type");
          const first = useRead.length;
          const r = readRuns.length;
          const responses: Value[] = new Array(kc * w);
          for (let i = 0; i < kc; i += 1) {
            const key = setElement(keys, i);
            c.keys++;
            // Sized within what is left before anything is written; charged per use before its lookup.
            const size = pairOctets(key, limits.keyOctets - keyOctets);
            let bytes: Uint8Array | null = null;
            for (let j = 0; j < w; j += 1) {
              c.keyOctets += size;
              if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
              keyOctets += size;
              if (bytes === null) {
                bytes = encodeValuePair(key, vm).bytes;
                c.encodedOctets += bytes.length;
              }
              const e = lookup(members[j]!, index, bytes);
              if (e < 0) {
                c.misses++;
                no();
              }
              if (entryCount[e] === 0) c.hits++;
              else c.reuses++;
              entryCount[e] = entryCount[e]! + 1;
              useRead.push(r);
              useKey.push(i);
              useMember.push(j);
              useEntry.push(e);
              responses[i * w + j] = entryRows[e]!;
            }
          }
          const union = buildUnion(keys, empty.value, responses, w, vm, meters.strict);
          c.unions++;
          readRuns.push(Object.freeze({ instance: x, instruction: k, slot: ins.slot!, index, keys, members, first, union }));
          ran[k] = Object.freeze({ kind: "read", value: union.value, read: r });
          break;
        }
        case "call": {
          const call = ins.call!;
          let relations = 0;
          for (const link of ins.operands) relations += setSize(valueOf(link));
          chargeRows(relations);
          // Every argument once, in the imported parameter order, ignored ones included; value
          // arguments in the caller.
          const bound: Value[] = [];
          for (const a of call.arguments) {
            if (a.link !== null) {
              c.relationArguments++;
              bound.push(valueOf(a.link));
              continue;
            }
            const r = evaluator.argument(a.expression!, valueBindings(), sparse);
            if (!r.ok) throw new Error("a checked argument refused its checked bindings");
            c.valueArguments++;
            bound.push(r.value);
          }
          const child = inst.children[k]!;
          if (child < 0) throw new Error("a demanded call has its child");
          c.calls++;
          run(child, Object.freeze(bound));
          ran[k] = Object.freeze({ kind: "call", child, arguments: Object.freeze(bound), ports: runs[child]!.results });
          break;
        }
        case "values": {
          const r = evaluator.values(ins.checkedValues!, valueBindings(), sparse);
          if (!r.ok) throw new Error("a checked values item refused its checked bindings");
          ran[k] = Object.freeze({ kind: "values", value: r.run.result, run: r.run });
          break;
        }
        case "correct":
          throw new Error("a demanded correction stopped before execution");
        default: {
          // Every operand position, both roles even when one operand fills both.
          let operandRows = 0;
          for (const link of ins.operands) operandRows += setSize(valueOf(link));
          chargeRows(operandRows);
          const bindings = valueBindings();
          const self = ins.operands.length === 2 && ins.bindingNames[0] === ins.bindingNames[1];
          const count = self ? 1 : ins.operands.length;
          for (let j = 0; j < count; j += 1) bindings.push([ins.bindingNames[j]!, valueOf(ins.operands[j]!)]);
          if (ins.checkedSummary !== null) {
            const r = evaluator.summary(ins.checkedSummary, bindings, sparse);
            if (!r.ok) throw new Error("a checked summary refused its checked bindings");
            ran[k] = Object.freeze({ kind: "summarize", value: r.run.result, run: r.run });
            break;
          }
          const r = evaluator.operation(ins.checkedOperation!, bindings, sparse);
          if (!r.ok) throw new Error("a checked operation refused its checked bindings");
          const kind = ins.operation as "where" | "project" | "match" | "expand" | "join";
          ran[k] = Object.freeze({ kind, value: r.run.result, run: r.run });
        }
      }
    }
    // Each requested output from its own operand, even for equal values or pins.
    const results = inst.requested.map((o) => valueOf(st.outputs[o]!.operand));
    c.results += results.length;
    runs[x] = Object.freeze({ values, runs: Object.freeze(ran), results: Object.freeze(results) });
  };
  run(0, Object.freeze(rootValues));

  // 4. Every supplied entry answers some use.
  for (let e = 0; e < n; e += 1) {
    c.visits++;
    if (entryCount[e] === 0) no();
  }

  // 5. The actual outputs, then the candidates, each record in its Text order: full typed equality.
  const top = runs[0]!;
  const rootOf = (o: number): Value => {
    const link = rootState.outputs[o]!.operand;
    if (link.kind === "parameter") {
      const v = top.values[link.parameter];
      if (v === undefined) throw new Error("a selected parameter is bound");
      return v;
    }
    const r = top.runs[link.instruction];
    if (r === null || r === undefined) throw new Error("a selected operand ran");
    return r.kind === "call" ? r.ports[link.port]! : r.value;
  };
  const compare = (record: "outputs" | "candidates", ordinals: readonly number[]): Value[] => {
    const out: Value[] = [];
    for (let k = 0; k < ordinals.length; k += 1) {
      const actual = rootOf(ordinals[k]!);
      c.fields++;
      if (!sameCanonical(actual, basisField(basis, record, k).value, vm)) no();
      out.push(actual);
    }
    return out;
  };
  const outputs = compare("outputs", state.outputs);
  const candidates = compare("candidates", state.candidates);

  // The per-entry use index: a counting pass, uses kept in execution order.
  const entryStarts = new Int32Array(n + 1);
  for (let e = 0; e < n; e += 1) entryStarts[e + 1] = entryStarts[e]! + entryCount[e]!;
  const fill = entryStarts.slice(0, n);
  const entryUses = new Int32Array(useEntry.length);
  for (let u = 0; u < useEntry.length; u += 1) entryUses[fill[useEntry[u]!]!++] = u;
  let links = 4 * useEntry.length + entryUses.length + readRuns.length;
  for (const r of runs) links += r!.runs.length + r!.results.length;
  c.links += links;

  return Object.freeze({
    inputs,
    instances: Object.freeze(runs as InstanceRun[]),
    reads: Object.freeze(readRuns),
    useRead: Int32Array.from(useRead),
    useKey: Int32Array.from(useKey),
    useMember: Int32Array.from(useMember),
    useEntry: Int32Array.from(useEntry),
    entryStarts,
    entryUses,
    outputs: Object.freeze(outputs),
    candidates: Object.freeze(candidates),
  });
}

// ---------------------------------------------------------------------------------------------
// Inspection: direct positional access, fresh copies, sealed handles shared

function stateOf(x: unknown): CalculationState {
  const s = openCalculation(x);
  if (s === null) throw new TypeError("expected a BasisCalculation from calculateBasis");
  return s;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);

export function isBasisCalculation(x: unknown): x is BasisCalculation {
  return openCalculation(x) !== null;
}
/** The exact 4.11 description calculated, shared: its item, graph, instances, slots and components. */
export function calculationInputs(x: BasisCalculation): BasisInputs { return stateOf(x).inputs; }

/** Parameter p of instance x: absent only at the root, for a parameter the Basis leaves out. */
export function calculationArgument(x: BasisCalculation, instance: number, p: number): { readonly present: false } | { readonly present: true; readonly value: Value } {
  const s = stateOf(x).instances;
  const inst = s[position(instance, s.length)]!;
  const v = inst.values[position(p, inst.values.length)];
  return v === undefined ? { present: false } : { present: true, value: v };
}

export type CalculationInstructionFields =
  | { readonly executed: false }
  | { readonly executed: true; readonly operation: "read"; readonly value: Value; readonly read: number }
  | { readonly executed: true; readonly operation: "values"; readonly value: Value; readonly run: ValuesRun }
  | { readonly executed: true; readonly operation: "where" | "project" | "match" | "expand" | "join"; readonly value: Value; readonly run: OperationRun }
  | { readonly executed: true; readonly operation: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly executed: true; readonly operation: "call"; readonly child: number; readonly arguments: Value[]; readonly ports: Value[] };

/**
 * Instruction k of instance x: not executed (an idle site), or its typed result with the landed
 * run handle (links, decisions and alternatives), its read, or a call's child instance, every
 * argument in the imported parameter order and every selected port in port order.
 */
export function calculationInstruction(x: BasisCalculation, instance: number, k: number): CalculationInstructionFields {
  const s = stateOf(x).instances;
  const inst = s[position(instance, s.length)]!;
  const r = inst.runs[position(k, inst.runs.length)]!;
  if (r === null) return { executed: false };
  switch (r.kind) {
    case "read": return { executed: true, operation: "read", value: r.value, read: r.read };
    case "call": return { executed: true, operation: "call", child: r.child, arguments: r.arguments.slice(), ports: r.ports.slice() };
    case "values": return { executed: true, operation: "values", value: r.value, run: r.run };
    case "summarize": return { executed: true, operation: "summarize", value: r.value, run: r.run };
    default: return { executed: true, operation: r.kind, value: r.value, run: r.run };
  }
}

/** Result i of instance x in its requested order (the root's answers, a call's selected ports): its output and value. */
export function calculationResult(x: BasisCalculation, instance: number, i: number): { readonly output: number; readonly value: Value } {
  const s = stateOf(x);
  const inst = s.instances[position(instance, s.instances.length)]!;
  const at = position(i, inst.results.length);
  const requested = inputsStateFor(calculationKey, s.inputs).instances[instance]!.requested;
  return { output: requested[at]!, value: inst.results[at]! };
}

/** The actual value behind field k of one record, in its Text order. */
export function calculationField(x: BasisCalculation, record: "outputs" | "candidates", k: number): Value {
  const s = stateOf(x);
  if (record !== "outputs" && record !== "candidates") throw new TypeError("a record is \"outputs\" or \"candidates\"");
  const list = record === "outputs" ? s.outputs : s.candidates;
  return list[position(k, list.length)]!;
}

/** The reads in execution order. */
export function calculationReads(x: BasisCalculation): number { return stateOf(x).reads.length; }

export interface CalculationReadFields {
  readonly instance: number;
  readonly instruction: number;
  /** The local slot of the instance. */
  readonly slot: number;
  readonly index: IndexName;
  /** The actual typed key Set. */
  readonly keys: Value;
  readonly width: number;
  /** Its logical uses: first .. first + keys × width, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  /** The union, before any projection, and its distinct rows and contributor pairs. */
  readonly value: Value;
  readonly rows: number;
  readonly contributions: number;
}
export function calculationRead(x: BasisCalculation, r: number): CalculationReadFields {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  return {
    instance: read.instance, instruction: read.instruction, slot: read.slot, index: read.index, keys: read.keys,
    width: read.members.length, first: read.first, uses: (read.union.ranges.length - 1) * read.members.length,
    value: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length,
  };
}
/** The half-open union range of key i of read r, empty for a key whose every response missed. */
export function calculationRange(x: BasisCalculation, r: number, i: number): { readonly start: number; readonly end: number } {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  const at = position(i, read.union.ranges.length - 1);
  return { start: read.union.ranges[at]!, end: read.union.ranges[at + 1]! };
}
/** The contributors of union row `row` of read r, in slot order: each use and the row position in its own response. */
export function calculationContributors(x: BasisCalculation, r: number, row: number): { readonly use: number; readonly row: number }[] {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let p = u.starts[at]!; p < u.starts[at + 1]!; p += 1) out.push({ use: read.first + u.demands[p]!, row: u.rows[p]! });
  return out;
}

/** Logical uses in execution order. */
export function calculationUses(x: BasisCalculation): number { return stateOf(x).useEntry.length; }
export interface CalculationUseFields {
  readonly read: number;
  /** The generating key's position in the read's typed key Set. */
  readonly key: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
export function calculationUse(x: BasisCalculation, u: number): CalculationUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  const read = s.reads[s.useRead[at]!]!;
  const key = s.useKey[at]!;
  const member = s.useMember[at]!;
  return {
    read: s.useRead[at]!, key, member, component: read.members[member]!, entry: s.useEntry[at]!,
    rows: read.union.sizes[key * read.members.length + member]!,
  };
}
/** Every use of table entry e, in execution order. */
export function calculationEntryUses(x: BasisCalculation, e: number): number[] {
  const s = stateOf(x);
  const at = position(e, s.entryStarts.length - 1);
  return Array.from(s.entryUses.subarray(s.entryStarts[at]!, s.entryStarts[at + 1]!));
}

export interface CalculationQuestionFields {
  /** The projected component and its coordinates. */
  readonly component: number;
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: (readonly [op: bigint, time: bigint, includeUntimed: boolean])[];
  /** The common clock and profile. */
  readonly at: bigint | null;
  readonly profile: "preview.1";
  /** The table's index, key and the exact response schema of that key. */
  readonly index: IndexName;
  readonly key: Value;
  readonly schema: ValueType;
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
}
/**
 * The question behind table entry e without a revision: its component, the common clock and
 * profile, the index, key, response schema, issuers and qualification. A description, never a
 * chapter 06 request to send.
 */
export function calculationQuestion(x: BasisCalculation, e: number): CalculationQuestionFields {
  const s = stateOf(x);
  const inputs = inputsStateFor(calculationKey, s.inputs);
  const at = position(e, s.entryStarts.length - 1);
  const component = inputs.entries[at]!;
  const comp = inputs.components[component]!;
  const q = basisRequest(inputs.basis, at);
  const schema = keyResponseType(q.index, q.key);
  if (schema === null) throw new Error("a checked entry key has a schema of its index");
  return {
    component, name: comp.name, source: copy(comp.source), boundary: copy(comp.boundary), cutoffs: comp.cutoffs.map(([o, t, u]) => [o, t, u] as const),
    at: basisAt(inputs.basis), profile: "preview.1", index: q.index, key: q.key, schema, issuers: q.issuers, qualification: q.qualification,
  };
}
