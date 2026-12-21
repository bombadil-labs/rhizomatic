// Check, resolve and run pinned programs from their bytes (spec/alg2/09-programs.md, 11-program-bytes.md
// §§1–4 and 6) under the local policies of docs/alg2/3-39-policy.md, 3-40-computed-reads.md,
// 3-41-calls.md, 3-42-slots.md, 3-43-restrictions.md, 3-44-threshold.md, 3-46-handoff.md and
// 4-1-observed-outputs.md, with the root binding of 4-7-root.md, the recorded entries of 4-8-calls.md, the
// Basis inputs of 4-10-produce-basis.md and the private evidence supply of 4-20-verify-replay.md; graphBodies
// opens the checked bodies for 4-11-basis-inputs.md only.
// ../program.ts holds the public entry points. The inspection functions live with
// the private state so no export can expose a plan's mutable bytes or indexes. Only tests lower
// the limits or run a symbolic experiment, which returns no handle.

import { isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import {
  comparePrefixes, inspectPrefix, isIndexName, keySetResponseType, makePrefix, PrefixBudget, prefixOctets, RequestWork,
  type ColumnPrefix, type Cutoff, type IndexName,
} from "../request.ts";
import { compareBytes, ExecutionLimit, framed, itemEnd, Unimplemented, Work } from "../restricted.ts";
import { MAX_SEQUENCE_COLUMNS, type Sequence } from "../sequence.ts";
import { assembleStrict, strictValue, type StrictRead } from "../strict.ts";
import {
  bindProgramRule, checkProgramExpression, checkProgramOperation, checkProgramRule, checkProgramSummary, checkProgramValues, decodeValuePair,
  expressionHasType, expressionParameters, ExpressionWork, isValue, makeProgramContext, makeValue, operationParameters, programEvaluator,
  ProgramType, readTypeItem, ruleCorrelateOperand, ruleOperand, ruleParameters, RULE_LIMITS, RuleWork, setSize, summaryParameters, summaryProgramType, valuesParameters,
  type CheckedExpression, type CheckedOperation, type CheckedRule, type CheckedSummary, type CheckedValues, type MatchMode, type OperationRun,
  type ParameterKind, type ProgramDeclaration, type SummaryRun, type Value, type ValuesRun, type ValueType,
  prepareArgumentItems, type ItemInspection,
} from "../value.ts";
import {
  correctionDemandOf, correctionRead, correctionReadOf, correctionSourceReadOf, correctionStanding, type Correction,
} from "../correct.ts";
import { sealProgramShared, sharedDemands, sharedEntries, sharedEntryFields, type SharedKind, type SharedRun } from "../shared.ts";
import { demandAt, type DemandEntry } from "../demands.ts";
import { inspectStanding } from "../standing.ts";
import { distinctNames, type Column } from "./acquire.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork } from "./response.ts";
import { SequenceWork } from "./sequence-work.ts";
import { requireCallsKey } from "./calls.ts";
import { requireExportKey } from "./export.ts";
import { requireInputsKey } from "./inputs.ts";
import { ProgramWork } from "./program-work.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "./sequence.ts";
import { beginSequence } from "./session.ts";
import { beginProgramShared, type DiscoveryState, type ProbeState } from "./shared.ts";
import { reportsValue } from "../probe.ts";
import { demandsPerRef } from "./discover.ts";
import {
  checkedLevel, sealRefusal, sealSuccess, type Observation, type ObservationLevel,
} from "./observation.ts";

// Only execute can start a continuing comparison or seal its results. The modules that
// check this key call the guard only at run time, never during module initialization.
const programKey = Symbol("program execution");
export function requireProgramKey(key: unknown): void {
  if (key !== programKey) throw new TypeError("only program execution can use a continuing sequence");
}

// ---------------------------------------------------------------------------------------------
// Limits

/** The local ceilings of one check, resolution or run, inclusive. A private execution policy, not a wire rule. */
export interface ProgramLimits {
  /** Program octets, checked on the real extent before copying. */
  readonly octets: number;
  /** Framed items of one body, checked before the syntax tree is built. */
  readonly items: number;
  /** Parameters of a body, and of an expected interface. */
  readonly parameters: number;
  readonly instructions: number;
  /** Outputs of a body, and ports of an expected interface. */
  readonly outputs: number;
  /** Read declarations, unused ones included. */
  readonly reads: number;
  /** Argument entries and selected labels of one run, each. */
  readonly arguments: number;
  readonly selection: number;
  /** Candidate designation entries of one observed run (docs/alg2/4-1-observed-outputs.md), apart from the selection. */
  readonly candidates: number;
  /** Import declarations of one body. */
  readonly imports: number;
  /** Distinct pins looked up by one resolution, the root included. */
  readonly lookups: number;
  /** Candidate views returned to one resolution, summed over its lookups. */
  readonly views: number;
  /** Supplied octets copied by one resolution, every candidate copy counted. */
  readonly supplied: number;
  /** Framed program items summed over the distinct matching bodies of one resolution. */
  readonly framed: number;
  /** Declared call instances of one run, the root and unused call sites included. */
  readonly instances: number;
  /** Executed expression occurrences of one run, over every instance, value arguments included. */
  readonly occurrences: number;
  /** Operand rows of one run: every relation operand position of every marked instruction. */
  readonly operandRows: number;
  /** Slot declarations of a body, and of an expected interface. */
  readonly slots: number;
  /** Named root assignments of one run. */
  readonly assignments: number;
  /** Raw members of every union array of one run, each nested array one member of its parent, counted per appearance. */
  readonly members: number;
  /** Nesting levels of one union, the root array at level one. */
  readonly depth: number;
  /** Restriction entries of one context run (docs/alg2/3-43-restrictions.md). */
  readonly restrictions: number;
  /** Call ordinals summed over the paths of the supplied restrictions. */
  readonly pathOrdinals: number;
  /** Retained members summed over the supplied restrictions. */
  readonly retained: number;
  /** Authority and choice octets summed over the table's trust pairs. */
  readonly trustOctets: number;
  /** Octets charged before checking each narrowing: both full prefixes and all four trust strings, repeats included. */
  readonly comparisonOctets: number;
  /**
   * Expanded result nodes of the completed expand, join, attach and summarize instructions of one run, over
   * every instance, each result's type and Set payload node included (docs/alg2/3-44-threshold.md).
   */
  readonly resultNodes: number;
}

export const PROGRAM_LIMITS: ProgramLimits = Object.freeze({
  octets: 16_777_216,
  items: 65_536,
  parameters: 64,
  instructions: 64,
  outputs: 64,
  reads: 16,
  arguments: 128,
  selection: 128,
  candidates: 128,
  imports: 64,
  lookups: 256,
  views: 256,
  supplied: 16_777_216,
  framed: 65_536,
  instances: 256,
  occurrences: 67_108_864,
  operandRows: 8_388_608,
  slots: 64,
  assignments: 128,
  members: 1_024,
  depth: 128,
  restrictions: 1_024,
  pathOrdinals: 16_384,
  retained: 16_384,
  trustOctets: 1_048_576,
  comparisonOctets: 67_108_864,
  resultNodes: 4_194_304,
});

/** Each supplied limit is a nonnegative integer no greater than the default. */
export function lowered(limits: unknown): ProgramLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(PROGRAM_LIMITS) as (keyof ProgramLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PROGRAM_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as ProgramLimits);
}

// ---------------------------------------------------------------------------------------------
// Results

export type Section = "parameters" | "slots" | "imports" | "instructions" | "outputs";
/** Section and zero-based ordinal pairs. The program root is the empty path. */
export type Site = readonly (readonly [section: Section, ordinal: number])[];

export type CheckProgramResult =
  | { readonly ok: true; readonly plan: ProgramPlan }
  | { readonly ok: false; readonly reason: "invalid-encoding" }
  | { readonly ok: false; readonly reason: "unsupported" | "invalid-program"; readonly site: Site };

export type ResolveProgramResult =
  | { readonly ok: true; readonly graph: ProgramGraph }
  | { readonly ok: false; readonly reason: "invalid-encoding" }
  | { readonly ok: false; readonly reason: "unsupported" | "invalid-program"; readonly site: Site };

export type RunProgramResult =
  | { readonly ok: true; readonly run: ProgramRun }
  | { readonly ok: false; readonly reason: "invalid-program" | "invalid-binding" | "identity-conflict" | "incomplete" | "ambiguous" | "cycle"; readonly site: Site };

/** A relation operand: a relation parameter, or one result of an earlier instruction ("rows" or a selected port of a call). */
export type OperandLink =
  | { readonly kind: "parameter"; readonly parameter: number }
  | { readonly kind: "instruction"; readonly instruction: number; readonly label: string };

/** The checked link: for an instruction also the position of its label among the producer's results. */
type Link =
  | { readonly kind: "parameter"; readonly parameter: number }
  | { readonly kind: "instruction"; readonly instruction: number; readonly label: string; readonly port: number };

export type Operation =
  | "read" | "probe" | "values" | "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk" | "summarize" | "call" | "correct"
  | "discover";

/** One expression of an instruction: its array path from the operation item and its octets in the program. */
export interface ExpressionSpan {
  readonly path: readonly number[];
  readonly start: number;
  readonly end: number;
}

interface Parameter {
  readonly name: string;
  readonly kind: ParameterKind;
  readonly type: ValueType;
  readonly checked: ProgramType;
  /** A relation parameter's empty Set, the witness of its type. */
  readonly empty: Value | null;
}

interface Port {
  readonly name: string;
  readonly type: ValueType;
  readonly checked: ProgramType;
}

