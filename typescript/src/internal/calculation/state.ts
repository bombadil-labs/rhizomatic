// The sealed description of one Basis calculation: spec/alg2/14-basis.md §3. Only src/internal/ may
// import the open and construct functions.

import type { partitionMisses, PartsState } from "../discover.ts";
import type {
  Binding, CheckedRule, OperationRun, SummaryRun, Value, ValuesRun,
} from "../../value.ts";
import type { CalculationProjection } from "../value/basis-rule.ts";
import type { BuiltPointers } from "../value/discovery.ts";
import type { CalculationPair } from "../value/judgment.ts";
import type { CalculationSource } from "../value/source.ts";
import type { BuiltUnion } from "../value/strict-union.ts";
import type { IndexName } from "../../request.ts";
import type { BasisInputs } from "../inputs.ts";
import type { CheckedLink } from "../program.ts";

// ---------------------------------------------------------------------------------------------
// The sealed description

/** One executed instruction. A read names its read; a call its child, arguments and ports. */
export type Ran =
  | { readonly kind: "read"; readonly value: Value; readonly read: number }
  | { readonly kind: "probe"; readonly value: Value; readonly probe: number }
  | { readonly kind: "values"; readonly value: Value; readonly run: ValuesRun }
  | { readonly kind: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk"; readonly value: Value; readonly run: OperationRun }
  | { readonly kind: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly kind: "call"; readonly child: number; readonly arguments: readonly Value[]; readonly ports: readonly Value[] }
  | { readonly kind: "correct"; readonly correction: number; readonly ports: readonly Value[] }
  | { readonly kind: "discover"; readonly value: Value; readonly discovery: number };

/**
 * One executed discovery (docs/alg2/3-62-echoes.md). Local demand (visit × r + role) × |S| + j is
 * use first + demand. The reached Refs are in visit order, seeds first in typed order.
 */
export interface DiscoveryRun {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  readonly S: number;
  readonly components: readonly number[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly roleCount: number;
  readonly order: readonly Uint8Array[];
  readonly seedCount: number;
  readonly visits: number;
  readonly first: number;
  readonly reached: Value;
  readonly union: BuiltPointers;
  readonly misses: readonly number[];
  /** The response size at each local demand, both indexes. */
  readonly sizes: Uint32Array;
  /** The local demand of each result contributor pair (union.demands counts incoming responses only). */
  readonly pairDemands: Uint32Array;
  readonly mode: "whole" | "whole-and-parts";
  /** The visits, targets and exposing rows of a whole-and-parts discovery (docs/alg2/3-63-inside.md); null for whole. */
  readonly parts: PartsState | null;
  readonly byIndex: ReturnType<typeof partitionMisses>;
}

/** One judged pair of a correction, in encounter order. */
export interface PairRun {
  /** The visit (and reached vertex) of its target. */
  readonly visit: number;
  /** The judged pair, its group and contributors; its responses are local to the visit. */
  readonly judged: CalculationPair;
  /** The global use behind each contributor, parallel to judged.responses. */
  readonly uses: Int32Array;
  /** Whether this pair first reached its source. */
  readonly reaches: boolean;
}

/** One endpoint read of a correction (docs/alg2/4-14-endpoints.md): one (index, Ref) on first use. */
export interface EndpointReadRun {
  readonly index: "body" | "proof";
  /** A private copy of the Ref asked about. */
  readonly ref: Uint8Array;
  /** The local slot (H or P) and its projected components; component use j asks components[j]. */
  readonly slot: number;
  readonly components: readonly number[];
  /** The global use of slot position 0; the read's uses are first .. first + width. */
  readonly first: number;
  readonly union: BuiltUnion;
  readonly projection: CalculationProjection;
  /** Slot position and local response row to union row. Empty arrays mark complete misses. */
  readonly unionRows: readonly Uint32Array[];
  readonly misses: readonly number[];
  /** Every (pair, field) it answers, as pair × 4 + field, in encounter then field order. */
  readonly answers: Int32Array;
}

/** One source read of a correction (docs/alg2/4-15-source-pointers.md): pointers(n) in S on first need. */
export interface SourceReadRun {
  /** A private copy of the Ref n asked about. */
  readonly ref: Uint8Array;
  /** The global use of slot position 0; the read's uses are first .. first + |S|. */
  readonly first: number;
  readonly union: BuiltUnion;
  /** The Pointer of each union row, projected once and shared by every pair using the read. */
  readonly source: CalculationSource;
  /** Slot position and local response row to union row. Empty arrays mark complete misses. */
  readonly unionRows: readonly Uint32Array[];
  readonly misses: readonly number[];
  /** Every pair using it, in encounter order. */
  readonly pairs: Int32Array;
}

/** One executed correction. */
export interface CorrectionRun {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  /** Local slot ordinals of S, H and P and their projected components. */
  readonly S: number;
  readonly H: number;
  readonly P: number;
  readonly components: readonly (readonly number[])[];
  readonly seeds: Value;
  readonly roles: Value;
  /** Each exists or correlate operand's actual Value in appearance order, operand 2 + j
   * (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md). */
  readonly relations: readonly Value[];
  readonly rule: CheckedRule;
  readonly parameters: readonly Binding[];
  /** The first flat site of each test, then the total. */
  readonly base: readonly number[];
  /** Reached Refs in traversal order, D first; the first seedCount are the seeds. */
  readonly reached: readonly Uint8Array[];
  readonly seedCount: number;
  /** Visits made: every reached Ref with roles, none without. */
  readonly visits: number;
  readonly roleCount: number;
  /** The first global component use of the correction, incoming and endpoint uses together. */
  readonly first: number;
  /** The first incoming use of each visit; visit v, role i and slot position j use visitFirst[v] + i × |S| + j. */
  readonly visitFirst: Int32Array;
  /** The endpoint weights of the rule and its endpoint reads in first-use order. */
  readonly mask: number;
  readonly endpointReads: readonly EndpointReadRun[];
  /** The read answering field f of pair p at pairFields[p × 4 + f], or -1 when f is unselected. */
  readonly pairFields: Int32Array;
  /** Whether the rule has a pointer site; its source reads in first-need order; each pair's read or -1. */
  readonly pointers: boolean;
  readonly sourceReads: readonly SourceReadRun[];
  readonly pairSources: Int32Array;
  /** Pairs of visit v are visitPairs[v] .. visitPairs[v + 1]. */
  readonly visitPairs: Int32Array;
  /** Same visit ranges, with decision row numbers in ascending order within each visit. */
  readonly visitDecisions: Uint32Array;
  readonly pairs: readonly PairRun[];
  /** The reached vertex of each pair's source, or -1. */
  readonly pairSource: Int32Array;
  /** The pair that reached each vertex, -1 for a seed. */
  readonly reachedBy: Int32Array;
  /** Per local use (incoming, endpoint and source): its response size and the start of its incoming
   * rows in rowPair and rowMember (an endpoint or source use has none). */
  readonly sizes: Int32Array;
  readonly rowStarts: Int32Array;
  readonly rowPair: Int32Array;
  readonly rowMember: Int32Array;
  /** The three ports and the standing links. */
  readonly ports: readonly Value[];
  readonly standing: Uint8Array;
  readonly causeVertex: Uint32Array;
  readonly vertexCause: Uint32Array;
  readonly decisionPair: Uint32Array;
  readonly pairDecision: Uint32Array;
  readonly pairEffective: Uint8Array;
  /** Cause elements of vertex x: effective[effStarts[x] .. + split[x]] suppress, the rest dispute, each a pair. */
  readonly effStarts: Uint32Array;
  readonly split: Uint32Array;
  readonly effective: Uint32Array;
}

export interface InstanceRun {
  /** The value at each parameter position; undefined only for a root parameter absent from the Basis. */
  readonly values: readonly (Value | undefined)[];
  readonly runs: readonly (Ran | null)[];
  /** The requested outputs in the instance's requested order: the root's answers or the call's ports. */
  readonly results: readonly Value[];
}

export interface ReadRun {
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

/**
 * One executed probe (docs/alg2/3-64-ready.md): use first + i × width + j is key i at slot position
 * j; report u of the result came from local demand demands[u].
 */
export interface ProbeRun {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  readonly members: readonly number[];
  readonly first: number;
  readonly value: Value;
  readonly demands: Uint32Array;
  /** The inverse: the report row of each local demand. */
  readonly rowOf: Uint32Array;
}

export interface CalculationState {
  readonly inputs: BasisInputs;
  readonly probes: readonly ProbeRun[];
  readonly instances: readonly InstanceRun[];
  readonly reads: readonly ReadRun[];
  readonly corrections: readonly CorrectionRun[];
  readonly discoveries: readonly DiscoveryRun[];
  /** Per logical use, in execution order: 0 for an ordinary read, 1 for an incoming use of a
   * correction, 2 for an endpoint use, 3 for a source use; its read or correction; its key, visit,
   * endpoint read or source read; its role row (0 otherwise). */
  readonly useKind: Uint8Array;
  readonly useRead: Int32Array;
  readonly useKey: Int32Array;
  readonly useRole: Int32Array;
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
export let constructCalculation: (state: CalculationState) => BasisCalculation;
export let openCalculation: (x: unknown) => CalculationState | null;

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

export function stateOf(x: unknown): CalculationState {
  const s = openCalculation(x);
  if (s === null) throw new TypeError("expected a BasisCalculation from calculateBasis");
  return s;
}
export function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
export const copy = (b: Uint8Array) => new Uint8Array(b);

export function strictAt(x: unknown, length: number): number {
  if (typeof x !== "number" || !Number.isInteger(x) || Object.is(x, -0) || x < 0 || x >= length) {
    throw new RangeError("a position must be an integer within the list");
  }
  return x;
}
