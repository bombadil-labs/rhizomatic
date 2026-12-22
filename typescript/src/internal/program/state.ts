// The sealed plan, graph and run of a program, with the types they hold: spec/alg2/09-programs.md
// and 11-program-bytes.md. Only src/internal/ may import the open and construct functions.

import type { IndexName } from "../../request.ts";
import type { Sequence } from "../../sequence.ts";
import type { StrictRead } from "../../strict.ts";
import type {
  CheckedExpression, CheckedOperation, CheckedRule, CheckedSummary, CheckedValues, MatchMode,
  OperationRun, ParameterKind, SummaryRun, Value, ValuesRun, ValueType,
} from "../../value.ts";
import type { ProgramType } from "../value/plan.ts";
import type { Correction } from "../../correct.ts";
import type { SharedRun } from "../../shared.ts";
import type { DiscoveryState, ProbeState } from "../shared.ts";
import type { ObservationLevel } from "../observation.ts";
import type { ContextColumn, Decision, Restricted } from "./binding.ts";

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
export type Link =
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

export interface Parameter {
  readonly name: string;
  readonly kind: ParameterKind;
  readonly type: ValueType;
  readonly checked: ProgramType;
  /** A relation parameter's empty Set, the witness of its type. */
  readonly empty: Value | null;
}

export interface Port {
  readonly name: string;
  readonly type: ValueType;
  readonly checked: ProgramType;
}

/** An expected interface written into an import: its checked entries and the octet spans of its three sequences. */
export interface ExpectedInterface {
  readonly parameters: readonly Parameter[];
  readonly slots: readonly { readonly name: string; readonly mode: "indexed" | "batch" }[];
  readonly ports: readonly Port[];
  readonly spans: readonly (readonly [number, number])[];
}

export interface ImportDecl {
  readonly name: string;
  readonly pin: Uint8Array;
  readonly iface: ExpectedInterface;
}

export interface CallArgument {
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

export interface Instruction {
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

export interface Output {
  readonly checked: ProgramType;
  readonly name: string;
  readonly type: ValueType;
  readonly operand: Link;
}

export interface PlanState {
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
export let constructPlan: (state: PlanState) => ProgramPlan;
export let openPlan: (plan: unknown) => PlanState;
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
export interface Body {
  readonly plan: ProgramPlan;
  readonly state: PlanState;
  readonly targets: readonly number[];
}

export interface GraphState {
  /** Bodies in order of first visit; the root is 0. */
  readonly bodies: readonly Body[];
}

const sealedGraph = Symbol("resolved program");
export let constructGraph: (state: GraphState) => ProgramGraph;
export let openGraph: (graph: unknown) => GraphState | null;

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

export interface InstructionRun {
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

export interface InstanceState {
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

export interface RunState {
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
export interface ObservedState {
  readonly level: ObservationLevel;
  /** The selected and the designated root output ordinals, each in declaration order. */
  readonly answer: readonly number[];
  readonly candidates: readonly number[];
  /** Each designated output's local value, borrowed from the run, in the order of candidates. */
  readonly values: readonly Value[];
}

const sealedRun = Symbol("program run");
export let constructRun: (state: RunState) => ProgramRun;
export let openRun: (run: unknown) => RunState;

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

/**
 * The flattened binding of one local slot of an instance: the caller slot ordinal it was mapped
 * from (-1 at the root), the root slot it derives from and its global column positions in slot
 * order. A mapping passes the caller's frozen column list itself, never a copy.
 */
export interface SlotBinding {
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

/** One declared call instance: one record per declared path, the root at 0, in preorder. */
export interface DeclaredState {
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
export interface ContextState {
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
export interface Prepared {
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