/** An expected interface written into an import: its checked entries and the octet spans of its three sequences. */
interface ExpectedInterface {
  readonly parameters: readonly Parameter[];
  readonly slots: readonly { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly ports: readonly Port[];
  readonly spans: readonly (readonly [number, number])[];
}

interface ImportDecl {
  readonly name: string;
  readonly pin: Uint8Array;
  readonly iface: ExpectedInterface;
}

interface CallArgument {
  readonly name: string;
  readonly kind: ParameterKind;
  /** A relation argument's operand. */
  readonly link: Link | null;
  /** A value argument's checked expression and its span at [2,i,2]. */
  readonly expression: CheckedExpression | null;
  readonly span: ExpressionSpan | null;
  /** Value parameter positions the expression reads, ascending. */
  readonly parameters: readonly number[];
  readonly checked: number;
}

interface CallFields {
  readonly import: number;
  /** In the imported parameter order. */
  readonly arguments: readonly CallArgument[];
  /** For each imported slot in child declaration order: its name and the caller slot ordinal it maps to. */
  readonly sources: readonly { readonly child: string; readonly caller: number }[];
  /** Selected port positions in the imported port order, ascending. */
  readonly selected: readonly number[];
  readonly labels: readonly string[];
  readonly results: readonly ProgramType[];
}

/**
 * A correct instruction (docs/alg2/3-46-handoff.md): its checked rule, the local slot ordinals of
 * S, H and P, and its three result ports survivors, causes and decisions with their 08 §6 types.
 */
interface CorrectFields {
  readonly rule: CheckedRule;
  readonly S: number;
  readonly H: number;
  readonly P: number;
  readonly labels: readonly string[];
  readonly results: readonly ProgramType[];
}

/**
 * A discover instruction (docs/alg2/3-62-echoes.md, 3-63-inside.md): the local slot ordinal of S and
 * its exact mode. Its operands are K then roles; its only port is rows, a Set(Pointer).
 */
interface DiscoverFields {
  readonly S: number;
  readonly mode: DiscoverMode;
}

/** The two modes of 08 §2: whole (docs/alg2/3-62-echoes.md) and whole-and-parts (docs/alg2/3-63-inside.md). */
export type DiscoverMode = "whole" | "whole-and-parts";

interface Instruction {
  readonly name: string;
  readonly operation: Operation;
  readonly index: IndexName | null;
  readonly mode: MatchMode | null;
  /** The local slot ordinal a read uses. */
  readonly slot: number | null;
  /** In operand order; a self match keeps both positions; a call lists its relation arguments in order. */
  readonly operands: readonly Link[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: readonly number[];
  /** The rows of a non-call instruction; the first selected port of a call. */
  readonly result: ProgramType;
  readonly expressions: readonly ExpressionSpan[];
  /** Expression occurrences the instruction checked. */
  readonly checked: number;
  /** A where, project, match, expand, join, attach, union or walk: the checked operation. With a summarize, the private
   * binding name of each operand. */
  readonly checkedOperation: CheckedOperation | null;
  readonly bindingNames: readonly string[];
  /** A summarize: its checked summary and its reducer names and tags in declaration order. */
  readonly checkedSummary: CheckedSummary | null;
  readonly reducers: readonly string[] | null;
  readonly reducerTags: readonly string[] | null;
  /** A values item: its checked row expressions. */
  readonly checkedValues: CheckedValues | null;
  /** A call: its import, mappings and selection. */
  readonly call: CallFields | null;
  /** A correction: its rule, slots and ports. Its operands are D then roles. */
  readonly correct: CorrectFields | null;
  /** A discovery: its slot and mode. Its operands are K then roles. */
  readonly discover: DiscoverFields | null;
}

interface Output {
  readonly checked: ProgramType;
  readonly name: string;
  readonly type: ValueType;
  readonly operand: Link;
}

interface PlanState {
  readonly bytes: Uint8Array;
  readonly pin: Uint8Array;
  readonly parameters: readonly Parameter[];
  /** The slots in declaration order, each with its exact mode (docs/alg2/3-65-census.md, item 1). */
  readonly slots: readonly { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly imports: readonly ImportDecl[];
  readonly instructions: readonly Instruction[];
  readonly outputs: readonly Output[];
  readonly parameterIndex: ReadonlyMap<string, number>;
  readonly slotIndex: ReadonlyMap<string, number>;
  readonly outputIndex: ReadonlyMap<string, number>;
  readonly valueParameters: readonly number[];
}

const sealedPlan = Symbol("checked program");
let constructPlan: (state: PlanState) => ProgramPlan;
let openPlan: (plan: unknown) => PlanState;
let isPlan: (x: unknown) => boolean;

/** One checked program: its owned bytes, pin and checked declarations. Immutable. */
export class ProgramPlan {
  readonly #state: PlanState;
  private constructor(token: typeof sealedPlan, state: PlanState) {
    if (token !== sealedPlan) throw new TypeError("only checkProgram produces a ProgramPlan");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructPlan = (state) => new ProgramPlan(sealedPlan, state);
    isPlan = (x) => typeof x === "object" && x !== null && #state in x;
    openPlan = (plan) => {
      if (!isPlan(plan)) throw new TypeError("expected a ProgramPlan from checkProgram");
      return (plan as ProgramPlan).#state;
    };
  }
}

/** One checked body of a resolved graph and the body each of its imports resolved to. */
interface Body {
  readonly plan: ProgramPlan;
  readonly state: PlanState;
  readonly targets: readonly number[];
}

interface GraphState {
  /** Bodies in order of first visit; the root is 0. */
  readonly bodies: readonly Body[];
}

const sealedGraph = Symbol("resolved program");
let constructGraph: (state: GraphState) => ProgramGraph;
let openGraph: (graph: unknown) => GraphState | null;

/** One resolved and checked import graph under a root pin. Immutable. */
export class ProgramGraph {
  readonly #state: GraphState;
  private constructor(token: typeof sealedGraph, state: GraphState) {
    if (token !== sealedGraph) throw new TypeError("only resolveProgram produces a ProgramGraph");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructGraph = (state) => new ProgramGraph(sealedGraph, state);
    openGraph = (graph) => (typeof graph === "object" && graph !== null && #state in graph ? (graph as ProgramGraph).#state : null);
  }
}

interface InstructionRun {
  /** Rows of a non-call instruction; null for a call or a correction. */
  readonly value: Value | null;
  readonly read: StrictRead | null;
  /** A correction's genuine Correction. */
  readonly correction: Correction | null;
  /** A discovery's sealed step of the shared run (docs/alg2/3-62-echoes.md). */
  readonly discovery: DiscoveryState | null;
  /** A probe's sealed step of the shared run (docs/alg2/3-64-ready.md); absent on every other instruction. */
  readonly probe?: ProbeState;
  readonly step: number | null;
  readonly operation: OperationRun | null;
  readonly values: ValuesRun | null;
  readonly summary: SummaryRun | null;
  /** A call: its child instance, its bound arguments in imported order and its selected results in port order.
   * A correction: its survivors, causes and decisions in port order. */
  readonly child: number;
  readonly arguments: readonly Value[] | null;
  readonly ports: readonly Value[] | null;
  /** Expression occurrences executed by this instruction, value arguments included. */
  readonly executed: number;
}

interface InstanceState {
  readonly body: number;
  readonly plan: ProgramPlan;
  readonly state: PlanState;
  /** The parent instance and its call instruction, or -1 at the root. */
  readonly parent: number;
  readonly call: number;
  /** The call instruction positions from the root. */
  readonly path: readonly number[];
  /** The bound argument at each parameter position. */
  readonly arguments: readonly Value[];
  /** The demanded output positions, ascending: the root's selection or the call's selected ports. */
  readonly requested: readonly number[];
  readonly instructions: readonly (InstructionRun | null)[];
  /** The child instance of each call instruction, or -1. */
  readonly children: readonly number[];
  /** The requested results in declaration order. */
  readonly results: readonly { readonly label: string; readonly output: number; readonly value: Value }[];
  /** The flattened binding of each local slot, linked to its immediate mapping. */
  readonly slots: readonly SlotBinding[];
}

interface RunState {
  readonly plan: ProgramPlan;
  readonly graph: ProgramGraph | null;
  readonly instances: readonly InstanceState[];
  /** The passed sequence of a run without a correction or discovery, or null. */
  readonly sequence: Sequence | null;
  /** The sealed shared run of a run with a correction or discovery (docs/alg2/3-46-handoff.md), or null. */
  readonly shared: SharedRun | null;
  /** The instance and instruction of each step. */
  readonly steps: readonly (readonly [instance: number, instruction: number])[];
  /** The key count of each step. */
  readonly stepKeys: readonly number[];
  /** The component name of each table column, in table order. */
  readonly names: readonly string[];
  /** Each distinct entry by number: its global column and every (step, demand) use in order. */
  readonly entries: readonly { readonly column: number; readonly uses: readonly (readonly [step: number, demand: number])[] }[];
  /** A context run's declared instances, decisions, column metadata and restrictions; null otherwise. */
  readonly context: ContextState | null;
  /** An observed run's level, selections and designated values (docs/alg2/4-1-observed-outputs.md); null otherwise. */
  readonly observed: ObservedState | null;
}

/** The local record of an observed run. Its execution decision is the first decision of its context. */
interface ObservedState {
  readonly level: ObservationLevel;
  /** The selected and the designated root output ordinals, each in declaration order. */
  readonly answer: readonly number[];
  readonly candidates: readonly number[];
  /** Each designated output's local value, borrowed from the run, in the order of candidates. */
  readonly values: readonly Value[];
}

const sealedRun = Symbol("program run");
let constructRun: (state: RunState) => ProgramRun;
let openRun: (run: unknown) => RunState;

/** One successful run, sealed. */
export class ProgramRun {
  readonly #state: RunState;
  private constructor(token: typeof sealedRun, state: RunState) {
    if (token !== sealedRun) throw new TypeError("only runProgram produces a ProgramRun");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructRun = (state) => new ProgramRun(sealedRun, state);
    openRun = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a ProgramRun from runProgram");
      return (run as ProgramRun).#state;
    };
  }
}

// ---------------------------------------------------------------------------------------------
// The decoded tree

/**
 * The syntax tree of one framed item, built iteratively: arrays, Text, integers (a number when
 * safe, otherwise a bigint or an opaque bignum), byte strings as views, booleans and null.
 * Every array records its octet span in the snapshot.
 */
function decodeTree(bytes: Uint8Array): { root: unknown; spans: WeakMap<object, readonly [number, number]>; items: number } {
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const bignum = Symbol("integer outside the syntax range");
  const spans = new WeakMap<object, readonly [number, number]>();
  const frames: { items: unknown[]; left: number; start: number }[] = [];
  let at = 0;
  let items = 0;
  const argument = (info: number): number | bigint => {
    if (info < 24) return info;
    const width = 1 << (info - 24);
    let a = 0n;
    for (let i = 0; i < width; i += 1) a = (a << 8n) | BigInt(bytes[at++]!);
    return a <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(a) : a;
  };
  for (;;) {
    const start = at;
    const initial = bytes[at++]!;
    const major = initial >> 5;
    const info = initial & 0x1f;
    items += 1;
    let value: unknown;
    if (major === 7) {
      value = info === 20 ? false : info === 21 ? true : null;
    } else {
      const a = argument(info);
      if (major === 0) {
        value = a;
      } else if (major === 1) {
        const z = -1n - BigInt(a);
        value = z >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(z) : z;
      } else if (major === 2 || major === 3) {
        const end = at + Number(a);
        value = major === 2 ? bytes.subarray(at, end) : utf8.decode(bytes.subarray(at, end));
        at = end;
      } else if (major === 4) {
        if (a === 0) {
          value = [];
          spans.set(value as object, [start, at]);
        } else {
          frames.push({ items: [], left: Number(a), start });
          continue;
        }
      } else {
        // Framing admitted only the bignum tags 2 and 3, each on one byte string.
        const head = bytes[at++]!;
        const n = Number(argument(head & 0x1f));
        // Only literal payloads can use these integers. The literal reader decodes the
        // original span. Avoid building a growing bigint per octet in the syntax pass.
        at += n;
        items += 1;
        value = bignum;
      }
    }
    for (;;) {
      const top = frames[frames.length - 1];
      if (top === undefined) return { root: value, spans, items };
      top.items.push(value);
      top.left -= 1;
      if (top.left > 0) break;
      frames.pop();
      spans.set(top.items, [top.start, at]);
      value = top.items;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Checking one body

/** A program fault at one site, thrown inside a check and caught at the boundary. */
class Fault {
  readonly site: Site;
  constructor(site: Site) {
    this.site = site;
  }
}

const DOMAIN = "rhizomatic.program";
const GENERATION = 2;
const PROFILE = "preview.1";
const ROOT: Site = Object.freeze([]);
const at = (section: Section, ordinal: number): Site => Object.freeze([Object.freeze([section, ordinal] as const)]);
const prefixed = (section: Section, ordinal: number, site: Site): Site =>
  Object.freeze([Object.freeze([section, ordinal] as const), ...site]);

/** Known operation tags of 11 §3 that this slice stops on locally: none since docs/alg2/3-64-ready.md. */
const DEFERRED = new Set<string>();

/** The three results of correct, in port order, and their exact types (08 §6). */
const CORRECT_LABELS: readonly string[] = Object.freeze(["survivors", "causes", "decisions"]);
const REF_T: ValueType = { kind: "ref" };
const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", REF_T]] } };
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };
/** The rows of discover: Set(Pointer) with the five fields of 04 §2 (docs/alg2/3-62-echoes.md). */
const POINTERS_T: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["context", { kind: "option", of: { kind: "text" } }], ["position", { kind: "number" }], ["ref", REF_T], ["role", { kind: "text" }],
      ["target", { kind: "target" }],
    ],
  },
};
const CORRECT_TYPES: readonly ValueType[] = Object.freeze([
  SEEDS_T,
  { kind: "set", of: { kind: "record", fields: [["disputes", { kind: "set", of: REF_T }], ["suppressors", { kind: "set", of: REF_T }], ["target", REF_T]] } },
  { kind: "set", of: { kind: "record", fields: [["disposition", { kind: "text" }], ["effective", { kind: "bool" }], ["source", REF_T], ["target", REF_T]] } },
]);

/**
 * The rows of a probe (04 §4, docs/alg2/3-22-probe.md): one record per demand with exactly the fields
 * component, disposition, key and qualification, the key at the exact key schema R of the index
 * response Set({key R, value V}).
 */
function reportsType(response: ValueType): ValueType {
  if (response.kind !== "set" || response.of.kind !== "record" || response.of.fields[0]![0] !== "key") throw new Error("an index response type");
  const text: ValueType = { kind: "text" };
  return { kind: "set", of: { kind: "record", fields: [["component", text], ["disposition", text], ["key", response.of.fields[0]![1]], ["qualification", text]] } };
}

const isName = (x: unknown): x is string => typeof x === "string" && x !== "";
const isPin = (x: unknown): x is Uint8Array => x instanceof Uint8Array && x.length === 32;

/**
 * The resolution of a body's imports during a resolved check. A standalone check has none: it
 * checks each expected interface and stops locally at an interface it cannot run.
 */
interface ImportHook {
  /** Resolve one import's pin and compare the child's interface with the expected one; the target body. */
  resolve(k: number, decl: ImportDecl): number;
  /** Check the target body at its first visit, its faults prefixed by the import. */
  descend(k: number, target: number): void;
}

export function checkProgramWith(bytes: unknown, meter: unknown, limits: ProgramLimits): CheckProgramResult {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  if (!isUint8Array(bytes)) throw new TypeError("the program must be a Uint8Array");
  // The intrinsic extent, even on a view whose own properties shadow it.
  const length: number = Reflect.get(Uint8Array.prototype, "length", bytes);
  if (length > limits.octets) throw new ExecutionLimit(`a program exceeds ${limits.octets} octets`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", bytes);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", bytes);
  const owned = new Uint8Array(new Uint8Array(buffer, offset, length));
  ProgramWork.check(meter, length);
  const work = ProgramWork.budget(meter);
  Work.copy(work, length);

  const refuse = (result: CheckProgramResult): CheckProgramResult => {
    ProgramWork.checkRefusal(meter);
    return result;
  };
  const before = Work.itemCount(work);
  if (!framed(owned, work)) return refuse({ ok: false, reason: "invalid-encoding" });
  if (Work.itemCount(work) - before > limits.items) throw new ExecutionLimit(`a program exceeds ${limits.items} framed items`);
  const tree = decodeTree(owned);
  ProgramWork.syntax(meter, tree.items);
  const root = tree.root;
  if (!Array.isArray(root) || root.length === 0 || root[0] !== DOMAIN) return refuse({ ok: false, reason: "invalid-encoding" });
  if (root.length < 3 || root[1] !== GENERATION || root[2] !== PROFILE) return refuse({ ok: false, reason: "unsupported", site: ROOT });
  try {
    const { state } = checkTree(root, owned, tree.spans, null, meter, limits, null);
    ProgramWork.accept(meter);
    return { ok: true, plan: constructPlan(state) };
  } catch (error) {
    if (error instanceof Fault) return refuse({ ok: false, reason: "invalid-program", site: error.site });
    throw error;
  }
}

function checkTree(
  root: unknown[],
  owned: Uint8Array,
  spans: WeakMap<object, readonly [number, number]>,
  knownPin: Uint8Array | null,
  meter: ProgramWork,
  limits: ProgramLimits,
  hook: ImportHook | null,
): { state: PlanState; targets: number[] } {
  // The program root first: exact arity, five section arrays and at least one output.
  if (root.length !== 8) throw new Fault(ROOT);
  const sections = root.slice(3) as unknown[];
  for (const s of sections) if (!Array.isArray(s)) throw new Fault(ROOT);
  const [params, slots, imports, instructions, outputs] = sections as unknown[][];
  if (outputs!.length === 0) throw new Fault(ROOT);
  if (params!.length > limits.parameters) throw new ExecutionLimit(`a program exceeds ${limits.parameters} parameters`);
  if (slots!.length > limits.slots) throw new ExecutionLimit(`a program exceeds ${limits.slots} slots`);
  if (imports!.length > limits.imports) throw new ExecutionLimit(`a program exceeds ${limits.imports} imports`);
  if (instructions!.length > limits.instructions) throw new ExecutionLimit(`a program exceeds ${limits.instructions} instructions`);
  if (outputs!.length > limits.outputs) throw new ExecutionLimit(`a program exceeds ${limits.outputs} outputs`);

  const vm = ProgramWork.valueMeter(meter);
  const xm = ProgramWork.expressionMeter(meter);
  /** One type item of the tree under the shared strict reader, or null. */
  const typeOf = (item: unknown): ValueType | null => {
    ProgramWork.type(meter);
    if (typeof item === "number") {
      // A scalar code below 24 is a single octet.
      return Number.isInteger(item) && item >= 0 && item < 24 ? readTypeItem(Uint8Array.of(item), vm) : null;
    }
    if (!Array.isArray(item)) return null;
    const span = spans.get(item)!;
    return readTypeItem(owned.subarray(span[0], span[1]), vm);
  };
  const literalOf = (pair: readonly unknown[]): Value | null => {
    ProgramWork.literal(meter);
    const span = spans.get(pair);
    if (span === undefined) return null;
    const decoded = decodeValuePair(owned.subarray(span[0], span[1]), undefined, vm);
    return decoded.ok ? decoded.value : null;
  };
  const emptyOf = (type: ValueType): Value => {
    const made = makeValue(type, [], vm);
    if (!made.ok) throw new Error("a checked Set type has an empty value");
    return made.value;
  };
  // 01 §1 and 09 §1. A relation has named or positional record rows at every interface.
  const isRelation = (type: ValueType) =>
    type.kind === "set" && (type.of.kind === "record" || type.of.kind === "tuple");
  /** One [name, kind, type] parameter entry, or null for any violation of its form. */
  const parameterOf = (e: unknown): Parameter | null => {
    if (!Array.isArray(e) || e.length !== 3) return null;
    const [name, kind, typeItem] = e as [unknown, unknown, unknown];
    if (!isName(name) || (kind !== "value" && kind !== "relation")) return null;
    const type = typeOf(typeItem);
    if (type === null) return null;
    let empty: Value | null = null;
    if (kind === "relation") {
      if (!isRelation(type)) return null;
      empty = emptyOf(type);
    }
    const checkedType = empty === null ? ProgramType.fromType(type, vm) : ProgramType.ofValue(empty);
    return Object.freeze({ name, kind, type, empty, checked: checkedType });
  };

  // One local namespace: parameters, slots, imports and instructions.
  const local = new Map<string, true>();
  const declare = (name: string, site: Site) => {
    ProgramWork.name(meter);
    if (local.has(name)) throw new Fault(site);
    local.set(name, true);
  };

  const parameters: Parameter[] = [];
  const parameterIndex = new Map<string, number>();
  const valueParameters: number[] = [];
  for (let i = 0; i < params!.length; i += 1) {
    const site = at("parameters", i);
    ProgramWork.declaration(meter);
    const e = params![i];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const name = e[0];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    const p = parameterOf(e);
    if (p === null) throw new Fault(site);
    if (p.kind === "value") valueParameters.push(i);
    parameterIndex.set(name, i);
    parameters.push(p);
  }

  // Every slot in declaration order, unused ones included. A read and a call resolve a slot name
  // to its local ordinal. Each keeps its exact mode (docs/alg2/3-65-census.md, item 1).
  const slotDecls: { readonly name: string; readonly mode: "indexed" | "batch" }[] = [];
  const slotIndex = new Map<string, number>();
  for (let j = 0; j < slots!.length; j += 1) {
    const site = at("slots", j);
    ProgramWork.declaration(meter);
    const e = slots![j];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, mode] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (mode !== "indexed" && mode !== "batch") throw new Fault(site);
    slotIndex.set(name, j);
    slotDecls.push(Object.freeze({ name, mode }));
  }

  /** An expected interface (11 §1): exact entry forms, kinds, modes and types, distinct names, at least one port. */
  const checkInterface = (iface: unknown, site: Site): ExpectedInterface => {
    if (!Array.isArray(iface) || iface.length !== 3) throw new Fault(site);
    const [ps, ss, os] = iface as [unknown, unknown, unknown];
    if (!Array.isArray(ps) || !Array.isArray(ss) || !Array.isArray(os)) throw new Fault(site);
    if (ps.length > limits.parameters) throw new ExecutionLimit(`an interface exceeds ${limits.parameters} parameters`);
    if (ss.length > limits.slots) throw new ExecutionLimit(`an interface exceeds ${limits.slots} slots`);
    if (os.length > limits.outputs) throw new ExecutionLimit(`an interface exceeds ${limits.outputs} ports`);
    const names = new Map<string, true>();
    const distinct = (name: string) => {
      ProgramWork.name(meter);
      if (names.has(name)) throw new Fault(site);
      names.set(name, true);
    };
    const formals: Parameter[] = [];
    for (const e of ps) {
      const p = parameterOf(e);
      if (p === null) throw new Fault(site);
      distinct(p.name);
      formals.push(p);
    }
    const childSlots: { name: string; mode: "indexed" | "batch" }[] = [];
    for (const e of ss) {
      if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
      const [name, mode] = e as [unknown, unknown];
      if (!isName(name) || (mode !== "indexed" && mode !== "batch")) throw new Fault(site);
      distinct(name);
      childSlots.push(Object.freeze({ name, mode }));
    }
    if (os.length === 0) throw new Fault(site);
    const labels = new Map<string, true>();
    const ports: Port[] = [];
    for (const e of os) {
      if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
      const [name, typeItem] = e as [unknown, unknown];
      if (!isName(name)) throw new Fault(site);
      ProgramWork.name(meter);
      if (labels.has(name)) throw new Fault(site);
      labels.set(name, true);
      const type = typeOf(typeItem);
      if (type === null || !isRelation(type)) throw new Fault(site);
      ports.push(Object.freeze({ name, type, checked: ProgramType.ofValue(emptyOf(type)) }));
    }
    return Object.freeze({
      parameters: Object.freeze(formals),
      slots: Object.freeze(childSlots),
      ports: Object.freeze(ports),
      spans: Object.freeze([spans.get(ps)!, spans.get(ss)!, spans.get(os)!]),
    });
  };

  const importDecls: ImportDecl[] = [];
  const importIndex = new Map<string, number>();
  const targets: number[] = [];
  for (let k = 0; k < imports!.length; k += 1) {
    const site = at("imports", k);
    ProgramWork.declaration(meter);
    const e = imports![k];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [name, pin, iface] = e as [unknown, unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (!isPin(pin)) throw new Fault(site);
    const expected = checkInterface(iface, site);
    const decl: ImportDecl = Object.freeze({ name, pin: pin.slice(), iface: expected });
    // Resolve and compare the exact interface, slot modes included, then descend.
    const target = hook === null ? -1 : hook.resolve(k, decl);
    if (hook !== null) hook.descend(k, target);
    importDecls.push(decl);
    importIndex.set(name, k);
    targets.push(target);
  }

  // Look ahead once for every instruction name a binder must avoid: each entry with the exact
  // form [name, operation] declares its name, whatever its operation. Any other entry declares
  // nothing here and still faults at its own position, so the earliest fault decides.
  const namespace: string[] = [...parameters.map((p) => p.name)];
  for (const d of slotDecls) namespace.push(d.name);
  for (const d of importDecls) namespace.push(d.name);
  for (const e of instructions!) {
    if (Array.isArray(e) && e.length === 2 && isName(e[0])) namespace.push(e[0]);
  }
  const context = makeProgramContext(namespace, literalOf, typeOf, xm);
  const valueDecls = (): ProgramDeclaration[] =>
    valueParameters.map((i) => [parameters[i]!.name, "value", parameters[i]!.checked] as const);

  const checked: Instruction[] = [];
  const earlier = new Map<string, number>();
  const operand = (x: unknown, site: Site): Link => {
    ProgramWork.operand(meter);
    if (!Array.isArray(x)) throw new Fault(site);
    if (x.length === 1) {
      const p = isName(x[0]) ? parameterIndex.get(x[0]) : undefined;
      if (p === undefined || parameters[p]!.kind !== "relation") throw new Fault(site);
      return Object.freeze({ kind: "parameter", parameter: p });
    }
    if (x.length !== 2) throw new Fault(site);
    const k = isName(x[0]) ? earlier.get(x[0]) : undefined;
    if (k === undefined) throw new Fault(site);
    const label: unknown = x[1];
    const producer = checked[k]!;
    const labels = producer.call !== null ? producer.call.labels : producer.correct !== null ? producer.correct.labels : null;
    if (labels === null) {
      if (label !== "rows") throw new Fault(site);
      return Object.freeze({ kind: "instruction", instruction: k, label: "rows", port: 0 });
    }
    // A call's results are exactly its selected labels, a correction's its three ports: check the
    // link by producer and label. A correction has no rows port.
    const port = typeof label === "string" ? labels.indexOf(label) : -1;
    if (port < 0) throw new Fault(site);
    return Object.freeze({ kind: "instruction", instruction: k, label: labels[port]!, port });
  };
  const linkType = (link: Link): ProgramType => {
    if (link.kind === "parameter") return parameters[link.parameter]!.checked;
    const producer = checked[link.instruction]!;
    if (producer.call !== null) return producer.call.results[link.port]!;
    if (producer.correct !== null) return producer.correct.results[link.port]!;
    return producer.result;
  };
  const sameLink = (a: Link, b: Link): boolean =>
    a.kind === "parameter" ? b.kind === "parameter" && a.parameter === b.parameter
      : b.kind === "instruction" && a.instruction === b.instruction && a.port === b.port;
  const linkName = (link: Link): string =>
    link.kind === "parameter" ? parameters[link.parameter]!.name : checked[link.instruction]!.name;

  let reads = 0;
  for (let k = 0; k < instructions!.length; k += 1) {
    const site = at("instructions", k);
    ProgramWork.declaration(meter);
    const e = instructions![k];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, op] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (!Array.isArray(op) || op.length === 0 || typeof op[0] !== "string") throw new Fault(site);
    const tag = op[0];
    let instruction: Instruction;
    if (tag === "read" || tag === "probe" || tag === "correct" || tag === "discover") {
      // Reads, probes, discoveries and corrections count together (docs/alg2/3-46-handoff.md, "Work",
      // docs/alg2/3-62-echoes.md, "Work and limits", and docs/alg2/3-64-ready.md, "Work").
      reads += 1;
      if (reads > limits.reads) throw new ExecutionLimit(`a program exceeds ${limits.reads} reads, discoveries and corrections`);
      instruction = tag === "read" || tag === "probe" ? checkRead(op, tag, name, site)
        : tag === "correct" ? checkCorrect(op, name, site) : checkDiscover(op, name, site);
    } else if (tag === "values") {
      instruction = checkValuesItem(op, name, site);
    } else if (
      tag === "where" || tag === "project" || tag === "match" || tag === "expand" || tag === "join" || tag === "attach" || tag === "union" ||
      tag === "walk"
    ) {
      instruction = checkPure(op, tag, name, site);
    } else if (tag === "summarize") {
      instruction = checkSummaryItem(op, name, site);
    } else if (tag === "call") {
      instruction = checkCall(op, name, site);
    } else if (DEFERRED.has(tag)) {
      throw new Unimplemented(`the ${tag} instruction is not implemented`);
    } else {
      throw new Fault(site);
    }
    checked.push(instruction);
    earlier.set(name, k);
  }

  function base(name: string, operation: Operation): Omit<Instruction, "operands" | "parameters" | "result" | "expressions" | "checked"> {
    return {
      name, operation, index: null, mode: null, slot: null, checkedOperation: null, bindingNames: Object.freeze([]), checkedValues: null,
      checkedSummary: null, reducers: null, reducerTags: null, call: null, correct: null, discover: null,
    };
  }

  /**
   * ["discover", S, K, roles, mode] (docs/alg2/3-62-echoes.md, "One program instruction"): exact
   * arity; S, a declared slot of either mode by name; K, a relation operand of exactly Set({ref Ref}); roles,
   * a relation operand of exactly Set({role Text}); then the mode, "whole" or "whole-and-parts"
   * (docs/alg2/3-63-inside.md); any other mode is a fault. Every fault belongs to the instruction.
   * Its one port is rows, Set(Pointer).
   */
  function checkDiscover(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const S = typeof op[1] === "string" ? slotIndex.get(op[1]) : undefined;
    if (S === undefined) throw new Fault(site);
    const K = operand(op[2], site);
    if (!linkType(K).matches(emptyOf(SEEDS_T), vm)) throw new Fault(site);
    const roles = operand(op[3], site);
    if (!linkType(roles).matches(emptyOf(ROLES_T), vm)) throw new Fault(site);
    const mode = op[4];
    if (mode !== "whole" && mode !== "whole-and-parts") throw new Fault(site);
    return Object.freeze({
      ...base(name, "discover"), operands: Object.freeze([K, roles]), parameters: Object.freeze([]),
      result: ProgramType.ofValue(emptyOf(POINTERS_T)), expressions: Object.freeze([]), checked: 0,
      discover: Object.freeze({ S, mode: mode as DiscoverMode }),
    }) satisfies Instruction;
  }

  /**
   * ["correct", D, S, roles, H, P, rule] (docs/alg2/3-46-handoff.md, "Check the instruction from
   * bytes"): exact arity; D, a relation operand of exactly Set({ref Ref}); S, a declared slot; roles,
   * a relation operand of exactly Set({role Text}); H and P, each a declared slot, any of the three
   * possibly the same; then the rule under the program's value parameters, resolvers and whole
   * namespace (checkProgramRule), which can stop locally. Faults all belong to the instruction.
   */
  function checkCorrect(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 7) throw new Fault(site);
    const slotOf = (x: unknown): number => {
      const ordinal = typeof x === "string" ? slotIndex.get(x) : undefined;
      if (ordinal === undefined) throw new Fault(site);
      return ordinal;
    };
    const D = operand(op[1], site);
    if (!linkType(D).matches(emptyOf(SEEDS_T), vm)) throw new Fault(site);
    const S = slotOf(op[2]);
    const roles = operand(op[3], site);
    if (!linkType(roles).matches(emptyOf(ROLES_T), vm)) throw new Fault(site);
    const H = slotOf(op[4]);
    const P = slotOf(op[5]);
    const rm = ProgramWork.ruleMeter(meter);
    const start = ExpressionWork.checkedCount(RuleWork.expressionMeter(rm));
    // docs/alg2/3-48-program-grants.md, items 1 and 4, and 3-49-program-correlate.md, items 1 and 3:
    // each exists or correlate appearance resolves its A here, in
    // the syntax pass, as an ordinary relation operand of this instruction: a relation parameter or
    // one result of an earlier instruction by exact label. One link per appearance, repeats
    // included, follows D and roles.
    const links: Link[] = [D, roles];
    const resolveA = (x: unknown): ProgramType | null => {
      let link: Link;
      try {
        link = operand(x, site);
      } catch (error) {
        if (error instanceof Fault) return null;
        throw error;
      }
      links.push(link);
      return linkType(link);
    };
    const result = checkProgramRule(op[6], valueDecls(), context, rm, resolveA);
    if (!result.ok) throw new Fault(site);
    const used = ruleParameters(result.plan, RuleWork.expressionMeter(rm));
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const results = CORRECT_TYPES.map((t) => ProgramType.ofValue(emptyOf(t)));
    const span = spans.get(op[6] as object)!;
    return Object.freeze({
      ...base(name, "correct"), operands: Object.freeze(links), parameters: Object.freeze(positions), result: results[0]!,
      expressions: Object.freeze([Object.freeze({ path: Object.freeze([6]), start: span[0], end: span[1] })]),
      checked: ExpressionWork.checkedCount(RuleWork.expressionMeter(rm)) - start,
      correct: Object.freeze({ rule: result.plan, S, H, P, labels: CORRECT_LABELS, results: Object.freeze(results) }),
    }) satisfies Instruction;
  }

  /**
   * ["read", S, index, K] and ["probe", S, index, K] (docs/alg2/3-64-ready.md, item 1): the same
   * checks in the same order, idle or not. A probe's one port is the report Set of 04 §4 (3.22):
   * Set({component Text, disposition Text, key R, qualification Text}) for the exact key schema R.
   */
  function checkRead(op: unknown[], tag: "read" | "probe", name: string, site: Site): Instruction {
    if (op.length !== 4) throw new Fault(site);
    const [, source, index, keys] = op;
    const ordinal = typeof source === "string" ? slotIndex.get(source) : undefined;
    if (ordinal === undefined) throw new Fault(site);
    if (!isIndexName(index)) throw new Fault(site);
    // docs/alg2/3-65-census.md, item 2: only a batch slot can use the all index. The mode is
    // checked at the index, before the key operand; every indexed operation stays available.
    if (index === "all" && slotDecls[ordinal]!.mode !== "batch") throw new Fault(site);
    const link = operand(keys, site);
    // The exact key schema against the operand's checked type: a parameter's or an earlier
    // result's, shared and never expanded. Only the bounded index schemas are compared.
    const keyType = link.kind === "parameter" ? parameters[link.parameter]!.empty! : linkType(link).emptySet();
    if (keyType === null) throw new Error("a relation operand has a Set type");
    const result = keySetResponseType(index, keyType, vm);
    if (result === null) throw new Fault(site);
    const rows = tag === "read" ? result : reportsType(result);
    return Object.freeze({
      ...base(name, tag), index, slot: ordinal, operands: Object.freeze([link]), parameters: Object.freeze([]),
      result: ProgramType.ofValue(emptyOf(rows)), expressions: Object.freeze([]), checked: 0,
    }) satisfies Instruction;
  }

  function checkValuesItem(op: unknown[], name: string, site: Site): Instruction {
    // Only the value parameters are declared: no relation operand supplies a row.
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramValues(op, valueDecls(), context, xm);
    if (!result.ok) throw new Fault(site);
    const used = valuesParameters(result.values, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const rows = op[2] as unknown[];
    return Object.freeze({
      ...base(name, "values"), operands: Object.freeze([]), parameters: Object.freeze(positions),
      result: ProgramType.ofValues(result.values),
      expressions: Object.freeze(rows.map((row, i) => {
        const span = spans.get(row as object)!;
        return Object.freeze({ path: Object.freeze([2, i]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedValues: result.values,
    }) satisfies Instruction;
  }

  /**
   * where, project, match, expand, join, attach and union. ["union", A, B] (docs/alg2/3-59-union.md): exact
   * arity three, A then B resolved as relation operands, then the shared check of exact row type
   * equality with both declared privately (once for one operand in both roles). A union has no
   * expression, span, binder or mode and checks no occurrence. ["attach", A, B, E, F]
   * (docs/alg2/3-60-unique.md) checks as join does: exact arity five, A then B as relation operands,
   * E on A's row, F on B's row, identical key types; it infers Set({left R, right Option(S)}) and
   * keeps both expression spans, [3] and [4]. ["walk", K, A] (docs/alg2/3-61-reach.md) has union's
   * shape: exact arity three, K then A as relation operands declared privately, then the shared
   * schema check of ../value.ts (K's row {vertex T}, A's {from T, to T}); no expression or span.
   */
  function checkPure(
    op: unknown[], tag: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk", name: string, site: Site,
  ): Instruction {
    const bare = tag === "union" || tag === "walk";
    const paired = tag === "match" || tag === "join" || tag === "attach" || bare;
    if (op.length !== (tag === "match" ? 6 : bare ? 3 : paired ? 5 : 3)) throw new Fault(site);
    let mode: MatchMode | null = null;
    if (tag === "match") {
      if (op[5] !== "present" && op[5] !== "absent") throw new Fault(site);
      mode = op[5];
    }
    const links = [operand(op[1], site)];
    if (paired) links.push(operand(op[2], site));
    const { decls, names } = privateDeclarations(links, name);
    const item = tag === "match" ? [tag, [names[0]], [names[1]], op[3], op[4], op[5]]
      : bare ? [tag, [names[0]], [names[1]]]
      : paired ? [tag, [names[0]], [names[1]], op[3], op[4]] : [tag, [names[0]], op[2]];
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramOperation(item, decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = operationParameters(result.operation, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const paths = bare ? [] : paired ? [3, 4] : [2];
    return Object.freeze({
      ...base(name, tag), mode, operands: Object.freeze(links), parameters: Object.freeze(positions),
      result: ProgramType.ofOperation(result.operation),
      expressions: Object.freeze(paths.map((p) => {
        const span = spans.get(op[p] as object)!;
        return Object.freeze({ path: Object.freeze([p]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedOperation: result.operation, bindingNames: Object.freeze(names),
    }) satisfies Instruction;
  }

  /**
   * Each operand becomes a declared relation under a private local name that no value parameter
   * carries: its parameter's or producer's name. Two different results of one call take the
   * producer's name and this instruction's own name, so neither label is conflated. One operand in
   * both positions (a self match, join or summary) declares its relation once and keeps both
   * operand positions.
   */
  function privateDeclarations(links: readonly Link[], name: string): { decls: ProgramDeclaration[]; names: string[] } {
    const decls = valueDecls();
    const self = links.length === 2 && sameLink(links[0]!, links[1]!);
    const names = links.map(linkName);
    if (links.length === 2 && !self && names[0] === names[1]) names[1] = name;
    const distinct = self ? 1 : links.length;
    for (let j = 0; j < distinct; j += 1) decls.push([names[j]!, "relation", linkType(links[j]!)]);
    return { decls, names };
  }

  /**
   * ["summarize", K, A, E, reducers] (docs/alg2/3-44-threshold.md): exact arity, then K and A in
   * order, then the shared summary check with K and A declared privately. A program runs all six
   * reducers: count, collect (docs/alg2/3-47-two-tools.md), list and first
   * (docs/alg2/3-50-ordered-choices.md), sum and mean (docs/alg2/3-51-program-means.md). The plan
   * keeps the reducer names, tags and order directions (null for count, collect, sum and mean) in
   * declaration order and the octets of E at path [3], then for each reducer i in declaration order
   * the collect, list, sum or mean V at [4, i, 1, 1] and each written order term j at
   * [4, i, 1, k, j, 0], k = 2 for list and 1 for first, repeats kept. A count has no term and no
   * order term is implicit. A V written twice keeps one span per occurrence.
   */
  function checkSummaryItem(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const links = [operand(op[1], site), operand(op[2], site)];
    const { decls, names } = privateDeclarations(links, name);
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramSummary(["summarize", [names[0]], [names[1]], op[3], op[4]], decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = summaryParameters(result.summary, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    // A checked expression is an array: E's span, then each collect, list, sum or mean V and each
    // order term in reducer order. Count reducers carry no expression. The entries were read and
    // checked, so each is an array, as is each order and each of its pairs.
    const span = spans.get(op[3] as object)!;
    const tags = result.summary.reducerTags();
    const expressions: ExpressionSpan[] = [Object.freeze({ path: Object.freeze([3]), start: span[0], end: span[1] })];
    const entries = op[4] as unknown[][];
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      const reducer = entries[i]![1] as unknown[];
      if (tag === "collect" || tag === "list" || tag === "sum" || tag === "mean") {
        const v = spans.get(reducer[1] as object)!;
        expressions.push(Object.freeze({ path: Object.freeze([4, i, 1, 1]), start: v[0], end: v[1] }));
      }
      if (tag !== "list" && tag !== "first") continue;
      const k = tag === "list" ? 2 : 1;
      const order = reducer[k] as unknown[][];
      for (let j = 0; j < order.length; j += 1) {
        const e = spans.get(order[j]![0] as object)!;
        expressions.push(Object.freeze({ path: Object.freeze([4, i, 1, k, j, 0]), start: e[0], end: e[1] }));
      }
    }
    return Object.freeze({
      ...base(name, "summarize"), operands: Object.freeze(links), parameters: Object.freeze(positions),
      result: summaryProgramType(result.summary),
      expressions: Object.freeze(expressions),
      checked: ExpressionWork.checkedCount(xm) - start, bindingNames: Object.freeze(names),
      checkedSummary: result.summary, reducers: Object.freeze(result.summary.reducers()), reducerTags: Object.freeze(tags),
    }) satisfies Instruction;
  }

  /** 09 §3 and 11 §3: exactly one argument per formal, every slot mapped, a nonempty ordered selection. */
  function checkCall(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const [, importName, args, sources, selected] = op;
    const i = isName(importName) ? importIndex.get(importName) : undefined;
    if (i === undefined) throw new Fault(site);
    const iface = importDecls[i]!.iface;
    if (!Array.isArray(args) || args.length !== iface.parameters.length) throw new Fault(site);
    const callArgs: CallArgument[] = [];
    const operands: Link[] = [];
    const expressions: ExpressionSpan[] = [];
    const used = new Set<number>();
    let occurrences = 0;
    for (let j = 0; j < args.length; j += 1) {
      const formal = iface.parameters[j]!;
      const entry: unknown = args[j];
      if (!Array.isArray(entry) || entry.length !== 3) throw new Fault(site);
      ProgramWork.argumentCheck(meter);
      if (entry[0] !== formal.name || entry[1] !== formal.kind) throw new Fault(site);
      const x: unknown = entry[2];
      if (formal.kind === "relation") {
        const link = operand(x, site);
        if (!linkType(link).matches(formal.empty!, vm)) throw new Fault(site);
        operands.push(link);
        callArgs.push(Object.freeze({ name: formal.name, kind: formal.kind, link, expression: null, span: null, parameters: Object.freeze([]), checked: 0 }));
        continue;
      }
      // A value argument: an expression with no current row in the caller, under its own allowances.
      const start = ExpressionWork.checkedCount(xm);
      const result = checkProgramExpression(x, valueDecls(), context, xm);
      if (!result.ok || !expressionHasType(result.expression, formal.checked, vm)) throw new Fault(site);
      const n = ExpressionWork.checkedCount(xm) - start;
      occurrences += n;
      const names = expressionParameters(result.expression, xm);
      ProgramWork.references(meter, names.length);
      const positions = names.map((p) => parameterIndex.get(p)!).sort((a, b) => a - b);
      for (const p of positions) used.add(p);
      const s = spans.get(x as object)!;
      const span = Object.freeze({ path: Object.freeze([2, j, 2]), start: s[0], end: s[1] });
      expressions.push(span);
      callArgs.push(Object.freeze({
        name: formal.name, kind: formal.kind, link: null, expression: result.expression, span, parameters: Object.freeze(positions), checked: n,
      }));
    }
    // Exactly one mapping per child slot, by name in child declaration order. Each right side
    // names a declared caller slot, which can supply several child slots.
    if (!Array.isArray(sources) || sources.length !== iface.slots.length) throw new Fault(site);
    const mapped: { child: string; caller: number }[] = [];
    for (let j = 0; j < sources.length; j += 1) {
      const entry: unknown = sources[j];
      if (!Array.isArray(entry) || entry.length !== 2) throw new Fault(site);
      const childSlot = iface.slots[j]!;
      if (entry[0] !== childSlot.name) throw new Fault(site);
      // docs/alg2/3-65-census.md, item 1: after resolving both names, before the next mapping. A
      // batch caller slot supplies either mode; an indexed one supplies only an indexed child slot.
      const caller = typeof entry[1] === "string" ? slotIndex.get(entry[1]) : undefined;
      if (caller === undefined) throw new Fault(site);
      if (childSlot.mode === "batch" && slotDecls[caller]!.mode !== "batch") throw new Fault(site);
      mapped.push(Object.freeze({ child: childSlot.name, caller }));
    }
    if (!Array.isArray(selected) || selected.length === 0) throw new Fault(site);
    const positions: number[] = [];
    let last = -1;
    for (const label of selected) {
      if (!isName(label)) throw new Fault(site);
      let p = -1;
      for (let o = last + 1; o < iface.ports.length; o += 1) {
        ProgramWork.name(meter);
        if (iface.ports[o]!.name === label) {
          p = o;
          break;
        }
      }
      // Unknown, repeated or out of the imported port order.
      if (p < 0) throw new Fault(site);
      positions.push(p);
      last = p;
    }
    const results = positions.map((p) => iface.ports[p]!.checked);
    return Object.freeze({
      ...base(name, "call"), operands: Object.freeze(operands), parameters: Object.freeze([...used].sort((a, b) => a - b)),
      result: results[0]!, expressions: Object.freeze(expressions), checked: occurrences,
      call: Object.freeze({
        import: i,
        arguments: Object.freeze(callArgs),
        sources: Object.freeze(mapped),
        selected: Object.freeze(positions),
        labels: Object.freeze(positions.map((p) => iface.ports[p]!.name)),
        results: Object.freeze(results),
      }),
    }) satisfies Instruction;
  }

  const out: Output[] = [];
  const outputIndex = new Map<string, number>();
  for (let o = 0; o < outputs!.length; o += 1) {
    const site = at("outputs", o);
    ProgramWork.declaration(meter);
    const e = outputs![o];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [label, typeItem, x] = e as [unknown, unknown, unknown];
    if (!isName(label)) throw new Fault(site);
    ProgramWork.name(meter);
    if (outputIndex.has(label)) throw new Fault(site);
    const type = typeOf(typeItem);
    if (type === null || !isRelation(type)) throw new Fault(site);
    const link = operand(x, site);
    const checked = linkType(link);
    if (!checked.matches(emptyOf(type), vm)) throw new Fault(site);
    outputIndex.set(label, o);
    out.push(Object.freeze({ name: label, type, checked, operand: link }));
  }

  return {
    state: Object.freeze({
      bytes: owned,
      pin: knownPin ?? hashOnce(owned, meter),
      parameters: Object.freeze(parameters),
      slots: Object.freeze(slotDecls),
      imports: Object.freeze(importDecls),
      instructions: Object.freeze(checked),
      outputs: Object.freeze(out),
      parameterIndex,
      slotIndex,
      outputIndex,
      valueParameters: Object.freeze(valueParameters),
    }),
    targets,
  };
}

/** The program pin: SHA-256 of exactly the accepted octets, once. */
function hashOnce(bytes: Uint8Array, meter: ProgramWork): Uint8Array {
  Work.hash(ProgramWork.budget(meter), bytes.length);
  return sha256(bytes);
}

// ---------------------------------------------------------------------------------------------
// Resolving a root pin against a supplied table (11 §6, 09 §4 phases 1 and 2)

/** One reached pin: no resolution, or the single matching item, framed once and decoded once. */
interface Resolved {
  readonly pin: Uint8Array;
  readonly status: "missing" | "nonunique" | "mismatched" | "matching";
  readonly bytes: Uint8Array | null;
  /** Decoded after framing in the first pass. */
  tree: ReturnType<typeof decodeTree> | null;
  /** The child interface octets, extracted once on the first edge that compares it, or null when it has none. */
  iface: readonly Uint8Array[] | null | undefined;
  /** The checked body index, or -1 before its first structural visit. */
  body: number;
  active: boolean;
}

class EncodingFault {}

/** Own entries of a host array, each read once. A hole or inherited entry throws TypeError. */
function hostArray(array: unknown, what: string): { readonly n: number; readonly get: (i: number) => unknown } {
  if (!Array.isArray(array)) throw new TypeError(`${what} must be an array`);
  const n = arrayLength(array);
  return {
    n,
    get(i: number) {
      if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
      return array[i];
    },
  };
}

/**
 * Resolve a root pin against a supplied table, then check the closure. `lookup` is called once
 * per reached pin, on a fresh copy of the pin, and returns the candidate views for that pin. Only
 * tests supply `pinOf` for a symbolic experiment: it replaces SHA-256 when matching candidates,
 * and such a resolution never returns a graph.
 */
function resolve(
  rootPin: unknown,
  lookup: unknown,
  meter: unknown,
  limits: ProgramLimits,
  pinOf: ((bytes: Uint8Array) => Uint8Array) | null,
): ResolveProgramResult | { readonly ok: true; readonly graph: null } {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  if (!isUint8Array(rootPin) || Reflect.get(Uint8Array.prototype, "length", rootPin) !== 32) throw new TypeError("the root pin is a 32-octet Uint8Array");
  if (typeof lookup !== "function") throw new TypeError("the table is a lookup function");
  // Snapshot the root pin before any callback.
  const root = new Uint8Array(new Uint8Array(Reflect.get(Uint8Array.prototype, "buffer", rootPin), Reflect.get(Uint8Array.prototype, "byteOffset", rootPin), 32));
  ProgramWork.resolution(meter);
  const work = ProgramWork.budget(meter);
  const table = new Map<string, Resolved>();
  let views = 0;
  let supplied = 0;
  let framedItems = 0;
  const key = (pin: Uint8Array) => Buffer.from(pin.buffer, pin.byteOffset, 32).toString("latin1");

  /** One lookup per distinct pin, missing ones included. Counts before entries, extents before copies. */
  const fetch = (pin: Uint8Array): Resolved => {
    const k = key(pin);
    const known = table.get(k);
    if (known !== undefined) return known;
    if (table.size >= limits.lookups) throw new ExecutionLimit(`a resolution exceeds ${limits.lookups} pin lookups`);
    ProgramWork.lookup(meter);
    const answer: unknown = Reflect.apply(lookup as (pin: Uint8Array) => unknown, undefined, [pin.slice()]);
    const entries = hostArray(answer, "a lookup answer");
    if (entries.n > limits.views - views) throw new ExecutionLimit(`a resolution exceeds ${limits.views} candidate views`);
    views += entries.n;
    const copies: Uint8Array[] = [];
    for (let i = 0; i < entries.n; i += 1) {
      const view = entries.get(i);
      if (!isUint8Array(view)) throw new TypeError("a candidate is a Uint8Array");
      const length: number = Reflect.get(Uint8Array.prototype, "length", view);
      if (length > limits.supplied - supplied) throw new ExecutionLimit(`a resolution exceeds ${limits.supplied} supplied octets`);
      supplied += length;
      const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", view);
      const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", view);
      copies.push(new Uint8Array(new Uint8Array(buffer, offset, length)));
      Work.copy(work, length);
      ProgramWork.view(meter, length);
    }
    // Collapse equal copies; any unequal pair leaves the pin nonunique. Never pick a winner.
    let status: Resolved["status"] = copies.length === 0 ? "missing" : "matching";
    for (let i = 1; i < copies.length && status === "matching"; i += 1) {
      const a = copies[0]!;
      const b = copies[i]!;
      if (a.length !== b.length || compareBytes(a, b, work) !== 0) status = "nonunique";
    }
    if (status === "matching") {
      const bytes = copies[0]!;
      let digest: Uint8Array;
      if (pinOf === null) {
        Work.hash(work, bytes.length);
        digest = sha256(bytes);
      } else {
        digest = pinOf(bytes.slice());
      }
      if (digest.length !== 32 || compareBytes(digest, pin, work) !== 0) status = "mismatched";
    }
    const entry: Resolved = {
      pin, status, bytes: status === "matching" ? copies[0]! : null,
      tree: null, iface: undefined, body: -1, active: false,
    };
    table.set(k, entry);
    return entry;
  };

  // Pass 1: frame every uniquely matching reachable item, finding imports structurally, then
  // judge each profile. Descend only through supported prefixes, each pin once, in import order.
  let profileSite: Site | null = null;
  const visited = new Set<string>();
  const trail: number[] = [];
  const visit = (pin: Uint8Array): void => {
    const entry = fetch(pin);
    if (entry.status !== "matching") return;
    const bytes = entry.bytes!;
    if (bytes.length > limits.octets) throw new ExecutionLimit(`a program exceeds ${limits.octets} octets`);
    const before = Work.itemCount(work);
    const ok = framed(bytes, work);
    const items = Work.itemCount(work) - before;
    if (!ok) throw new EncodingFault();
    if (items > limits.items) throw new ExecutionLimit(`a program exceeds ${limits.items} framed items`);
    if (items > limits.framed - framedItems) throw new ExecutionLimit(`a resolution exceeds ${limits.framed} framed items`);
    framedItems += items;
    ProgramWork.framedBody(meter);
    const tree = decodeTree(bytes);
    ProgramWork.syntax(meter, tree.items);
    const top = tree.root;
    if (!Array.isArray(top) || top.length === 0 || top[0] !== DOMAIN) throw new EncodingFault();
    entry.tree = tree;
    if (top.length < 3 || top[1] !== GENERATION || top[2] !== PROFILE) {
      if (profileSite === null) profileSite = Object.freeze(trail.map((i) => Object.freeze(["imports", i] as const)));
      return;
    }
    const section: unknown = top[5];
    if (!Array.isArray(section)) return;
    for (let i = 0; i < section.length; i += 1) {
      const e: unknown = section[i];
      // Only the second item of an entry array can supply a pin, whatever the rest of the entry.
      if (!Array.isArray(e) || e.length < 2 || !isPin(e[1])) continue;
      const k = key(e[1]);
      if (visited.has(k)) continue;
      visited.add(k);
      trail.push(i);
      visit(e[1].slice());
      trail.pop();
    }
  };
  try {
    visited.add(key(root));
    visit(root);
  } catch (error) {
    if (error instanceof EncodingFault) {
      ProgramWork.resolutionRefusal(meter);
      return { ok: false, reason: "invalid-encoding" };
    }
    throw error;
  }
  if (profileSite !== null) {
    ProgramWork.resolutionRefusal(meter);
    return { ok: false, reason: "unsupported", site: profileSite };
  }

  // Pass 2: structure in declaration order, each body once at its first visit, each edge compared.
  // A body takes its position when first visited, so the root is 0.
  const bodies: (Body | null)[] = [];
  const checkBody = (entry: Resolved): void => {
    entry.active = true;
    entry.body = bodies.length;
    bodies.push(null);
    const tree = entry.tree!;
    const resolvedChildren: Resolved[] = [];
    const hook: ImportHook = {
      resolve(k, decl) {
        const child = fetch(decl.pin);
        ProgramWork.importEdge(meter);
        if (child.status !== "matching") throw new Fault(at("imports", k));
        const actual = childInterface(child, work);
        if (actual === null) throw new Fault(at("imports", k));
        const parentBytes = entry.bytes!;
        for (let s = 0; s < 3; s += 1) {
          const [a, b] = decl.iface.spans[s]!;
          const x = actual[s]!;
          // Lengths before octets.
          if (b - a !== x.length || compareBytes(parentBytes.subarray(a, b), x, work) !== 0) throw new Fault(at("imports", k));
        }
        resolvedChildren.push(child);
        return resolvedChildren.length - 1;
      },
      descend(k, target) {
        const child = resolvedChildren[target]!;
        // An import naming a program on the active path closes a cycle there.
        if (child.active) throw new Fault(at("imports", k));
        // A body checked earlier is not checked again, nor its subgraph expanded.
        if (child.body >= 0) return;
        try {
          checkBody(child);
        } catch (error) {
          if (error instanceof Fault) throw new Fault(prefixed("imports", k, error.site));
          throw error;
        }
      },
    };
    ProgramWork.bodyChecked(meter);
    const { state, targets } = checkTree(tree.root as unknown[], entry.bytes!, tree.spans, entry.pin, meter, limits, hook);
    entry.active = false;
    const plan = constructPlan(state);
    bodies[entry.body] = { plan, state, targets: Object.freeze(targets.map((t) => resolvedChildren[t]!.body)) };
  };
  try {
    const top = fetch(root);
    if (top.status !== "matching") throw new Fault(ROOT);
    checkBody(top);
  } catch (error) {
    if (error instanceof Fault) {
      ProgramWork.resolutionRefusal(meter);
      return { ok: false, reason: "invalid-program", site: error.site };
    }
    throw error;
  }
  if (pinOf !== null) return { ok: true, graph: null };
  const sealedBodies = bodies.map((b) => Object.freeze(b!));
  ProgramWork.resolved(meter, sealedBodies.length);
  return { ok: true, graph: constructGraph(Object.freeze({ bodies: Object.freeze(sealedBodies) })) };
}

/**
 * The actual interface of a child, extracted once per body: its parameter and slot sections and
 * the [name, type] of each output, or null when a section is not an array or an entry lacks the
 * exact form of 11 §1. Resolve names only after the interface matches.
 */
function childInterface(entry: Resolved, work: Work): readonly Uint8Array[] | null {
  if (entry.iface !== undefined) return entry.iface;
  const { root, spans } = entry.tree!;
  const bytes = entry.bytes!;
  const top = root as unknown[];
  const none = (): null => {
    entry.iface = null;
    return null;
  };
  if (top.length < 8) return none();
  const [ps, ss, os] = [top[3], top[4], top[7]];
  if (!Array.isArray(ps) || !Array.isArray(ss) || !Array.isArray(os)) return none();
  for (const e of ps) if (!Array.isArray(e) || e.length !== 3) return none();
  for (const e of ss) if (!Array.isArray(e) || e.length !== 2) return none();
  for (const e of os) {
    if (!Array.isArray(e) || e.length !== 3) return none();
    const operand: unknown = e[2];
    if (!Array.isArray(operand) || (operand.length !== 1 && operand.length !== 2) || !operand.every(isName)) return none();
  }
  const section = (x: object) => {
    const [a, b] = spans.get(x)!;
    return bytes.subarray(a, b);
  };
  // Each port is [name, type]: a two-item array header and the first two items of the output.
  const parts: Uint8Array[] = [];
  let length = 0;
  const head = arrayHead(os.length);
  parts.push(head);
  length += head.length;
  for (const e of os) {
    const [a] = spans.get(e as object)!;
    const first = a + 1; // a three-item array has a one-octet header
    const end = itemEnd(bytes, itemEnd(bytes, first)!)!;
    parts.push(Uint8Array.of(0x82), bytes.subarray(first, end));
    length += 1 + end - first;
  }
  const ports = new Uint8Array(length);
  let o = 0;
  for (const p of parts) {
    ports.set(p, o);
    o += p.length;
  }
  Work.copy(work, length);
  entry.iface = Object.freeze([section(ps), section(ss), ports]);
  return entry.iface;
}

/** The canonical head of a definite array of n items (02 §1). */
function arrayHead(n: number): Uint8Array {
  if (n < 24) return Uint8Array.of(0x80 | n);
  if (n < 0x100) return Uint8Array.of(0x98, n);
  if (n < 0x10000) return Uint8Array.of(0x99, n >> 8, n & 0xff);
  return Uint8Array.of(0x9a, n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
}

export function resolveProgramWith(rootPin: unknown, lookup: unknown, meter: unknown, limits: ProgramLimits): ResolveProgramResult {
  const r = resolve(rootPin, lookup, meter, limits, null);
  if (r.ok && r.graph === null) throw new Error("a nonsymbolic resolution returns its graph");
  return r as ResolveProgramResult;
}

/**
 * A resolution experiment of the tests only: `pinOf` stands in for SHA-256 when matching, so
 * symbolic pins can form an import cycle. It returns the outcome and never a graph.
 */
export function resolveSymbolic(
  rootPin: unknown,
  lookup: unknown,
  pinOf: (bytes: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): { readonly ok: true } | { readonly ok: false; readonly reason: "invalid-encoding" } | { readonly ok: false; readonly reason: "unsupported" | "invalid-program"; readonly site: Site } {
  if (typeof pinOf !== "function") throw new TypeError("a symbolic resolution needs a pin function");
  const r = resolve(rootPin, lookup, meter, PROGRAM_LIMITS, pinOf);
  return r.ok ? { ok: true } : r;
}

// ---------------------------------------------------------------------------------------------
// Running

function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

/** Own entries of a host array, each read once. A hole or inherited entry throws TypeError. */
function* ownEntries(array: unknown, limit: number, what: string): Generator<unknown> {
  if (!Array.isArray(array)) throw new TypeError(`${what} must be an array`);
  const n = arrayLength(array);
  if (n > limit) throw new ExecutionLimit(`${what} exceeds ${limit} entries`);
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
    yield array[i];
  }
}

/** A union: a nonempty array of zero-based table positions or further unions. [i] is a singleton. */
export type Union = readonly (number | Union)[];
/** One named root assignment: a root slot name and its ordered union. */
export type Assignment = readonly [slot: string, union: Union];

/** The root binding of one run: the old shorthand of one flattened slot, or a table and named assignments. */
type Binding =
  | { readonly kind: "columns"; readonly columns: unknown }
  | { readonly kind: "table"; readonly table: unknown; readonly assignments: unknown }
  | {
    readonly kind: "context";
    readonly table: unknown;
    readonly assignments: unknown;
    readonly restrictions: unknown;
    readonly decide: unknown;
    /** An observed run (docs/alg2/4-1-observed-outputs.md): the candidate designations and the level, unread. */
    readonly observe: { readonly candidates: unknown; readonly level: unknown } | null;
    /**
     * An authorized root (docs/alg2/4-7-root.md): bind once and stop before execution. Present only
     * with observe. Its level may be any of the four requested levels.
     */
    readonly root?: RootHook;
  };

/** The requested level of an authorized root (13 §1). */
export type RootLevel = "answer" | "candidates" | "basis" | "replay";

/**
 * The bound question of one successful binding (docs/alg2/4-7-root.md), handed to the root hook
 * from the very snapshot the binding walk checked. Everything is owned and frozen or private to
 * this module and the hook; the hook copies what it emits and retains nothing.
 */
export interface BoundRoot {
  /** An independent copy of the root pin. */
  readonly pin: Uint8Array;
  /** One checked argument per root parameter, in parameter order. */
  readonly args: readonly Value[];
  /** The selected and designated root output ordinals, each strictly increasing. */
  readonly outputs: readonly number[];
  readonly candidates: readonly number[];
  readonly level: RootLevel;
  readonly at: bigint | null;
  /** The owned metadata of every table column; positions below index it. */
  readonly columns: readonly { readonly name: string; readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array }; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions, in declaration order. */
  readonly slots: readonly (readonly number[])[];
  /**
   * Each changed binding in lexicographic call path order, proper prefix first, then child slot
   * order: the call path, the child slot and each retained member [parent, column, narrowed].
   */
  readonly changed: readonly {
    readonly path: readonly number[];
    readonly slot: number;
    readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  }[];
}

/** The root entry's additions to one execution decision and the point where it stops. */
export interface RootHook {
  readonly batch: boolean;
  /** The selected publications in path order: exact bigint ordinals and lowercase hex Refs, deeply frozen. */
  readonly publications: readonly { readonly path: readonly bigint[]; readonly ref: string }[];
  /** Called once, after the last binding decision, with the snapshot that binding checked. */
  readonly emit: (bound: BoundRoot) => unknown;
}

/**
 * The recording side of one authorized execution (docs/alg2/4-8-calls.md). enter is called once
 * per demanded call, in execution order, after all its arguments are produced and charged and
 * before the child's first instruction, even for a child with no instructions. It receives the
 * caller's and the child's instance numbers, the call instruction's ordinal in the caller, the
 * child's full call path (frozen, shared) and the actual arguments in child parameter order
 * (borrowed checked Values). It may throw ExecutionLimit; the child then never runs.
 */
export interface CallHook {
  readonly enter: (caller: number, instruction: number, child: number, path: readonly number[], args: readonly Value[]) => void;
}

/** A context run's clock: null for history, a bigint effective time for validity, or explicitly missing. */
export type Clock = bigint | null | "missing";

/** A retained member: [i] keeps immediate parent position i; [i, j] narrows it to table column j. */
export type Retained = readonly [parent: number] | readonly [parent: number, column: number];

/**
 * One host restriction: a path of call instruction ordinals from the root, a child slot ordinal
 * and its retained list. A fourth item reports an attempted time override (null for history or a
 * bigint effective time). It is refused at the child slot and never applied.
 */
export type Restriction =
  | readonly [path: readonly number[], slot: number, retained: readonly Retained[]]
  | readonly [path: readonly number[], slot: number, retained: readonly Retained[], override: bigint | null];

/**
 * One decision asked of the trusted caller, deeply frozen. Path is the call path of the current
 * program and ordinal its local declaration ordinal. A slot decision names the effective table
 * columns in slot order and, for a changed slot, the immediate parent position of each; parents
 * is null for a root slot and for an unchanged child slot, where position i derives from i.
 * A key decision names the read's effective local slot and its columns. A correction decision
 * (docs/alg2/3-46-handoff.md) covers the whole recursive key flow, combination and reuse of one
 * correct instruction: S, H and P in that order, each with its local slot and effective columns.
 */
export type Decision =
  | {
    readonly kind: "execution"; readonly path: readonly number[]; readonly pin: string; readonly selection: readonly string[];
    /** An observed run only (docs/alg2/4-1-observed-outputs.md): the requested level and the candidate list in caller order. */
    readonly level?: RootLevel; readonly candidates?: readonly string[];
    /**
     * An authorized root only (docs/alg2/4-7-root.md): the batch permission and every selected
     * publication in path order, each import path as bigint ordinals and its Ref as lowercase hex.
     */
    readonly batch?: boolean; readonly publications?: readonly { readonly path: readonly bigint[]; readonly ref: string }[];
    /** An authorized execution that records its entered calls only (docs/alg2/4-8-calls.md): always true there. */
    readonly recordCalls?: boolean;
  }
  | {
    readonly kind: "slot"; readonly path: readonly number[]; readonly ordinal: number;
    readonly columns: readonly number[]; readonly parents: readonly number[] | null;
  }
  | { readonly kind: "argument"; readonly path: readonly number[]; readonly ordinal: number }
  | {
    /**
     * A strict read ("key") or a probe ("probe", docs/alg2/3-64-ready.md): the same fields in the same
     * order, its effective local slot and ordered columns.
     */
    readonly kind: "key" | "probe"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  }
  | {
    readonly kind: "correction"; readonly path: readonly number[]; readonly ordinal: number;
    /** S, H and P in that order, all three even when they coincide: each local slot and its effective columns. */
    readonly slots: readonly { readonly slot: number; readonly columns: readonly number[] }[];
  }
  | {
    /**
     * A discover instruction (docs/alg2/3-62-echoes.md): the whole recursive flow of keys,
     * combination and reuse of one discovery. Its effective slot S and its ordered columns; the mode
     * is fixed by the pinned program.
     */
    readonly kind: "discovery"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  }
  | {
    /**
     * A whole-and-parts discover instruction (docs/alg2/3-63-inside.md): the recursive flow of
     * pointers reads, disclosed positions and incoming keys of one discovery to every component of
     * its effective slot S. A separate kind, so that a policy granting whole discovery alone does
     * not grant this flow. Its effective slot S and its ordered columns.
     */
    readonly kind: "parts"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  };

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

/** Any of the four requested levels of an authorized root (13 §1); anything else throws TypeError. */
function rootLevel(level: unknown): RootLevel {
  if (level === "answer" || level === "candidates" || level === "basis" || level === "replay") return level;
  throw new TypeError("a level is \"answer\", \"candidates\", \"basis\" or \"replay\"");
}

/** A Basis production (docs/alg2/4-10-produce-basis.md) accepts only "basis" and "replay"; anything else throws TypeError. */
function basisLevel(level: unknown): RootLevel {
  if (level === "basis" || level === "replay") return level;
  throw new TypeError("a Basis is produced for a \"basis\" or \"replay\" request");
}

/** A retained Replay (docs/alg2/4-17-retain-replay.md) accepts only "replay"; anything else throws TypeError. */
function replayLevel(level: unknown): RootLevel {
  if (level === "replay") return level;
  throw new TypeError("a Replay is retained for a \"replay\" request only");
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

/**
 * The flattened binding of one local slot of an instance: the caller slot ordinal it was mapped
 * from (-1 at the root), the root slot it derives from and its global column positions in slot
 * order. A mapping passes the caller's frozen column list itself, never a copy.
 */
interface SlotBinding {
  readonly caller: number;
  readonly root: number;
  readonly columns: readonly number[];
  /**
   * The immediate parent position of each component of a slot changed by a restriction, one link
   * per retained member; null for a root slot and for an unchanged slot, where position i is i.
   */
  readonly parents: readonly number[] | null;
  /** The host position of the restriction that changed this slot, or -1. */
  readonly restriction: number;
}

/** One snapshotted root assignment: its name and, unless invalid, its flattened columns. */
interface Assigned {
  readonly name: string;
  readonly invalid: boolean;
  readonly columns: readonly number[];
}

/**
 * Snapshot and shape-check every assignment before any binding fault is decided. Each length
 * and own entry is read once per appearance; a shared subarray is walked again at each appearance.
 * Counts are bounded before entries are read: the assignments, then each array's raw members
 * against the run total, then its depth. A union keeps the first occurrence of each column within
 * its own slot, walking left to right depth first, and still visits every branch. An active cycle
 * (an array on its own path, found at the back edge without descending), an empty array at any
 * depth or a safe integer outside the table marks the assignment invalid. A malformed shape,
 * a hole, an inherited entry or a leaf other than a safe integer throws TypeError. Negative zero
 * is position 0.
 */
function snapshotAssignments(assignments: unknown, width: number, meter: ProgramWork, limits: ProgramLimits): Assigned[] {
  if (!Array.isArray(assignments)) throw new TypeError("the assignments must be an array");
  const n = arrayLength(assignments);
  if (n > limits.assignments) throw new ExecutionLimit(`a run exceeds ${limits.assignments} root assignments`);
  let members = 0;
  const out: Assigned[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(assignments, i)) throw new TypeError("the assignments have a missing entry");
    const entry: unknown = assignments[i];
    ProgramWork.assignment(meter);
    if (!Array.isArray(entry) || arrayLength(entry) !== 2) throw new TypeError("an assignment is a [slot, union] pair");
    if (!Object.hasOwn(entry, 0)) throw new TypeError("an assignment is missing its slot name");
    const name: unknown = entry[0];
    if (!Object.hasOwn(entry, 1)) throw new TypeError("an assignment is missing its union");
    const union: unknown = entry[1];
    if (typeof name !== "string") throw new TypeError("an assignment names its slot by Text");
    if (!Array.isArray(union)) throw new TypeError("a union is an array");
    let invalid = false;
    const seen = new Set<number>();
    const flat: number[] = [];
    const active = new Set<object>();
    const walk = (array: readonly unknown[], level: number): void => {
      if (level > limits.depth) throw new ExecutionLimit(`a union exceeds ${limits.depth} levels`);
      const length = arrayLength(array);
      if (length > limits.members - members) throw new ExecutionLimit(`a run exceeds ${limits.members} union members`);
      members += length;
      ProgramWork.members(meter, length);
      if (length === 0) invalid = true;
      active.add(array);
      for (let j = 0; j < length; j += 1) {
        if (!Object.hasOwn(array, j)) throw new TypeError("a union has a missing entry");
        const x: unknown = array[j];
        if (Array.isArray(x)) {
          // A back edge closes an active cycle: no descent. A completed subtree can recur.
          if (active.has(x)) invalid = true;
          else walk(x, level + 1);
        } else if (typeof x === "number" && Number.isSafeInteger(x)) {
          const c = x === 0 ? 0 : x;
          if (c < 0 || c >= width) invalid = true;
          else if (!seen.has(c)) {
            seen.add(c);
            flat.push(c);
          }
        } else {
          throw new TypeError("a union member is a safe integer position or a union");
        }
      }
      active.delete(array);
    };
    walk(union, 1);
    ProgramWork.flattened(meter, flat.length);
    out.push({ name, invalid, columns: Object.freeze(flat) });
  }
  return out;
}

/** A column's trust pair, owned copies. */
interface Trust {
  readonly authority: Uint8Array;
  readonly choice: Uint8Array;
}

/** One column of a context table, its metadata read once and owned before binding. */
interface ContextColumn {
  readonly name: string;
  readonly generation: number;
  readonly profile: string;
  readonly trust: Trust;
  readonly prefix: ColumnPrefix;
}

/** One snapshotted restriction: its host position, call path, child slot, retained members and any override. */
interface Restricted {
  readonly index: number;
  readonly path: readonly number[];
  readonly slot: number;
  /** [i, j, true] narrows parent position i to table column j; [i, 0, false] keeps i. */
  readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  readonly override: boolean;
}

/** A safe integer position read from the host; negative zero is 0. Anything else throws TypeError. */
function safePosition(x: unknown, what: string): number {
  if (typeof x !== "number" || !Number.isSafeInteger(x)) throw new TypeError(`${what} must be a safe integer`);
  return x === 0 ? 0 : x;
}

/** The own entries of a host array of a known, already bounded length, each read once. */
function ownList(array: readonly unknown[], n: number, what: string): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
    out.push(array[i]);
  }
  return out;
}

/**
 * Snapshot and shape-check every restriction (docs/alg2/3-43-restrictions.md, "One supplied
 * context"). The entry count is bounded before any entry is read, each path's length against the
 * run's call ordinals before its entries, and each retained list's length against the run's
 * retained members before its entries. Each length and own entry is read once. Malformed shapes,
 * holes, inherited entries and positions other than safe integers throw TypeError.
 */
function snapshotRestrictions(input: unknown, meter: ProgramWork, limits: ProgramLimits): Restricted[] {
  if (!Array.isArray(input)) throw new TypeError("the restrictions must be an array");
  const n = arrayLength(input);
  if (n > limits.restrictions) throw new ExecutionLimit(`a run exceeds ${limits.restrictions} restrictions`);
  let ordinals = 0;
  let members = 0;
  const out: Restricted[] = [];
  for (let r = 0; r < n; r += 1) {
    if (!Object.hasOwn(input, r)) throw new TypeError("the restrictions have a missing entry");
    const entry: unknown = input[r];
    ProgramWork.restriction(meter);
    if (!Array.isArray(entry)) throw new TypeError("a restriction is a [path, slot, retained] array");
    const length = arrayLength(entry);
    if (length !== 3 && length !== 4) throw new TypeError("a restriction has three items and an optional override");
    const [path, slot, retained, override] = ownList(entry, length, "a restriction");
    if (!Array.isArray(path)) throw new TypeError("a restriction path is an array of call ordinals");
    const p = arrayLength(path);
    if (p > limits.pathOrdinals - ordinals) throw new ExecutionLimit(`a run exceeds ${limits.pathOrdinals} path ordinals`);
    ordinals += p;
    ProgramWork.pathOrdinals(meter, p);
    const steps = ownList(path, p, "a restriction path").map((k) => safePosition(k, "a call ordinal"));
    const child = safePosition(slot, "a slot ordinal");
    if (!Array.isArray(retained)) throw new TypeError("a retained list is an array");
    const m = arrayLength(retained);
    if (m > limits.retained - members) throw new ExecutionLimit(`a run exceeds ${limits.retained} retained members`);
    members += m;
    ProgramWork.retainedMembers(meter, m);
    const kept = ownList(retained, m, "a retained list").map((x) => {
      if (!Array.isArray(x)) throw new TypeError("a retained member is [i] or [i, j]");
      const w = arrayLength(x);
      if (w !== 1 && w !== 2) throw new TypeError("a retained member is [i] or [i, j]");
      const items = ownList(x, w, "a retained member");
      const i = safePosition(items[0], "a parent position");
      const j = w === 2 ? safePosition(items[1], "a table position") : 0;
      return Object.freeze([i, j, w === 2] as const);
    });
    if (length === 4 && override !== null && typeof override !== "bigint") throw new TypeError("an override is null or a bigint Time");
    out.push(Object.freeze({ index: r, path: Object.freeze(steps), slot: child, retained: Object.freeze(kept), override: length === 4 }));
  }
  return out;
}

const isWellFormed = String.prototype.isWellFormed;

/**
 * Read every column of a context table once, in table order, before binding: the own entry, the
 * name, the generation, the profile, the trust pair (charge and copy each field
 * before reading the next), then the coordinates and cutoffs
 * through the 3.24 prefix check under one prefix budget. The names must be distinct. The kept
 * objects supply the routes after binding; the table is never read again.
 */
function snapshotContextColumns(
  columns: readonly unknown[], width: number, clock: bigint | null, meter: ProgramWork, limits: ProgramLimits, requests: RequestWork,
): { readonly columns: readonly ContextColumn[]; readonly objects: readonly object[] } {
  const sw = DemandsWork.sequenceMeter(ProgramWork.demandMeter(meter));
  const work = ProgramWork.budget(meter);
  const budget = new PrefixBudget();
  let trust = 0;
  // The choice getter may overwrite or resize the authority view. Own each field immediately.
  const trustBytes = (x: unknown, field: "authority" | "choice"): Uint8Array => {
    if (!isUint8Array(x)) throw new TypeError(`a trust ${field} is a Uint8Array`);
    const n: number = Reflect.get(Uint8Array.prototype, "length", x);
    if (n === 0) throw new TypeError(`a trust ${field} is nonempty`);
    // Even the shortest choice needs one more octet.
    if (n + (field === "authority" ? 1 : 0) > limits.trustOctets - trust) {
      throw new ExecutionLimit(`a table exceeds ${limits.trustOctets} trust octets`);
    }
    trust += n;
    ProgramWork.trustOctets(meter, n);
    Work.copy(work, n);
    const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
    const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
    return new Uint8Array(new Uint8Array(buffer, offset, n));
  };
  const out: ContextColumn[] = [];
  const objects: object[] = [];
  for (let j = 0; j < width; j += 1) {
    if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
    const raw: unknown = columns[j];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each column must be an object");
    const column = raw as Record<string, unknown>;
    const name: unknown = column.name;
    if (typeof name !== "string" || !isWellFormed.call(name)) throw new TypeError("a column name must be well-formed Text");
    const generation: unknown = column.generation;
    if (typeof generation !== "number" || !Number.isSafeInteger(generation)) throw new TypeError("a column generation is a safe integer");
    const profile: unknown = column.profile;
    if (typeof profile !== "string") throw new TypeError("a column profile is Text");
    const pair: unknown = column.trust;
    if (typeof pair !== "object" || pair === null) throw new TypeError("a column trust is an object with authority and choice");
    const fields = pair as Record<string, unknown>;
    const authority = trustBytes(fields.authority, "authority");
    const choice = trustBytes(fields.choice, "choice");
    const owned = Object.freeze({ authority, choice });
    const cutoffsBefore = budget.cutoffs;
    const prefix = makePrefix(column, clock, budget, requests);
    SequenceWork.column(sw, budget.cutoffs - cutoffsBefore, prefixOctets(prefix));
    out.push(Object.freeze({ name, generation, profile, trust: owned, prefix }));
    objects.push(raw);
  }
  distinctNames(out.map((x) => x.name));
  return { columns: Object.freeze(out), objects: Object.freeze(objects) };
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** One declared call instance: one record per declared path, the root at 0, in preorder. */
interface DeclaredState {
  readonly body: number;
  readonly plan: ProgramPlan;
  readonly state: PlanState;
  /** The parent record and its call instruction, or -1 at the root. */
  readonly parent: number;
  readonly call: number;
  readonly path: readonly number[];
  /** The child record of each call instruction, or -1. Private: never handed out. */
  readonly children: Int32Array;
  /** The effective binding of each local slot. */
  readonly slots: readonly SlotBinding[];
  /** The executed instance, or -1 for a skipped call. */
  readonly executed: number;
}

/** The binding context of a successful context run, for inspection. */
interface ContextState {
  readonly declared: readonly DeclaredState[];
  /** The declared record of each executed instance. */
  readonly records: readonly number[];
  readonly decisions: readonly Decision[];
  readonly columns: readonly ContextColumn[];
  readonly restrictions: readonly Restricted[];
  /** The declared record each restriction addresses. */
  readonly targets: readonly number[];
}

/** One call instance being prepared: its body, demand marks, children, slot bindings and the origin of each relation parameter. */
interface Prepared {
  readonly body: number;
  readonly parent: number;
  readonly call: number;
  readonly path: readonly number[];
  readonly requested: readonly number[];
  readonly marked: Uint8Array;
  readonly children: number[];
  /** For each parameter: the root relation parameter it forwards unchanged, or -1. */
  readonly origins: Int32Array;
  /** For each local slot in declaration order. */
  readonly slots: readonly SlotBinding[];
  /** A context run's declared record of this instance, or -1. */
  readonly declared: number;
}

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

const copyLink = (l: Link): OperandLink =>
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
  readonly slots: { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly outputs: { readonly name: string; readonly type: ValueType }[];
}

/** The ordered interface: parameters, slots and output labels with their types. Fresh copies. */
export function programInterface(plan: Plan): ProgramInterface {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: s.slots.map((x) => ({ name: x.name, mode: x.mode })),
    outputs: s.outputs.map((o) => ({ name: o.name, type: copyType(o.type) })),
  };
}

/** Number of imports, separate to preserve the original programCounts result. */
export function programImportCount(plan: Plan): number {
  return openPlan(plan).imports.length;
}

/** Counts for parameters, slots, instructions and outputs. */
export function programCounts(plan: Plan): { parameters: number; slots: number; instructions: number; outputs: number } {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.length, slots: s.slots.length,
    instructions: s.instructions.length, outputs: s.outputs.length,
  };
}

export interface ImportFields {
  readonly name: string;
  /** A fresh copy of the pinned 32 octets. */
  readonly pin: Uint8Array;
  /** The expected interface written into the import. */
  readonly parameters: { readonly name: string; readonly kind: ParameterKind; readonly type: ValueType }[];
  readonly slots: { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly ports: { readonly name: string; readonly type: ValueType }[];
}

/** One import by declaration position, with its expected interface. Fresh copies. */
export function programImport(plan: Plan, k: number): ImportFields {
  const s = openPlan(plan);
  const d = s.imports[position(k, s.imports.length, "an import")]!;
  return {
    name: d.name,
    pin: d.pin.slice(),
    parameters: d.iface.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: d.iface.slots.map((x) => ({ name: x.name, mode: x.mode })),
    ports: d.iface.ports.map((p) => ({ name: p.name, type: copyType(p.type) })),
  };
}

export interface CallFieldsView {
  /** The import's declaration position. */
  readonly import: number;
  /** In the imported parameter order: a relation operand, or a value expression's span at [2,i,2]. */
  readonly arguments: { readonly name: string; readonly kind: ParameterKind; readonly operand: OperandLink | null; readonly expression: ExpressionSpan | null; readonly parameters: number[] }[];
  /** [child slot, caller slot] names in the child's slot declaration order. */
  readonly sources: [string, string][];
  /** The caller slot ordinal of each mapping, in the same order. */
  readonly callers: number[];
  /** The selected labels in port order and their exact types. */
  readonly labels: string[];
  readonly results: ValueType[];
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
  /** Relation operands in operand order; a self match lists the same operand twice; a call its relation arguments. */
  readonly operands: OperandLink[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: number[];
  /** The exact result type of its rows, or of a call's first selected label. */
  readonly result: ValueType;
  /** Each expression's array path from the operation item and its octets in the program bytes. */
  readonly expressions: ExpressionSpan[];
  /** Expression occurrences checked. */
  readonly checked: number;
  /** A call's import, arguments, sources and selection, otherwise null. */
  readonly call: CallFieldsView | null;
  /** A summarize's reducer names in declaration order, apart from the result's field order; otherwise null. */
  readonly reducers: string[] | null;
  /** A summarize's reducer tags (count, collect, list, first, sum or mean) in the same declaration order; otherwise null. */
  readonly reducerTags: string[] | null;
  /** A summarize's written order directions per reducer in the same declaration order, null for a
   * reducer with no order, an empty array for an empty order; otherwise null. */
  readonly reducerDirections: (string[] | null)[] | null;
  /**
   * A correct instruction (docs/alg2/3-46-handoff.md): the checked rule (immutable, reusable across
   * bindings), the local slot ordinals and names of S, H and P, and the three ports with their exact
   * types. Its operands are D then roles; its parameters are the value parameters the rule reads. Otherwise null.
   */
  readonly correct: CorrectFieldsView | null;
  /** A discover instruction (docs/alg2/3-62-echoes.md): the local slot ordinal and name of S and the mode. Its operands are K then roles. Otherwise null. */
  readonly discover: { readonly slot: number; readonly name: string; readonly mode: DiscoverMode } | null;
}

export interface CorrectFieldsView {
  readonly rule: CheckedRule;
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly names: { readonly S: string; readonly H: string; readonly P: string };
  readonly labels: string[];
  readonly results: ValueType[];
}

/** One instruction by declaration position. */
export function programInstruction(plan: Plan, instruction: number): InstructionFields {
  const s = openPlan(plan);
  const ins = s.instructions[position(instruction, s.instructions.length, "an instruction")]!;
  const c = ins.call;
  return {
    name: ins.name,
    operation: ins.operation,
    index: ins.index,
    mode: ins.mode,
    slot: ins.slot,
    operands: ins.operands.map(copyLink),
    parameters: ins.parameters.slice(),
    result: ins.result.inspect(),
    expressions: ins.expressions.map((e) => ({ path: e.path.slice(), start: e.start, end: e.end })),
    checked: ins.checked,
    reducers: ins.reducers === null ? null : ins.reducers.slice(),
    reducerTags: ins.reducerTags === null ? null : ins.reducerTags.slice(),
    reducerDirections: ins.checkedSummary === null ? null : ins.checkedSummary.reducerDirections(),
    discover: ins.discover === null ? null : { slot: ins.discover.S, name: s.slots[ins.discover.S]!.name, mode: ins.discover.mode },
    correct: ins.correct === null ? null : {
      rule: ins.correct.rule,
      slots: { S: ins.correct.S, H: ins.correct.H, P: ins.correct.P },
      names: { S: s.slots[ins.correct.S]!.name, H: s.slots[ins.correct.H]!.name, P: s.slots[ins.correct.P]!.name },
      labels: ins.correct.labels.slice(),
      results: ins.correct.results.map((t) => t.inspect()),
    },
    call: c === null ? null : {
      import: c.import,
      arguments: c.arguments.map((a) => ({
        name: a.name, kind: a.kind, operand: a.link === null ? null : copyLink(a.link),
        expression: a.span === null ? null : { path: a.span.path.slice(), start: a.span.start, end: a.span.end }, parameters: a.parameters.slice(),
      })),
      sources: c.sources.map((x) => [x.child, s.slots[x.caller]!.name]),
      callers: c.sources.map((x) => x.caller),
      labels: c.labels.slice(),
      results: c.results.map((t) => t.inspect()),
    },
  };
}

/** One output by declaration position: its label, type and operand. */
export function programOutput(plan: Plan, output: number): { readonly name: string; readonly type: ValueType; readonly operand: OperandLink } {
  const s = openPlan(plan);
  const o = s.outputs[position(output, s.outputs.length, "an output")]!;
  return { name: o.name, type: copyType(o.type), operand: copyLink(o.operand) };
}

// ---------------------------------------------------------------------------------------------
// The graph

const graphState = (graph: unknown): GraphState => {
  const g = openGraph(graph);
  if (g === null) throw new TypeError("expected a ProgramGraph from resolveProgram");
  return g;
};

/**
 * The exact owned bytes of every checked body in order of first visit, the root first: borrowed,
 * never copied, for the Replay sender of ./export.ts alone, which holds the key (TypeError
 * otherwise). A forged graph throws TypeError.
 */
export function graphProgramBytes(key: unknown, graph: ProgramGraph): Iterable<Uint8Array> {
  requireExportKey(key);
  const { bodies } = graphState(graph);
  function* programs() {
    for (const body of bodies) yield openPlan(body.plan).bytes;
  }
  return programs();
}

/** The number of distinct checked bodies, the root first. */
export function graphPrograms(graph: ProgramGraph): number {
  return graphState(graph).bodies.length;
}

/** One checked body by its position in order of first visit; 0 is the root. */
export function graphProgram(graph: ProgramGraph, body: number): ProgramPlan {
  const g = graphState(graph);
  return g.bodies[position(body, g.bodies.length, "a body")]!.plan;
}

/** The body an import of a body resolved to. */
export function graphImport(graph: ProgramGraph, body: number, k: number): number {
  const g = graphState(graph);
  const b = g.bodies[position(body, g.bodies.length, "a body")]!;
  return b.targets[position(k, b.targets.length, "an import")]!;
}

/**
 * The checked bodies of a resolved graph, the root first, for the Basis input check of
 * docs/alg2/4-11-basis-inputs.md only: it reads the checked declarations and import targets in
 * place and copies nothing. Any other caller throws TypeError, as does a forged graph.
 */
export function graphBodies(graph: unknown, key: unknown): readonly Body[] {
  requireInputsKey(key);
  return graphState(graph).bodies;
}
export type { Body as CheckedBody, Link as CheckedLink };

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
  /** Its zero-based step of the shared run: follow it with the sharedDiscovery accessors of ../shared.ts. */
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

const argumentKey = Symbol("call argument inspection");
/** Whether key is this module's key for prepareArgumentItems of ../value.ts. */
export function isProgramArgumentKey(key: unknown): boolean {
  return key === argumentKey;
}

/**
 * The caller's bound value of each value parameter, by name, for one call argument inspection
 * (docs/alg2/3-54-call-items.md): one Map entry per value declaration of the caller, built per
 * preparation outside the counters. A hole (an unbound sparse root parameter) gives undefined.
 */
export function boundByName(state: PlanState, values: readonly (Value | undefined)[]): (name: string) => Value | undefined {
  const byName = new Map<string, Value | undefined>();
  for (const i of state.valueParameters) byName.set(state.parameters[i]!.name, values[i]);
  return (name) => byName.get(name);
}

/**
 * The List and Set item links of value argument `argument` of call instruction `instruction` of an
 * executed instance (docs/alg2/3-54-call-items.md). Checked in order: the run, then the meter
 * (TypeError); the instance, the instruction, that it is a call and the argument's position in the
 * imported parameter sequence (RangeError); a relation argument (TypeError: it has an operand
 * link). A skipped call then gives null with no evaluation and no charge. Otherwise one evaluation
 * of the written expression at [2, argument, 2] of the call operation, in the caller, with the
 * caller's own bound value parameters and no current row (see prepareArgumentItems of ../value.ts).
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
 * every entry and use in both directions through ../shared.ts. A run without a correction or discovery throws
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
 * report relation and the entry of each local demand (direct lookups through ../shared.ts). Any
 * other step throws TypeError; a bad step RangeError.
 */
export function runProbe(run: Run, step: number): {
  readonly index: IndexName; readonly keys: Value; readonly slot: number; readonly columns: number[]; readonly names: string[];
  readonly demands: import("../demands.ts").Demands; readonly reports: import("../probe.ts").ProbeReports; readonly entries: number[];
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
function readStep(r: RunState, step: unknown): readonly [number, number] {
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

/** The inputs of one successful run that a Basis projects (docs/alg2/4-10-produce-basis.md). */
export interface BasisInputs {
  /** The demanded root parameter ordinals, strictly increasing, and the root's argument values. */
  readonly parameters: readonly number[];
  readonly args: readonly Value[];
  /** Root parameters examined and checked value dependencies visited. */
  readonly examined: number;
  /** Changed bindings at demanded calls, in call path then child slot order, and the changed bindings examined. */
  readonly restrictions: readonly {
    readonly path: readonly number[];
    readonly slot: number;
    readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  }[];
  readonly changed: number;
  /** The table column of each distinct entry by number, and its strict DemandEntry. */
  readonly entries: number;
  readonly entry: (e: number) => { readonly column: number; readonly demand: DemandEntry };
  /** The name and owned prefix of each column. */
  readonly columns: readonly { readonly name: string; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions, in declaration order. */
  readonly slots: readonly (readonly number[])[];
}

// Only the producer borrows the original relation marks and the first demand of each
// ordinary entry. A run with a correction or discovery already keeps its own shared entry index.
interface BasisCapture {
  relations: Uint8Array | null;
  readonly demands: DemandEntry[];
  /** A retained Replay: the level must be "replay" at its usual position. */
  readonly replay: boolean;
  /** A verification (docs/alg2/4-20-verify-replay.md): any original level, and the supply that replaces every route. */
  readonly verify: VerifySupply | null;
}

/**
 * The private evidence supply of one verification (docs/alg2/4-20-verify-replay.md): one frozen
 * route object per table column, set by the verifier's root hook after its checks on the very
 * snapshot that binding emitted, before any route is read. Only ./calls.ts creates one.
 */
export interface VerifySupply {
  objects: readonly object[] | null;
}

function runBasisInputs(run: ProgramRun, capture: BasisCapture): BasisInputs {
  const r = openRun(run);
  const c = r.context;
  const marks = capture.relations;
  if (c === null || marks === null) throw new Error("a Basis requires a successful observed binding");
  const top = r.instances[0]!;
  let examined = 0;
  // Add the static value dependencies to the finished 4.1 marks. No second operand walk.
  for (let k = 0; k < top.instructions.length; k += 1) {
    if (top.instructions[k] === null) continue;
    const ins = top.state.instructions[k]!;
    for (const p of ins.parameters) {
      examined += 1;
      marks[p] = 1;
    }
  }
  const parameters: number[] = [];
  for (let i = 0; i < marks.length; i += 1) {
    examined += 1;
    if (marks[i] === 1) parameters.push(i);
  }
  const restrictions: BasisInputs["restrictions"][number][] = [];
  let changed = 0;
  // Declared records are in preorder: lexicographic call path order, a proper prefix first.
  for (let d = 1; d < c.declared.length; d += 1) {
    const rec = c.declared[d]!;
    for (let j = 0; j < rec.slots.length; j += 1) {
      const b = rec.slots[j]!;
      if (b.restriction < 0) continue;
      changed += 1;
      if (rec.executed < 0) continue;
      restrictions.push(Object.freeze({ path: rec.path, slot: j, retained: c.restrictions[b.restriction]!.retained }));
    }
  }
  const shared = r.shared;
  const entries = shared === null ? r.entries.length : sharedEntries(shared);
  const entry = (e: number) => {
    if (shared !== null) {
      const f = sharedEntryFields(shared, e);
      return { column: f.column, demand: f.demand };
    }
    return { column: r.entries[e]!.column, demand: capture.demands[e]! };
  };
  return Object.freeze({
    parameters: Object.freeze(parameters), args: top.arguments, examined, restrictions: Object.freeze(restrictions), changed,
    entries, entry, columns: c.columns, slots: Object.freeze(c.declared[0]!.slots.map((x) => x.columns)),
  });
}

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
