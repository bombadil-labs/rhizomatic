// The conditional calculation of a Basis (spec/alg2/14-basis.md §3 steps 2–4) under the local
// policies of docs/alg2/4-12-calculation.md and, for a demanded correction whose rule needs the
// pair, value parameters, matching incoming Pointers, endpoint fields and source pointers,
// docs/alg2/4-13-incoming.md, docs/alg2/4-14-endpoints.md and docs/alg2/4-15-source-pointers.md.
// ../calculation.ts holds the public exports and documents the entry. The sealed description, its
// constructor, the calculation key and the limits a test lowers never leave this module.
//
// The calculation reads a sealed 4.11 BasisInputs, its BasisItem through the 4.9 accessors and the
// checked bodies of its graph in place. It resolves, marks, binds and decodes nothing again,
// reaches no route, checks no signature or evidence and hashes nothing.

import { ExecutionLimit, Unimplemented } from "../restricted.ts";
import { demandsPerRef, indexParts, partitionMisses, type PartsRanges, type PartsState } from "./discover.ts";
import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import {
  buildPointerUnion, buildReports, buildUnion, readTextNames, citingRefs, incomingTargetKeys, pointerPositions, reachedRefs, type BuiltPointers, calculationCorrelatePointer as calculationCorrelatePointer0, calculationCorrelateRow as calculationCorrelateRow0,
  calculationCorrelateSite, calculationEvaluator, calculationExistsRow as calculationExistsRow0, calculationExistsSite, encodeValuePair, endpointUnion, ExpressionWork, incomingRefKeys, makeValue, pairOctets, pointersKeys,
  projectCalculationRead, projectCalculationSource, reachedNodes, ruleEndpointMask, ruleNeeds, ruleSite, RuleWork, sameCanonical, seedRefs,
  setElement, setSize, sourceUnion, ValueWork,
  type Binding, type BuiltUnion, type CalculationPair, type CalculationProjection, type CalculationSource, type CheckedRule, type OperationRun,
  type RuleDisposition, type SiteKind, type SummaryRun, type Value, type ValuesRun, type ValueType,
  prepareArgumentItems, type ItemInspection,
  calculationRuleBudget, calculationRuleSite, calculationRuleTest, RULE_LIMITS, type RuleLimits, type RuleRoot,
} from "../value.ts";
import { keyResponseType, keySetResponseType, type IndexName } from "../request.ts";
import { StrictWork } from "./strict.ts";
import { ProbeWork } from "./probe.ts";
import { runStanding } from "./standing.ts";
import { StandingWork } from "./standing-work.ts";
import { basisArgument, basisAt, basisField, basisRequest, basisRequests, type Qualification } from "./basis.ts";
import { inputsStateFor, type BasisInputs, type InputsState } from "./inputs.ts";
import { boundByName, type CheckedLink } from "./program.ts";

const calculationKey = Symbol("basis calculation");
export function requireCalculationKey(key: unknown): void {
  if (key !== calculationKey) throw new TypeError("only the Basis calculation can use this entry");
}

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one calculation, inclusive. The program budgets are those of one program
 * run (PROGRAM_LIMITS of ./program.ts) shared by every call; steps, slot positions and uses are
 * the strict-read reservations of the runner's sequence, a correction taking one step of the same
 * sixteen; key octets bound the embedded key pairs charged per logical use. The rule allowances
 * are one each for every pair and correction of the calculation (docs/alg2/3-45-shared-evidence.md);
 * the reached Set, group, pair and output ceilings hold per correction. The 4.11 instance ceiling
 * has already bounded the expansion. Written out: this module and ../value.ts import each other.
 */
export interface CalculationLimits {
  /** Executed expression occurrences over every instance, value arguments and rule steps included. */
  readonly occurrences: number;
  /** Operand rows: read keys, relation arguments, D and roles, and every operand position of an operation. */
  readonly operandRows: number;
  /** Expanded result nodes of expand, join, attach and summarize over every instance. */
  readonly resultNodes: number;
  /** Reads and corrections reached. */
  readonly reads: number;
  /** Slot positions summed over the reads reached, empty reads included, and S, H and P of each correction. */
  readonly widths: number;
  /** Logical uses: key count times width per read, |roles| × |S| per reached Ref of a correction,
   * the width of each endpoint read and |S| per source read. */
  readonly uses: number;
  /** Octets of the complete embedded key pair, charged once per logical use. */
  readonly keyOctets: number;
  /** Rule steps, comparison components and arithmetic units over every judgment of the calculation. */
  readonly ruleSteps: number;
  readonly ruleComponents: number;
  readonly ruleUnits: number;
  /** Expanded nodes of the reached Set({ref Ref}) of one correction. */
  readonly reached: number;
  /** Distinct members of one matching group. */
  readonly members: number;
  /** Decided pairs of one correction, ignored ones included. */
  readonly pairs: number;
  /** Expanded nodes of each of a correction's three outputs. */
  readonly outputNodes: number;
  /** Expanded nodes of the one-key union of each endpoint or source read, checked before its use; never summed. */
  readonly unionNodes: number;
  /** Expanded nodes of one resolved pair, checked before its judgment. */
  readonly pairNodes: number;
}

export const CALCULATION_LIMITS: CalculationLimits = Object.freeze({
  occurrences: 67_108_864,
  operandRows: 8_388_608,
  resultNodes: 4_194_304,
  reads: 16,
  widths: 1_024,
  uses: 1_024,
  keyOctets: 16_777_216,
  ruleSteps: 1_048_576,
  ruleComponents: 1_048_576,
  ruleUnits: 1_048_576,
  reached: 65_536,
  members: 65_536,
  pairs: 65_536,
  outputNodes: 65_536,
  unionNodes: 65_536,
  pairNodes: 65_536,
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

// For both endpoint and source reads, invert each contributor once. A local row belongs to
// one union row. A component with no rows still has a global use number.
function indexUnion(union: BuiltUnion, first: number) {
  const unionRows = Array.from(union.sizes, (n) => new Uint32Array(n));
  const misses: number[] = [];
  for (let j = 0; j < union.sizes.length; j += 1) if (union.sizes[j] === 0) misses.push(first + j);
  for (let row = 0; row + 1 < union.starts.length; row += 1) {
    for (let i = union.starts[row]!; i < union.starts[row + 1]!; i += 1) {
      unionRows[union.demands[i]!]![union.rows[i]!] = row;
    }
  }
  return { unionRows, misses };
}

function counters() {
  return {
    calculations: 0, described: 0, negatives: 0, stops: 0, scanned: 0,
    entries: 0, entryOctets: 0, groups: 0, copiedOctets: 0,
    instances: 0, instructions: 0, calls: 0, relationArguments: 0, valueArguments: 0, results: 0,
    operandRows: 0,
    reads: 0, widths: 0, reserved: 0,
    keys: 0, keyOctets: 0, encodedOctets: 0,
    lookups: 0, probes: 0, comparedOctets: 0, hits: 0, reuses: 0, misses: 0,
    unions: 0, visits: 0, fields: 0, links: 0,
    corrections: 0, seeds: 0, reachedRefs: 0, correctionVisits: 0, incomingRows: 0, pairs: 0, members: 0, contributors: 0,
    groupComparisons: 0, admissions: 0, cycles: 0, correctionLinks: 0, ambiguities: 0,
    fieldUses: 0, endpointReads: 0, endpointReserved: 0, endpointUses: 0, endpointRows: 0, endpointUnions: 0, unionNodes: 0,
    projections: 0, elements: 0, signerComparisons: 0, pairNodes: 0, endpointLinks: 0,
    sourcePairs: 0, sourceReads: 0, sourceReuses: 0, sourceReserved: 0, sourceUses: 0, sourceRows: 0, sourceUnions: 0, sourceNodes: 0,
    pointerRuns: 0, pointerHits: 0, sourceLinks: 0,
    discoveries: 0, discoveryVisits: 0, discoveryReserved: 0, discoveryUses: 0, discoveryRows: 0, discoveryLinks: 0,
    discoveryPointers: 0, discoveryPointerRows: 0, discoveryPositions: 0, discoveryComparisons: 0,
    probeSteps: 0, probeUses: 0, probeReports: 0, probeNodes: 0, probeLinks: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let metersOf: (meter: CalculationWork) => {
  readonly value: ValueWork; readonly expression: ExpressionWork; readonly strict: StrictWork; readonly rule: RuleWork; readonly standing: StandingWork;
  readonly discover: DiscoverWork;
  readonly probe: ProbeWork;
};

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
  readonly #rule = new RuleWork(this.#expression);
  readonly #standing = new StandingWork(this.#value);
  readonly #discover = new DiscoverWork(new ImpliedWork());
  readonly #probe = new ProbeWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a CalculationWork");
      return (meter as CalculationWork).#counts;
    };
    metersOf = (meter) => ({
      value: meter.#value, expression: meter.#expression, strict: meter.#strict, rule: meter.#rule, standing: meter.#standing, discover: meter.#discover,
      probe: meter.#probe,
    });
  }

  /** Typed work outside the expressions: response types, key sizing and encoding, result comparisons. */
  get value() { return this.#value; }
  /** Executed expressions, operations, values and summaries, and their binding checks. */
  get expression() { return this.#expression; }
  /** The unions of the reads: received rows, row comparisons, result rows and contributors. */
  get strict() { return this.#strict; }
  /** Rule work of every judgment: tests and sites evaluated, predicate runs (one per member at each
   * matching site and one per source row at each pointer site) and hits. Its expression counts are those of `expression`. */
  get rule() { return this.#rule; }
  /** The standing step of every correction: lookups, pairs, admissions, judgments, refusals and outputs. */
  get standing() { return this.#standing; }
  /** The queue, result union and reached Set of every discovery (docs/alg2/3-62-echoes.md). */
  get discover() { return this.#discover; }
  /**
   * Discoveries (3.62 and 3.63). Counts steps, visits, reservations, successful lookups across
   * both batches, incoming rows and retained links. A parts run retains one extra link per miss
   * for lookup by index. The shared counts include lookups, key octets and seeds.
   */
  get discoveries() { return this.#counts.discoveries; }
  get discoveryVisits() { return this.#counts.discoveryVisits; }
  get discoveryReserved() { return this.#counts.discoveryReserved; }
  get discoveryUses() { return this.#counts.discoveryUses; }
  get discoveryRows() { return this.#counts.discoveryRows; }
  get discoveryLinks() { return this.#counts.discoveryLinks; }
  /**
   * Whole-and-parts discoveries (docs/alg2/3-63-inside.md): pointers uses looked up (also in
   * discoveryUses), claimed pointers rows read for their positions, distinct positions per visit
   * summed, and position comparisons in the one sort of each visit's distinct positions.
   */
  get discoveryPointers() { return this.#counts.discoveryPointers; }
  get discoveryPointerRows() { return this.#counts.discoveryPointerRows; }
  get discoveryPositions() { return this.#counts.discoveryPositions; }
  get discoveryComparisons() { return this.#counts.discoveryComparisons; }
  /**
   * Probes (docs/alg2/3-64-ready.md): probe steps reached (also counted in reads), probe uses looked up
   * (each with its key octets in keyOctets), reports emitted, their result nodes and the result links
   * retained (one demand per report and its inverse). A probe reads no rows of any entry.
   */
  get probeSteps() { return this.#counts.probeSteps; }
  get probeUses() { return this.#counts.probeUses; }
  get probeReports() { return this.#counts.probeReports; }
  get probeNodes() { return this.#counts.probeNodes; }
  get probeLinks() { return this.#counts.probeLinks; }
  /** The component names of each probe (docs/alg2/3-64-ready.md): read, compared and sorted as in 3.22. */
  get probe() { return this.#probe; }
  /** Calculations begun after the handles passed; descriptions sealed; negative answers; Unimplemented stops. */
  get calculations() { return this.#counts.calculations; }
  get described() { return this.#counts.described; }
  get negatives() { return this.#counts.negatives; }
  get stops() { return this.#counts.stops; }
  /** Instructions scanned for unsupported rules before execution. No such scan remains in 4.15. */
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
  /** Correction steps reserved; seeds entered; Refs reached through an admitted pair; visits made;
   * incoming rows received at visits; pairs and distinct members offered for insertion; member
   * contributors kept; Pointer comparisons while grouping; admitted pairs; admitted cycles found;
   * and links retained by corrections. */
  get corrections() { return this.#counts.corrections; }
  get seeds() { return this.#counts.seeds; }
  get reachedRefs() { return this.#counts.reachedRefs; }
  get correctionVisits() { return this.#counts.correctionVisits; }
  get incomingRows() { return this.#counts.incomingRows; }
  get pairs() { return this.#counts.pairs; }
  get members() { return this.#counts.members; }
  get contributors() { return this.#counts.contributors; }
  get groupComparisons() { return this.#counts.groupComparisons; }
  get admissions() { return this.#counts.admissions; }
  get cycles() { return this.#counts.cycles; }
  get correctionLinks() { return this.#counts.correctionLinks; }
  /** Attachments that met a requested key with two distinct right rows (docs/alg2/3-60-unique.md):
   * each defeats its calculation, as an admitted cycle does. */
  get ambiguities() { return this.#counts.ambiguities; }
  /**
   * Endpoint fields (docs/alg2/4-14-endpoints.md): field uses, one per selected field of every pair
   * (both on a self-pair); fresh reads by (index, Ref) within a correction; uses reserved for them
   * (each read's whole width, before its first lookup); component uses looked up; rows received;
   * unions built and their expanded nodes; projections, elements projected and signer comparisons
   * while ordering; expanded nodes of every assembled pair (also endpoint-free ones, a shared field
   * counted at each appearance); and the links retained by endpoint reads. Their lookups, key octets
   * and union work also reach the shared counts above and `strict`.
   */
  get fieldUses() { return this.#counts.fieldUses; }
  get endpointReads() { return this.#counts.endpointReads; }
  get endpointReserved() { return this.#counts.endpointReserved; }
  get endpointUses() { return this.#counts.endpointUses; }
  get endpointRows() { return this.#counts.endpointRows; }
  get endpointUnions() { return this.#counts.endpointUnions; }
  get unionNodes() { return this.#counts.unionNodes; }
  get projections() { return this.#counts.projections; }
  get elements() { return this.#counts.elements; }
  get signerComparisons() { return this.#counts.signerComparisons; }
  get pairNodes() { return this.#counts.pairNodes; }
  get endpointLinks() { return this.#counts.endpointLinks; }
  /**
   * Source pointers (docs/alg2/4-15-source-pointers.md): pair uses of a source answer, one per pair
   * of a rule with a pointer site; fresh pointers(n) reads within a correction and pair uses served
   * by an earlier read; uses reserved for fresh reads (each read's whole |S|, before its first
   * lookup); component uses looked up; rows received; unions built and their expanded nodes;
   * pointer predicates started, including a run interrupted by a limit, and hits as they occur;
   * links retained by source reads. Their lookups, key octets and union work
   * also reach the shared counts above and `strict`, and every predicate run reaches `rule`.
   */
  get sourcePairs() { return this.#counts.sourcePairs; }
  get sourceReads() { return this.#counts.sourceReads; }
  get sourceReuses() { return this.#counts.sourceReuses; }
  get sourceReserved() { return this.#counts.sourceReserved; }
  get sourceUses() { return this.#counts.sourceUses; }
  get sourceRows() { return this.#counts.sourceRows; }
  get sourceUnions() { return this.#counts.sourceUnions; }
  get sourceNodes() { return this.#counts.sourceNodes; }
  get pointerRuns() { return this.#counts.pointerRuns; }
  get pointerHits() { return this.#counts.pointerHits; }
  get sourceLinks() { return this.#counts.sourceLinks; }

  toJSON() {
    return {
      ...this.#counts, value: this.#value.toJSON(), expression: this.#expression.toJSON(), strict: this.#strict.toJSON(),
      rule: this.#rule.toJSON(), standing: this.#standing.toJSON(), discover: this.#discover.toJSON(),
    };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed description

/** One executed instruction. A read names its read; a call its child, arguments and ports. */
type Ran =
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
interface DiscoveryRun {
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
interface PairRun {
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
interface EndpointReadRun {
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
interface SourceReadRun {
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
interface CorrectionRun {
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

/**
 * One executed probe (docs/alg2/3-64-ready.md): use first + i × width + j is key i at slot position
 * j; report u of the result came from local demand demands[u].
 */
interface ProbeRun {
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

interface CalculationState {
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

/** A fixed-width index key of a 32-octet Ref: one UTF-16 unit per octet. */
const refKey = (ref: Uint8Array): string => Buffer.from(ref.buffer, ref.byteOffset, ref.length).toString("latin1");

/** The rows of discover: Set(Pointer) of 04 §2. */
const DISCOVERY_T: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};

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

/** The groups of distinct claimed positions in increasing numeric order, by one stable merge sort; each comparison counted. */
function sortBig(items: number[], keys: readonly bigint[], c: Counters): number[] {
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) {
      c.discoveryComparisons++;
      scratch[k++] = keys[items[i]!]! < keys[items[j]!]! ? items[i++]! : items[j++]!;
    }
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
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

  // 1. Index the supplied entries once: each (component, index) group is a contiguous run of the
  // table in encoded key order, so a lookup is one group probe and a binary search inside it.
  const n = basisRequests(basis);
  const entryKeys: Uint8Array[] = new Array(n);
  const entryRows: (Value | null)[] = new Array(n);
  /** docs/alg2/3-64-ready.md: each entry's form (0 rows, 1 commitment, 2 unavailable), qualification and whether a strict use reached it. */
  const entryForm = new Uint8Array(n);
  const entryQualification = new Uint8Array(n);
  const entryStrict = new Uint8Array(n);
  const groups = new Map<number, { readonly start: number; end: number }>();
  let current = -1;
  for (let e = 0; e < n; e += 1) {
    const q = basisRequest(basis, e);
    c.entries++;
    for (const i of q.issuers) c.copiedOctets += i.key.length;
    entryQualification[e] = q.qualification;
    if (q.response.form === "rows") {
      c.copiedOctets += q.response.commitment.length;
      entryRows[e] = q.response.rows;
    } else {
      // Only a demanded probe admits a digest or null (4.11); a strict use of either stops below.
      if (q.response.form === "commitment") c.copiedOctets += q.response.commitment.length;
      entryForm[e] = q.response.form === "commitment" ? 1 : 2;
      entryRows[e] = null;
    }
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
  /** A strict use needs the entry's pair: a digest or null stops the calculation at this use. */
  const strictUse = (e: number): void => {
    if (entryForm[e] !== 0) no();
    entryStrict[e] = 1;
  };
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

  // 2. Execute every demanded instance in place, the root on its sparse arguments.
  const evaluator = calculationEvaluator(calculationKey, meters.expression, limits.occurrences, limits.resultNodes);
  const rules = evaluator.rules({ steps: limits.ruleSteps, components: limits.ruleComponents, units: limits.ruleUnits });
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
  const probeRuns: ProbeRun[] = [];
  const correctionRuns: CorrectionRun[] = [];
  const discoveryRuns: DiscoveryRun[] = [];
  const useKind: number[] = [];
  const useRead: number[] = [];
  const useKey: number[] = [];
  const useRole: number[] = [];
  const useMember: number[] = [];
  const useEntry: number[] = [];
  const entryCount = new Int32Array(n);
  const runs: (InstanceRun | null)[] = new Array(state.instances.length).fill(null);

  const rootState = bodies[0]!.state;
  const rootValues: (Value | undefined)[] = new Array(rootState.parameters.length).fill(undefined);
  for (let k = 0; k < state.args.length; k += 1) rootValues[state.args[k]!] = basisArgument(basis, k).value;

  /**
   * One demanded correction (docs/alg2/4-13-incoming.md): its operand rows, one step, the widths of
   * S, H and P and every seed's uses, then the rule bound once in this instance, then the queue:
   * at each reached Ref, for every role in typed order and every component of S in slot order, one
   * charged lookup of the incoming key {role, target = Ref(t)}; then one group per source in first
   * encounter order, each pair judged once and an admitted source offered at once. Then standing
   * over the complete reached graph. Returns survivors, causes and decisions.
   */
  const correct = (
    x: number, k: number, correction: number, D: Value, roles: Value, relations: readonly Value[], bindings: readonly Binding[],
    sparse: boolean,
  ): readonly Value[] => {
    const inst = state.instances[x]!;
    const cf = bodies[inst.body]!.state.instructions[k]!.correct!;
    const ins = bodies[inst.body]!.state.instructions[k]!;
    const s = setSize(D);
    const rc = setSize(roles);
    // D, roles and every exists or correlate operand at each appearance (docs/alg2/3-48-program-grants.md,
    // 3-49-program-correlate.md).
    let operandRows = s + rc;
    for (const g of relations) operandRows += setSize(g);
    chargeRows(operandRows);
    // One of the steps shared with ordinary reads, then S, H and P in that order.
    c.corrections++;
    if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
    reads += 1;
    const S = inst.slots[cf.S]!.list.components;
    const H = inst.slots[cf.H]!.list.components;
    const P = inst.slots[cf.P]!.list.components;
    for (const w of [S.length, H.length, P.length]) {
      c.widths += w;
      if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
      widths += w;
    }
    const width = S.length;
    // Each reached Ref costs |roles| × |S| uses. The seeds: the reached Set's room, then all their
    // uses together. Every factor is bounded by checked Values and the slot ceiling.
    const perRef = rc * width;
    const reserve = (refs: number): void => {
      c.reserved += refs * perRef;
      if (refs * perRef > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += refs * perRef;
    };
    if (reachedNodes(s) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
    reserve(s);
    const bound = rules.bind(cf.rule, bindings, sparse, meters.rule, relations);
    if (bound === null) throw new Error("a checked rule refused its checked bindings");

    // Endpoint reads (docs/alg2/4-14-endpoints.md): one per (index, Ref) within this correction,
    // numbered on first use. A fresh read reserves its whole width, then charges and looks up each
    // component in slot order; a field using an existing read spends nothing again.
    const mask = ruleEndpointMask(cf.rule);
    const readOf = new Map<string, number>();
    const endpointReads: { run: Omit<EndpointReadRun, "answers">; answers: number[] }[] = [];
    const pairFields: number[] = [];
    // Set by each visit: where an endpoint use's (empty) incoming row range starts.
    let rowsAfterVisit = 0;
    const fieldRead = (f: number, ref: Uint8Array): number => {
      c.fieldUses++;
      const index = (f & 1) === 0 ? "body" : "proof";
      const key = (f & 1) + refKey(ref);
      const known = readOf.get(key);
      if (known !== undefined) return known;
      const slot = (f & 1) === 0 ? cf.H : cf.P;
      const components = (f & 1) === 0 ? H : P;
      const w = components.length;
      c.reserved += w;
      c.endpointReserved += w;
      if (w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += w;
      const at = endpointReads.length;
      c.endpointReads++;
      const keyValue = setElement(pointersKeys(ref, vm), 0);
      c.keys++;
      const size = pairOctets(keyValue, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const first = useKind.length;
      const responses: Value[] = new Array(w);
      for (let j = 0; j < w; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(keyValue, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(components[j]!, index, bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.endpointUses++;
        useKind.push(2);
        useRead.push(correction);
        useKey.push(at);
        useRole.push(0);
        useMember.push(j);
        useEntry.push(e);
        responses[j] = entryRows[e]!;
        const rows = setSize(entryRows[e]!);
        c.endpointRows += rows;
        sizes.push(rows);
        rowStarts.push(rowsAfterVisit);
      }
      const union = endpointUnion(index, ref, responses, w, vm, meters.strict);
      c.endpointUnions++;
      c.unionNodes += union.nodes;
      if (union.nodes > limits.unionNodes) throw new ExecutionLimit(`an endpoint union exceeds ${limits.unionNodes} expanded nodes`);
      c.projections++;
      const projection = projectCalculationRead(calculationKey, index, union.value, vm, c);
      const { unionRows, misses } = indexUnion(union, first);
      c.endpointLinks += 2 * union.demands.length + misses.length + projection.rows.length + projection.rowElements.length + projection.starts.length;
      readOf.set(key, at);
      endpointReads.push({
        run: { index, ref: new Uint8Array(ref), slot, components, first, union, projection, unionRows, misses },
        answers: [],
      });
      return at;
    };

    // Source reads (docs/alg2/4-15-source-pointers.md): one pointers(n) in S per distinct source n
    // of this correction, numbered on first need. A fresh read reserves the whole |S|, then charges
    // and looks up each component in slot order; a later pair using the read spends nothing again.
    const pointers = ruleNeeds(cf.rule).pointers;
    const sourceOf = new Map<string, number>();
    const sourceReads: { run: Omit<SourceReadRun, "pairs">; pairs: number[] }[] = [];
    const pairSources: number[] = [];
    const sourceRead = (ref: Uint8Array): number => {
      c.sourcePairs++;
      const key = refKey(ref);
      const known = sourceOf.get(key);
      if (known !== undefined) {
        c.sourceReuses++;
        return known;
      }
      c.reserved += width;
      c.sourceReserved += width;
      if (width > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += width;
      const at = sourceReads.length;
      c.sourceReads++;
      const keyValue = setElement(pointersKeys(ref, vm), 0);
      c.keys++;
      const size = pairOctets(keyValue, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const first = useKind.length;
      const responses: Value[] = new Array(width);
      for (let j = 0; j < width; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(keyValue, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(S[j]!, "pointers", bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.sourceUses++;
        useKind.push(3);
        useRead.push(correction);
        useKey.push(at);
        useRole.push(0);
        useMember.push(j);
        useEntry.push(e);
        responses[j] = entryRows[e]!;
        const rows = setSize(entryRows[e]!);
        c.sourceRows += rows;
        sizes.push(rows);
        rowStarts.push(rowsAfterVisit);
      }
      // One typed union of the keyed responses: equal whole rows merge, every copy is kept.
      const union = sourceUnion(ref, responses, width, vm, meters.strict);
      c.sourceUnions++;
      c.sourceNodes += union.nodes;
      if (union.nodes > limits.unionNodes) throw new ExecutionLimit(`a source union exceeds ${limits.unionNodes} expanded nodes`);
      const source = projectCalculationSource(calculationKey, union.value, vm);
      const { unionRows, misses } = indexUnion(union, first);
      c.sourceLinks += 2 * union.demands.length + misses.length + source.pointers.length;
      sourceOf.set(key, at);
      sourceReads.push({ run: { ref: new Uint8Array(ref), first, union, source, unionRows, misses }, pairs: [] });
      return at;
    };

    const reached = seedRefs(D, vm);
    c.seeds += s;
    const vertexOf = new Map<string, number>();
    for (let v = 0; v < s; v += 1) vertexOf.set(refKey(reached[v]!), v);
    const reachedBy: number[] = new Array(s).fill(-1);
    const groups: { readonly source: Uint8Array; readonly disposition: RuleDisposition }[][] = reached.map(() => []);
    const pairs: PairRun[] = [];
    const visitPairs: number[] = [0];
    const sizes: number[] = [];
    const rowStarts: number[] = [];
    const rowPair: number[] = [];
    const rowMember: number[] = [];
    const visitFirst: number[] = [];
    const first = useKind.length;
    let visits = 0;
    let pairCount = 0;
    for (let v = 0; rc > 0 && v < reached.length; v += 1) {
      const t = reached[v]!;
      visits += 1;
      c.correctionVisits++;
      // Every lookup of the visit before any judgment; the first absent triple is a negative.
      const keys = incomingRefKeys(roles, t, vm);
      const responses: Value[] = new Array(perRef);
      const visitBase = useKind.length;
      visitFirst.push(visitBase);
      const rowBase = rowPair.length;
      let visitRows = 0;
      for (let i = 0; i < rc; i += 1) {
        const key = setElement(keys, i);
        c.keys++;
        const size = pairOctets(key, limits.keyOctets - keyOctets);
        let bytes: Uint8Array | null = null;
        for (let j = 0; j < width; j += 1) {
          c.keyOctets += size;
          if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
          keyOctets += size;
          if (bytes === null) {
            bytes = encodeValuePair(key, vm).bytes;
            c.encodedOctets += bytes.length;
          }
          const e = lookup(S[j]!, "incoming", bytes);
          if (e < 0) {
            c.misses++;
            no();
          }
          if (entryCount[e] === 0) c.hits++;
          else c.reuses++;
          entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
          useKind.push(1);
          useRead.push(correction);
          useKey.push(v);
          useRole.push(i);
          useMember.push(j);
          useEntry.push(e);
          responses[i * width + j] = entryRows[e]!;
          const rows = setSize(entryRows[e]!);
          c.incomingRows += rows;
          sizes.push(rows);
          rowStarts.push(rowBase + visitRows);
          visitRows += rows;
        }
      }
      rowsAfterVisit = rowBase + visitRows;
      const visited = bound.visit(t, responses, {
        counts: c,
        members: limits.members,
        pairNodes: limits.pairNodes,
        // Each selected field in field order: sourceHeader and sourceSigners at n, then targetHeader
        // and targetSigners at t, each from its own read of H or P.
        fields: (_g, source) => {
          const p = pairs.length;
          const out: (Value | null)[] = [null, null, null, null];
          for (let f = 0; f < 4; f += 1) {
            pairFields.push(-1);
            if ((mask & (1 << f)) === 0) continue;
            const r = fieldRead(f, f < 2 ? source : t);
            pairFields[p * 4 + f] = r;
            endpointReads[r]!.answers.push(p * 4 + f);
            c.endpointLinks++;
            out[f] = endpointReads[r]!.run.projection.value;
          }
          return out;
        },
        // The pair's one source read, after its fields, assembly and size check.
        source: (_g, source) => {
          const p = pairs.length;
          const r = sourceRead(source);
          pairSources.push(r);
          sourceReads[r]!.pairs.push(p);
          c.sourceLinks++;
          return sourceReads[r]!.run.source;
        },
        pair: () => {
          c.pairs++;
          if (pairCount + 1 > limits.pairs) throw new ExecutionLimit(`a correction exceeds ${limits.pairs} pairs`);
          pairCount += 1;
        },
        decided: (judged) => {
          // An admitted source is offered at once: on first reach, the reached Set's room and its
          // uses before it joins the queue.
          let reaches = false;
          groups[v]!.push({ source: judged.source, disposition: judged.disposition });
          if (judged.disposition !== "ignore") {
            c.admissions++;
            const key = refKey(judged.source);
            if (!vertexOf.has(key)) {
              if (reachedNodes(reached.length + 1) > limits.reached) {
                throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
              }
              reserve(1);
              vertexOf.set(key, reached.length);
              reachedBy.push(pairs.length);
              reached.push(new Uint8Array(judged.source));
              groups.push([]);
              c.reachedRefs++;
              reaches = true;
            }
          }
          if (mask === 0) for (let f = 0; f < 4; f += 1) pairFields.push(-1);
          if (!pointers) pairSources.push(-1);
          if (pairSources.length !== pairs.length + 1) throw new Error("each pair records its source read");
          pairs.push(Object.freeze({ visit: v, judged, uses: judged.responses.map((r) => visitBase + r), reaches }));
        },
      }, vm);
      if (visited.rowPair.length !== visitRows) throw new Error("every received row of a visit is grouped");
      const offset = visitPairs[v]!;
      for (let i = 0; i < visited.rowPair.length; i += 1) {
        rowPair.push(offset + visited.rowPair[i]!);
        rowMember.push(visited.rowMember[i]!);
      }
      visitPairs.push(pairs.length);
    }
    rowStarts.push(rowPair.length);

    // Standing over the complete reached graph, one group per reached Ref in encounter order.
    const lookupGroup = (ref: Uint8Array) => {
      const at = vertexOf.get(refKey(ref));
      if (at === undefined) throw new Error("standing reaches only reached Refs");
      return groups[at]!;
    };
    const st = runStanding(D, lookupGroup, meters.standing, { pairs: limits.pairs, nodes: limits.outputNodes });
    if (!st.ok) {
      if (st.reason !== "cycle") throw new Error("every reached Ref has its complete group");
      c.cycles++;
      no();
    }
    const j = st.judged;
    if (j.refs.length !== reached.length || j.pairTarget.length !== pairs.length) throw new Error("standing reaches the traversal's graph");
    for (let v = 0; v < reached.length; v += 1) {
      const a = j.refs[v]!;
      const b = reached[v]!;
      for (let o = 0; o < 32; o += 1) if (a[o] !== b[o]) throw new Error("standing visits in traversal order");
    }
    const v = reached.length;
    const p = pairs.length;
    const vertexCause = new Uint32Array(v);
    for (let r = 0; r < v; r += 1) vertexCause[j.causeOrder[r]!] = r;
    const pairDecision = new Uint32Array(p);
    // Fill each target's range once in typed decision order. Inspection only copies the range.
    const visitDecisions = new Uint32Array(p);
    const fill = visitPairs.slice(0, visits);
    for (let r = 0; r < p; r += 1) {
      const pair = j.decisionOrder[r]!;
      pairDecision[pair] = r;
      const target = j.pairTarget[pair]!;
      visitDecisions[fill[target]!++] = r;
    }
    const pairSource = Int32Array.from(j.pairSourceVertex);
    c.correctionLinks += 4 * v + 9 * p + j.effective.length + 2 * sizes.length + 2 * rowPair.length;
    const ports = Object.freeze([j.survivors, j.causes, j.decisions]);
    const frozenReads = endpointReads.map((r) => Object.freeze({ ...r.run, answers: Int32Array.from(r.answers) }));
    const frozenSources = sourceReads.map((r) => Object.freeze({ ...r.run, pairs: Int32Array.from(r.pairs) }));
    correctionRuns.push(Object.freeze({
      instance: x, instruction: k, operands: ins.operands, S: cf.S, H: cf.H, P: cf.P,
      components: Object.freeze([S, H, P]), seeds: D, roles, relations: Object.freeze(relations.slice()), rule: cf.rule, parameters: bound.parameters, base: bound.base,
      reached: Object.freeze(reached), seedCount: s, visits, roleCount: rc, first, visitFirst: Int32Array.from(visitFirst), mask,
      endpointReads: Object.freeze(frozenReads), pairFields: Int32Array.from(pairFields),
      pointers, sourceReads: Object.freeze(frozenSources), pairSources: Int32Array.from(pairSources),
      visitPairs: Int32Array.from(visitPairs), visitDecisions,
      pairs: Object.freeze(pairs), pairSource, reachedBy: Int32Array.from(reachedBy), sizes: Int32Array.from(sizes),
      rowStarts: Int32Array.from(rowStarts), rowPair: Int32Array.from(rowPair), rowMember: Int32Array.from(rowMember),
      ports, standing: j.standing, causeVertex: j.causeOrder, vertexCause, decisionPair: j.decisionOrder, pairDecision,
      pairEffective: j.pairEffective, effStarts: j.effStarts, split: j.split, effective: j.effective,
    }));
    return ports;
  };

  /**
   * One discovery from the received rows alone (3.62 and 3.63). Reserve the step, slot width
   * and seeds at the instruction. In parts mode first look up pointers across the entire slot
   * and form targets from the exposed positions. In either mode only incoming rows can add Refs
   * to the queue. Check room and reserve each new Ref before queueing it.
   */
  const discover = (x: number, k: number, d: number, K: Value, roles: Value): Value => {
    const inst = state.instances[x]!;
    const ins = bodies[inst.body]!.state.instructions[k]!;
    const local = ins.discover!.S;
    const mode = ins.discover!.mode;
    const s = setSize(K);
    const rc = setSize(roles);
    chargeRows(s + rc);
    c.discoveries++;
    if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads, discoveries and corrections`);
    reads += 1;
    const S = inst.slots[local]!.list.components;
    const width = S.length;
    c.widths += width;
    if (width > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
    widths += width;
    // Whole: r × |S| per Ref. Whole-and-parts (docs/alg2/3-63-inside.md): (1 + r) × |S| per Ref with
    // roles, zero without; then p × r × |S| more at a visit with p distinct positions.
    const perRef = demandsPerRef(mode, rc, width);
    const reserveUses = (n: number): void => {
      c.reserved += n;
      c.discoveryReserved += n;
      if (n > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
      reserved += n;
    };
    const reserve = (refs: number): void => reserveUses(refs * perRef);
    if (reachedNodes(s) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
    reserve(s);
    const order = seedRefs(K, vm);
    c.seeds += s;
    const marked = new Set<string>();
    for (const t of order) marked.add(refKey(t));
    const first = useKind.length;
    // Every local demand's response; the incoming ones feed the result.
    const all: Value[] = [];
    const incoming: Value[] = [];
    const incomingDemand: number[] = [];
    let visits = 0;
    // One charged lookup of one key at every component of S in slot order: the first absent entry is a negative.
    const ask = (key: Value, index: IndexName, v: number, role: number): number[] => {
      c.keys++;
      const size = pairOctets(key, limits.keyOctets - keyOctets);
      let bytes: Uint8Array | null = null;
      const out: number[] = [];
      for (let j = 0; j < width; j += 1) {
        c.keyOctets += size;
        if (size > limits.keyOctets - keyOctets) throw new ExecutionLimit(`a calculation exceeds ${limits.keyOctets} key octets`);
        keyOctets += size;
        if (bytes === null) {
          bytes = encodeValuePair(key, vm).bytes;
          c.encodedOctets += bytes.length;
        }
        const e = lookup(S[j]!, index, bytes);
        if (e < 0) {
          c.misses++;
          no();
        }
        if (entryCount[e] === 0) c.hits++;
        else c.reuses++;
        entryCount[e] = entryCount[e]! + 1;
        strictUse(e);
        c.discoveryUses++;
        if (index === "pointers") c.discoveryPointers++;
        useKind.push(4);
        useRead.push(d);
        useKey.push(v);
        useRole.push(role);
        useMember.push(j);
        useEntry.push(e);
        out.push(e);
      }
      return out;
    };
    // Each new citing Ref of the given responses in order: the reached Set's room, then its uses, then the queue.
    const offer = (from: number): void => {
      for (let p = from; p < incoming.length; p += 1) {
        const refs = citingRefs(incoming[p]!, vm);
        c.discoveryRows += refs.length;
        for (const ref of refs) {
          const key = refKey(ref);
          if (marked.has(key)) continue;
          if (reachedNodes(order.length + 1) > limits.reached) throw new ExecutionLimit(`a reached set exceeds ${limits.reached} expanded nodes`);
          reserve(1);
          marked.add(key);
          order.push(ref);
          c.reachedRefs++;
        }
      }
    };
    let ranges: PartsRanges | null = null;
    if (mode === "whole") {
      for (let v = 0; rc > 0 && v < order.length; v += 1) {
        const t = order[v]!;
        visits += 1;
        c.discoveryVisits++;
        const keys = incomingRefKeys(roles, t, vm);
        const base = incoming.length;
        for (let i = 0; i < rc; i += 1) {
          for (const e of ask(setElement(keys, i), "incoming", v, i)) {
            incomingDemand.push(all.length);
            all.push(entryRows[e]!);
            incoming.push(entryRows[e]!);
          }
        }
        offer(base);
      }
    } else {
      const visitStarts: number[] = [];
      const targetStarts: number[] = [];
      const positions: (bigint | null)[] = [];
      const exposeStarts: number[] = [0];
      const exposeDemands: number[] = [];
      const exposeRows: number[] = [];
      for (let v = 0; rc > 0 && v < order.length; v += 1) {
        const t = order[v]!;
        visits += 1;
        c.discoveryVisits++;
        const firstDemand = all.length;
        visitStarts.push(firstDemand);
        targetStarts.push(positions.length);
        // The whole pointers batch in slot order, stopping at the first absent use.
        const pointers = ask(setElement(pointersKeys(t, vm), 0), "pointers", v, 0);
        for (const e of pointers) all.push(entryRows[e]!);
        // Then every claimed position in (use, row) order: a negative or fractional one defeats
        // the calculation. Distinct positions by one map probe per row, then one merge sort.
        const index = new Map<bigint, number>();
        const found: bigint[] = [];
        const groups: number[][] = [];
        for (let j = 0; j < width; j += 1) {
          let row = 0;
          for (const z of pointerPositions(all[firstDemand + j]!, vm)) {
            c.discoveryPointerRows++;
            if (z === null) no();
            let g = index.get(z);
            if (g === undefined) {
              g = found.length;
              index.set(z, g);
              found.push(z);
              groups.push([]);
            }
            groups[g]!.push(firstDemand + j, row++);
          }
        }
        const sorted = sortBig(found.map((_, g) => g), found, c);
        c.discoveryPositions += sorted.length;
        // p × r × |S| more uses, all together, before any incoming key is generated.
        reserveUses(sorted.length * rc * width);
        positions.push(null);
        exposeStarts.push(exposeDemands.length);
        for (const g of sorted) {
          positions.push(found[g]!);
          const links = groups[g]!;
          for (let i = 0; i < links.length; i += 2) {
            exposeDemands.push(links[i]!);
            exposeRows.push(links[i + 1]!);
          }
          exposeStarts.push(exposeDemands.length);
        }
        // Incoming at Ref(t), then at Occurrence(t, i) for each position in increasing order; at
        // each target every role in typed order, every component in slot order.
        const base = incoming.length;
        for (let x0 = -1; x0 < sorted.length; x0 += 1) {
          const keys = incomingTargetKeys(roles, t, x0 < 0 ? null : found[sorted[x0]!]!, vm);
          for (let i = 0; i < rc; i += 1) {
            for (const e of ask(setElement(keys, i), "incoming", v, i)) {
              incomingDemand.push(all.length);
              all.push(entryRows[e]!);
              incoming.push(entryRows[e]!);
            }
          }
        }
        offer(base);
      }
      visitStarts.push(all.length);
      targetStarts.push(positions.length);
      ranges = {
        visitStarts: Uint32Array.from(visitStarts), targetStarts: Uint32Array.from(targetStarts), positions: Object.freeze(positions),
        exposeStarts: Uint32Array.from(exposeStarts), exposeDemands: Uint32Array.from(exposeDemands), exposeRows: Uint32Array.from(exposeRows),
      };
    }
    const empty = makeValue(DISCOVERY_T, [], vm);
    if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
    const union = buildPointerUnion(empty.value, incoming, vm, meters.discover);
    const reached = reachedRefs(K, order.slice(s), vm, meters.discover);
    const sizes = new Uint32Array(all.length);
    for (let p = 0; p < all.length; p += 1) sizes[p] = setSize(all[p]!);
    const parts = ranges === null ? null : indexParts(ranges, width, sizes);
    const misses: number[] = [];
    for (let p = 0; p < all.length; p += 1) if (sizes[p] === 0) misses.push(p);
    const pairDemands = union.demands.map((u) => incomingDemand[u]!);
    c.discoveryLinks += order.length + 2 * union.demands.length + union.starts.length + misses.length + all.length;
    if (parts !== null) {
      c.discoveryLinks += 2 * (visits + 1) + parts.positions.length + parts.exposeStarts.length + 2 * parts.exposeDemands.length
        + parts.rowStarts.length + parts.rowTargets.length + all.length + misses.length;
    }
    discoveryRuns.push(Object.freeze({
      instance: x, instruction: k, operands: ins.operands, S: local, components: S, seeds: K, roles, roleCount: rc,
      order: Object.freeze(order), seedCount: s, visits, first, reached, union, misses: Object.freeze(misses), sizes, pairDemands, mode, parts,
      byIndex: partitionMisses(parts, width, misses),
    }));
    return union.value;
  };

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
      return r.kind === "call" || r.kind === "correct" ? r.ports[link.port]! : r.value;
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
          if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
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
        strictUse(e);
              useKind.push(0);
              useRead.push(r);
              useKey.push(i);
              useRole.push(0);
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
        case "probe": {
          // docs/alg2/3-64-ready.md, "Three response forms": the same reservations and key charges as
          // a read, then one lookup per use in key then slot order; the disposition from the entry's
          // form (a pair or a digest is complete, null unavailable), the qualification from the entry.
          // No row of any entry reaches the probe.
          const keys = valueOf(ins.operands[0]!);
          const kc = setSize(keys);
          chargeRows(kc);
          const members = inst.slots[ins.slot!]!.list.components;
          const w = members.length;
          c.reads++;
          c.probeSteps++;
          if (reads + 1 > limits.reads) throw new ExecutionLimit(`a calculation exceeds ${limits.reads} reads and corrections`);
          reads += 1;
          c.widths += w;
          if (w > limits.widths - widths) throw new ExecutionLimit(`a calculation exceeds ${limits.widths} slot positions`);
          widths += w;
          c.reserved += kc * w;
          if (kc * w > limits.uses - reserved) throw new ExecutionLimit(`a calculation exceeds ${limits.uses} uses`);
          reserved += kc * w;
          const index = ins.index!;
          const first = useRead.length;
          const r = probeRuns.length;
          const codes = new Uint8Array(kc * w);
          for (let i = 0; i < kc; i += 1) {
            const key = setElement(keys, i);
            c.keys++;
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
              c.probeUses++;
              useKind.push(5);
              useRead.push(r);
              useKey.push(i);
              useRole.push(0);
              useMember.push(j);
              useEntry.push(e);
              codes[i * w + j] = (entryForm[e] === 2 ? 4 : 0) + entryQualification[e]!;
            }
          }
          const names = readTextNames(members.map((m) => state.components[m]!.name), vm, meters.probe);
          const built = buildReports(keys, names, codes, vm);
          c.probeReports += built.demands.length;
          c.probeNodes += built.nodes;
          const rowOf = new Uint32Array(built.demands.length);
          for (let u = 0; u < built.demands.length; u += 1) rowOf[built.demands[u]!] = u;
          c.probeLinks += 2 * built.demands.length;
          probeRuns.push(Object.freeze({
            instance: x, instruction: k, slot: ins.slot!, index, keys, members, first, value: built.value, demands: built.demands, rowOf,
          }));
          ran[k] = Object.freeze({ kind: "probe", value: built.value, probe: r });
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
        case "discover": {
          const discovery = discoveryRuns.length;
          const value = discover(x, k, discovery, valueOf(ins.operands[0]!), valueOf(ins.operands[1]!));
          ran[k] = Object.freeze({ kind: "discover", value, discovery });
          break;
        }
        case "correct": {
          const correction = correctionRuns.length;
          const relations: Value[] = [];
          for (let j = 2; j < ins.operands.length; j += 1) relations.push(valueOf(ins.operands[j]!));
          const ports = correct(x, k, correction, valueOf(ins.operands[0]!), valueOf(ins.operands[1]!), relations, valueBindings(), sparse);
          ran[k] = Object.freeze({ kind: "correct", correction, ports });
          break;
        }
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
          // docs/alg2/3-60-unique.md: on these received inputs a requested key meets two distinct
          // right rows. Like an admitted cycle, that defeats the calculation: no result, no links.
          if (!r.ok && r.reason === "ambiguous") {
            c.ambiguities++;
            no();
          }
          if (!r.ok) throw new Error("a checked operation refused its checked bindings");
          const kind = ins.operation as "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk";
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

  // 3. Every supplied entry answers some use, and a pair only an entry with a strict use
  // (docs/alg2/3-64-ready.md: a surplus pair beside probe uses alone is refused).
  for (let e = 0; e < n; e += 1) {
    c.visits++;
    if (entryCount[e] === 0) no();
    if (entryForm[e] === 0 && entryStrict[e] === 0) no();
  }

  // 4. The actual outputs, then the candidates, each record in its Text order: full typed equality.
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
    return r.kind === "call" || r.kind === "correct" ? r.ports[link.port]! : r.value;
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
  let links = 6 * useEntry.length + entryUses.length + readRuns.length + probeRuns.length + correctionRuns.length + discoveryRuns.length;
  for (const r of runs) links += r!.runs.length + r!.results.length;
  c.links += links;

  return Object.freeze({
    inputs,
    probes: Object.freeze(probeRuns),
    instances: Object.freeze(runs as InstanceRun[]),
    reads: Object.freeze(readRuns),
    corrections: Object.freeze(correctionRuns),
    discoveries: Object.freeze(discoveryRuns),
    useKind: Uint8Array.from(useKind),
    useRead: Int32Array.from(useRead),
    useKey: Int32Array.from(useKey),
    useRole: Int32Array.from(useRole),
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
  | { readonly executed: true; readonly operation: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk"; readonly value: Value; readonly run: OperationRun }
  | { readonly executed: true; readonly operation: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly executed: true; readonly operation: "call"; readonly child: number; readonly arguments: Value[]; readonly ports: Value[] }
  | { readonly executed: true; readonly operation: "correct"; readonly correction: number; readonly ports: Value[] }
  | { readonly executed: true; readonly operation: "discover"; readonly value: Value; readonly discovery: number }
  | { readonly executed: true; readonly operation: "probe"; readonly value: Value; readonly probe: number };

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
    case "probe": return { executed: true, operation: "probe", value: r.value, probe: r.probe };
    case "call": return { executed: true, operation: "call", child: r.child, arguments: r.arguments.slice(), ports: r.ports.slice() };
    case "correct": return { executed: true, operation: "correct", correction: r.correction, ports: r.ports.slice() };
    case "discover": return { executed: true, operation: "discover", value: r.value, discovery: r.discovery };
    case "values": return { executed: true, operation: "values", value: r.value, run: r.run };
    case "summarize": return { executed: true, operation: "summarize", value: r.value, run: r.run };
    default: return { executed: true, operation: r.kind, value: r.value, run: r.run };
  }
}

/**
 * The List and Set item links of value argument `argument` of call instruction k of the parent instance
 * (docs/alg2/3-54-call-items.md), in the numbering of calculationInputs (only demanded instances).
 * Checked in order: the calculation, then the meter (TypeError); the instance, the instruction,
 * that it is a call and the argument's position in the imported parameter sequence (RangeError); a
 * relation argument (TypeError). An idle call gives null with no evaluation and no charge.
 * Otherwise one evaluation of the written expression in the caller on the values this calculation
 * bound from the received Basis (a root parameter the Basis leaves out stays a hole the argument
 * never reads), under the call argument rules of prepareArgumentItems of ../value.ts. Nothing of
 * the calculation changes and no relation, read or child is visited.
 */
export function calculationArgumentItems(
  x: BasisCalculation, instance: number, k: number, argument: number, meter: ExpressionWork = new ExpressionWork(),
): ItemInspection<"call"> | null {
  const s = stateOf(x);
  ExpressionWork.valueMeter(meter);
  const inst = s.instances[position(instance, s.instances.length)]!;
  const inputs = inputsStateFor(calculationKey, s.inputs);
  const st = inputs.bodies[inputs.instances[instance]!.body]!.state;
  const at = position(k, st.instructions.length);
  const c = st.instructions[at]!.call;
  if (c === null) throw new RangeError("the instruction is not a call");
  const a = c.arguments[position(argument, c.arguments.length)]!;
  if (a.expression === null) throw new TypeError("a relation argument has an operand link, not an expression");
  if (inst.runs[at] === null) return null;
  return prepareArgumentItems(calculationKey, a.expression, boundByName(st, inst.values), meter, {
    instance, instruction: at, argument, name: a.name,
  });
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

/** Logical uses in execution order, ordinary reads and correction visits together. */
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
  if (s.useKind[at] !== 0) {
    throw new TypeError(
      "a use of a correction, discovery or probe: use calculationIncomingUse, calculationEndpointUse, calculationSourceUse, calculationDiscoveryUse or calculationProbeUse",
    );
  }
  const read = s.reads[s.useRead[at]!]!;
  const key = s.useKey[at]!;
  const member = s.useMember[at]!;
  return {
    read: s.useRead[at]!, key, member, component: read.members[member]!, entry: s.useEntry[at]!,
    rows: read.union.sizes[key * read.members.length + member]!,
  };
}
/** The probes in execution order (docs/alg2/3-64-ready.md). */
export function calculationProbes(x: BasisCalculation): number { return stateOf(x).probes.length; }

export interface CalculationProbeFields {
  readonly instance: number;
  readonly instruction: number;
  /** The local slot of the instance and its projected components in slot order. */
  readonly slot: number;
  readonly components: number[];
  readonly index: IndexName;
  /** The actual typed key Set. */
  readonly keys: Value;
  /** Its logical uses: first .. first + keys × width, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  /** The 3.22 report Set and its number of reports. */
  readonly value: Value;
  readonly reports: number;
}
/** Probe p of the calculation, its uses and its report Set. A bad position throws RangeError. */
export function calculationProbe(x: BasisCalculation, p: number): CalculationProbeFields {
  const s = stateOf(x).probes;
  const r = s[strictAt(p, s.length)]!;
  return {
    instance: r.instance, instruction: r.instruction, slot: r.slot, components: r.members.slice(), index: r.index, keys: r.keys, first: r.first,
    uses: r.demands.length, value: r.value, reports: r.demands.length,
  };
}
/** The use behind report `row` of probe p: its local demand i × width + j is use first + demand. */
export function calculationProbeReport(x: BasisCalculation, p: number, row: number): { readonly use: number; readonly key: number; readonly member: number } {
  const s = stateOf(x).probes;
  const r = s[strictAt(p, s.length)]!;
  const d = r.demands[strictAt(row, r.demands.length)]!;
  const w = r.members.length;
  return { use: r.first + d, key: Math.floor(d / w), member: d % w };
}

export interface CalculationProbeUseFields {
  readonly probe: number;
  /** The key's position in the typed key Set, the slot position and its projected component. */
  readonly key: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and its form there: the pair, the digest or null. */
  readonly entry: number;
  readonly form: "rows" | "commitment" | "unavailable";
  /** The report row it produced. */
  readonly report: number;
}
/** A probe use (docs/alg2/3-64-ready.md). Any other use throws TypeError. A probe exposes no row link. */
export function calculationProbeUse(x: BasisCalculation, u: number): CalculationProbeUseFields {
  const s = stateOf(x);
  const at = strictAt(u, s.useEntry.length);
  if (s.useKind[at] !== 5) throw new TypeError("not a probe use: use calculationUse or the use of its kind");
  const r = s.probes[s.useRead[at]!]!;
  const key = s.useKey[at]!;
  const member = s.useMember[at]!;
  const report = r.rowOf[key * r.members.length + member]!;
  const e = s.useEntry[at]!;
  const form = basisRequest(inputsStateFor(calculationKey, s.inputs).basis, e).response.form;
  return { probe: s.useRead[at]!, key, member, component: r.members[member]!, entry: e, form, report };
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

// ---------------------------------------------------------------------------------------------
// Inspection of corrections (docs/alg2/4-13-incoming.md, "Links and work")

const USE_KINDS = Object.freeze(["read", "incoming", "endpoint", "source", "discovery", "probe"] as const);
/**
 * Whether use u belongs to an ordinary read, to a correction visit, to an endpoint or source read of
 * a correction, to a discovery (docs/alg2/3-62-echoes.md) or to a probe (docs/alg2/3-64-ready.md).
 */
export function calculationUseKind(x: BasisCalculation, u: number): "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe" {
  const s = stateOf(x);
  return USE_KINDS[s.useKind[position(u, s.useEntry.length)]!]!;
}

export interface CalculationIncomingUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** The local slot S. */
  readonly slot: number;
  /** The target's visit, the generating role row, the slot position and its projected component. */
  readonly visit: number;
  readonly role: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** An incoming use of a correction. An ordinary read's use throws TypeError (use calculationUse). */
export function calculationIncomingUse(x: BasisCalculation, u: number): CalculationIncomingUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 1) throw new TypeError("not an incoming use: use calculationUse, calculationEndpointUse or calculationSourceUse");
  const k = s.corrections[s.useRead[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, slot: k.S, visit: s.useKey[at]!, role: s.useRole[at]!,
    member, component: k.components[0]![member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The corrections executed, in execution order. */
export function calculationCorrections(x: BasisCalculation): number { return stateOf(x).corrections.length; }

function correctionOf(x: BasisCalculation, c: number): CorrectionRun {
  const s = stateOf(x).corrections;
  return s[position(c, s.length)]!;
}

export interface CalculationCorrectionFields {
  readonly instance: number;
  readonly instruction: number;
  /** The operand links of D and roles, then of each exists or correlate operand in appearance order, as checked. */
  readonly operands: CheckedLink[];
  /** Local slot ordinals and projected components of S, H and P. */
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly components: { readonly S: number[]; readonly H: number[]; readonly P: number[] };
  /** The actual D and roles. */
  readonly seeds: Value;
  readonly roles: Value;
  /** The checked rule, and the parameters actually bound in name order: an absent root parameter is left out. */
  readonly rule: CheckedRule;
  readonly parameters: (readonly [name: string, value: Value])[];
  /** The endpoint weights of the rule (sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8) and its endpoint reads. */
  readonly mask: number;
  readonly endpointReads: number;
  /** Whether the rule has a pointer site, and its source reads. */
  readonly pointers: boolean;
  readonly sourceReads: number;
  /** Reached Refs (seeds first), visits made, pairs judged, the first component use and the number
   * of component uses, incoming, endpoint and source ones together. */
  readonly reached: number;
  readonly seedCount: number;
  readonly visits: number;
  readonly pairs: number;
  readonly first: number;
  readonly uses: number;
  /** survivors, causes and decisions. */
  readonly ports: Value[];
}
export function calculationCorrection(x: BasisCalculation, c: number): CalculationCorrectionFields {
  const k = correctionOf(x, c);
  return {
    instance: k.instance, instruction: k.instruction, operands: k.operands.slice(), slots: { S: k.S, H: k.H, P: k.P },
    components: { S: k.components[0]!.slice(), H: k.components[1]!.slice(), P: k.components[2]!.slice() },
    seeds: k.seeds, roles: k.roles, rule: k.rule, parameters: k.parameters.map(([n, v]) => [n, v] as const),
    mask: k.mask, endpointReads: k.endpointReads.length, pointers: k.pointers, sourceReads: k.sourceReads.length, reached: k.reached.length, seedCount: k.seedCount, visits: k.visits, pairs: k.pairs.length, first: k.first, uses: k.sizes.length,
    ports: k.ports.slice(),
  };
}

export interface CalculationVertexFields {
  /** A fresh copy of the reached Ref. */
  readonly ref: Uint8Array;
  readonly seed: boolean;
  /** The pair that first reached it, or null for a seed. */
  readonly reachedBy: number | null;
  /** Whether it was visited, its incoming uses first .. first + uses (an unvisited Ref has the
   * correction's first use and none) and its pairs [pairsStart, pairsEnd). */
  readonly visited: boolean;
  readonly first: number;
  readonly uses: number;
  readonly pairsStart: number;
  readonly pairsEnd: number;
  /** Its causes row and whether it stands. */
  readonly cause: number;
  readonly standing: boolean;
}
/** Reached vertex v of correction c, in traversal order. */
export function calculationVertex(x: BasisCalculation, c: number, v: number): CalculationVertexFields {
  const k = correctionOf(x, c);
  const at = position(v, k.reached.length);
  const visited = at < k.visits;
  const per = k.roleCount * k.components[0]!.length;
  const by = k.reachedBy[at]!;
  return {
    ref: copy(k.reached[at]!), seed: at < k.seedCount, reachedBy: by < 0 ? null : by, visited,
    first: visited ? k.visitFirst[at]! : k.first, uses: visited ? per : 0,
    pairsStart: visited ? k.visitPairs[at]! : 0, pairsEnd: visited ? k.visitPairs[at + 1]! : 0,
    cause: k.vertexCause[at]!, standing: k.standing[at] === 1,
  };
}

export interface CalculationPairFields {
  /** The visit of its target and the reached vertex of its source, or null if never reached. */
  readonly visit: number;
  readonly sourceVertex: number | null;
  /** Fresh copies of both Refs and the checked resolved pair record of the rule's pair type. */
  readonly source: Uint8Array;
  readonly target: Uint8Array;
  readonly pair: Value;
  /** The endpoint read answering each field in field order (sourceHeader, sourceSigners,
   * targetHeader, targetSigners), null for a field the rule does not select. */
  readonly reads: (number | null)[];
  /** The source read behind its pointer sites, or null for a rule without one: no source question. */
  readonly sourceRead: number | null;
  /** Distinct members of its incoming group. */
  readonly members: number;
  /** Every test's outcome, the first true test or null for the fallback, and the disposition. */
  readonly tests: boolean[];
  readonly winner: number | null;
  readonly disposition: RuleDisposition;
  /** Admitted (dispute or suppress), effective, whether it first reached its source, and its decisions row. */
  readonly admitted: boolean;
  readonly effective: boolean;
  readonly reaches: boolean;
  readonly decision: number;
}
/** Pair p of correction c, in encounter order. */
export function calculationPair(x: BasisCalculation, c: number, p: number): CalculationPairFields {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const r = k.pairs[at]!;
  const sv = k.pairSource[at]!;
  return {
    visit: r.visit, sourceVertex: sv < 0 ? null : sv, source: copy(r.judged.source), target: copy(k.reached[r.visit]!), pair: r.judged.pair,
    reads: Array.from(k.pairFields.subarray(4 * at, 4 * at + 4), (e) => (e < 0 ? null : e)),
    sourceRead: k.pairSources[at]! < 0 ? null : k.pairSources[at]!,
    members: r.judged.members.length, tests: r.judged.outcomes.slice(), winner: r.judged.winner < 0 ? null : r.judged.winner,
    disposition: r.judged.disposition, admitted: r.judged.disposition !== "ignore", effective: k.pairEffective[at] === 1, reaches: r.reaches,
    decision: k.pairDecision[at]!,
  };
}

/** One exists site of pair p (docs/alg2/3-48-program-grants.md, "Follow demand in both directions"). */
export interface CalculationExistsFields {
  /** The operand position in the correction (2 + appearance), its checked link and its actual Value. */
  readonly operand: number;
  readonly link: CheckedLink;
  readonly rows: Value;
  /** The typed key E of the pair, kept on a miss. */
  readonly key: Value;
  /** Zero-based positions in the operand relation: the complete equal group and the hits among it. */
  readonly group: number[];
  readonly hits: number[];
}
/**
 * Exists site `site` of test `test` at pair p of correction c, or null for a site of another kind.
 * Direct reads of what the calculation retained: the operand link and Value of this instance, the
 * key, the group and the hits. Bad positions throw RangeError and a forged handle TypeError.
 */
export function calculationExists(x: BasisCalculation, c: number, p: number, test: number, site: number): CalculationExistsFields | null {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const found = calculationExistsSite(k.rule, r.judged, test, site);
  if (found === null) return null;
  return {
    operand: 2 + found.operand, link: k.operands[2 + found.operand]!, rows: k.relations[found.operand]!, key: found.key, group: found.group,
    hits: found.hits,
  };
}
/** Row `row` of the operand of exists site `site` at pair p, hit, miss or never requested: the row and
 * its typed key F as the calculation computed it. A row outside the relation throws RangeError, a site
 * of another kind TypeError. */
export function calculationExistsRow(x: BasisCalculation, c: number, p: number, test: number, site: number, row: number): { readonly row: Value; readonly key: Value } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationExistsRow0(k.rule, r.judged, test, site, row);
}

/** One correlate site of pair p (docs/alg2/3-49-program-correlate.md, "One read can give different witnesses"). */
export interface CalculationCorrelateFields {
  /** The operand position in the correction (2 + appearance), its checked link and its actual Value. */
  readonly operand: number;
  readonly link: CheckedLink;
  readonly rows: Value;
  /** The pair's source read in this correction (calculationSourceRead), whose union rows i address. */
  readonly read: number;
  /** Rows of that union and of the operand. */
  readonly sources: number;
  readonly size: number;
  /** Every satisfying combination [i, j] in i then j order: i a union row of the read, j a zero-based
   * position in the operand. Copies of one row in several stores give one i. */
  readonly combinations: [number, number][];
  /** Each union row with at least one combination, once, ascending. */
  readonly pointers: number[];
}
/**
 * Correlate site `site` of test `test` at pair p of correction c, or null for a site of another kind.
 * Direct reads of what the calculation retained: the operand link and Value of this instance, the
 * pair's source read and every hit. calculationCorrelatePointer gives each union row's key, group and
 * hits; calculationSourceRow its copies. Bad positions throw RangeError and a forged handle TypeError.
 */
export function calculationCorrelate(x: BasisCalculation, c: number, p: number, test: number, site: number): CalculationCorrelateFields | null {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const r = k.pairs[at]!;
  const found = calculationCorrelateSite(k.rule, r.judged, test, site);
  if (found === null) return null;
  return {
    operand: 2 + found.operand, link: k.operands[2 + found.operand]!, rows: k.relations[found.operand]!, read: k.pairSources[at]!,
    sources: found.sources, size: found.size, combinations: found.combinations, pointers: found.witnesses,
  };
}
/** Union row i of the source read of pair p at correlate site `site`, hit or miss: its typed key E, the
 * complete equal group and the hits, as positions in the operand. A row outside the union throws
 * RangeError, a site of another kind TypeError. */
export function calculationCorrelatePointer(x: BasisCalculation, c: number, p: number, test: number, site: number, i: number):
  { readonly key: Value; readonly group: number[]; readonly hits: number[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationCorrelatePointer0(k.rule, r.judged, test, site, i);
}
/** Row j of the operand of correlate site `site` at pair p, hit, miss or never requested: the row and
 * its typed key F as the calculation computed it. A row outside the relation throws RangeError, a site
 * of another kind TypeError. */
export function calculationCorrelateRow(x: BasisCalculation, c: number, p: number, test: number, site: number, j: number):
  { readonly row: Value; readonly key: Value } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  return calculationCorrelateRow0(k.rule, r.judged, test, site, j);
}

/**
 * The item links of the outer expression of test `test` at pair p of correction c
 * (docs/alg2/3-55-rule-items.md), in the numbering of calculationPair, on the received inputs. Checked
 * in order: the calculation, the meter and the limits (TypeError), the correction, the pair and the
 * test (RangeError). See judgmentTestItems of ../value.ts.
 */
export function calculationTestItems(
  x: BasisCalculation, c: number, p: number, test: number, meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> {
  const cs = stateOf(x).corrections;
  const budget = calculationRuleBudget(calculationKey, meter, limits);
  const ci = position(c, cs.length);
  const k = cs[ci]!;
  const at = position(p, k.pairs.length);
  return calculationRuleTest(calculationKey, k.rule, k.pairs[at]!.judged, { correction: ci, pair: at, instance: k.instance, instruction: k.instruction }, budget, test);
}

/**
 * The item links of one root of site `site` of test `test` at pair p of correction c
 * (docs/alg2/3-55-rule-items.md) on the row its form saw in this calculation, or null for a
 * predicate coordinate in range but outside the equal group. Checked in order: the calculation, the
 * meter and the limits (TypeError), the correction and the pair (RangeError), then as
 * judgmentSiteItems of ../value.ts: test and site (RangeError), root (TypeError), the coordinates'
 * arity (TypeError) and each coordinate (RangeError).
 */
export function calculationSiteItems(
  x: BasisCalculation, c: number, p: number, test: number, site: number, root: RuleRoot, coordinates: readonly number[],
  meter: ExpressionWork = new ExpressionWork(), limits: RuleLimits = RULE_LIMITS,
): ItemInspection<"rule"> | null {
  const cs = stateOf(x).corrections;
  const budget = calculationRuleBudget(calculationKey, meter, limits);
  const ci = position(c, cs.length);
  const k = cs[ci]!;
  const at = position(p, k.pairs.length);
  return calculationRuleSite(
    calculationKey, k.rule, k.pairs[at]!.judged, { correction: ci, pair: at, instance: k.instance, instruction: k.instruction }, budget,
    test, site, root, coordinates,
  );
}

/** Member m of pair p: its Pointer and every contributor (use, local row) in encounter order. */
export function calculationMember(x: BasisCalculation, c: number, p: number, m: number): { readonly pointer: Value; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const at = position(m, r.judged.members.length);
  const out: { use: number; row: number }[] = [];
  for (let i = r.judged.starts[at]!; i < r.judged.starts[at + 1]!; i += 1) out.push({ use: r.uses[i]!, row: r.judged.rows[i]! });
  return { pointer: r.judged.members[at]!, contributors: out };
}

/** The positions satisfying site `site` of test `test` at pair p, ascending, in the site's own domain:
 * members of the pair's group at a matching site, union rows of its source read at a pointer site. */
export function calculationHits(x: BasisCalculation, c: number, p: number, test: number, site: number): number[] {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const t = position(test, k.base.length - 1);
  const at = position(site, k.base[t + 1]! - k.base[t]!);
  return r.judged.hits[k.base[t]! + at]!.slice();
}

/** Row `row` of the response of incoming use u: its correction, pair and member. */
export function calculationIncomingRow(x: BasisCalculation, u: number, row: number): { readonly correction: number; readonly pair: number; readonly member: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 1) throw new TypeError("not an incoming use: use calculationContributors or calculationEndpointRow");
  const k = s.corrections[s.useRead[at]!]!;
  const local = at - k.first;
  const start = k.rowStarts[local]!;
  const i = start + position(row, k.rowStarts[local + 1]! - start);
  return { correction: s.useRead[at]!, pair: k.rowPair[i]!, member: k.rowMember[i]! };
}

export interface CalculationCauseFields {
  /** Its reached vertex, a fresh copy of the target and whether it stands. */
  readonly vertex: number;
  readonly target: Uint8Array;
  readonly standing: boolean;
  /** The decisions row behind each suppressors element and each disputes element, in element order. */
  readonly suppressors: number[];
  readonly disputes: number[];
  /** Every decisions row at this target, ascending, ignored and ineffective ones included. */
  readonly decisions: number[];
}
/** Causes row `row` of correction c, in typed result order. */
export function calculationCause(x: BasisCalculation, c: number, row: number): CalculationCauseFields {
  const k = correctionOf(x, c);
  const at = position(row, k.causeVertex.length);
  const v = k.causeVertex[at]!;
  const lo = k.effStarts[v]!;
  const mid = lo + k.split[v]!;
  const hi = k.effStarts[v + 1]!;
  const rows = (from: number, to: number) => Array.from(k.effective.subarray(from, to), (pair) => k.pairDecision[pair]!);
  const decisions = v < k.visits ? Array.from(k.visitDecisions.subarray(k.visitPairs[v], k.visitPairs[v + 1])) : [];
  return { vertex: v, target: copy(k.reached[v]!), standing: k.standing[v] === 1, suppressors: rows(lo, mid), disputes: rows(mid, hi), decisions };
}

/** Decisions row `row` of correction c, in typed result order: its pair. */
export function calculationDecision(x: BasisCalculation, c: number, row: number): number {
  const k = correctionOf(x, c);
  return k.decisionPair[position(row, k.decisionPair.length)]!;
}

// ---------------------------------------------------------------------------------------------
// Inspection of endpoint fields (docs/alg2/4-14-endpoints.md, "Inspection")

const FIELDS = Object.freeze(["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"] as const);
export type EndpointField = (typeof FIELDS)[number];

function endpointReadOf(k: CorrectionRun, r: unknown): EndpointReadRun {
  return k.endpointReads[position(r, k.endpointReads.length)]!;
}

/**
 * Field f (0 sourceHeader, 1 sourceSigners, 2 targetHeader, 3 targetSigners) of pair p of
 * correction c: unselected, or the endpoint read answering it and the shared Value it supplied,
 * None and the empty Set included.
 */
export function calculationPairField(x: BasisCalculation, c: number, p: number, f: number):
  { readonly selected: false; readonly field: EndpointField } | { readonly selected: true; readonly field: EndpointField; readonly read: number; readonly value: Value } {
  const k = correctionOf(x, c);
  const at = position(p, k.pairs.length);
  const e = position(f, 4);
  const r = k.pairFields[4 * at + e]!;
  if (r < 0) return { selected: false, field: FIELDS[e]! };
  return { selected: true, field: FIELDS[e]!, read: r, value: k.endpointReads[r]!.projection.value };
}

export interface CalculationEndpointUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** Its endpoint read within the correction, that read's index and local slot (H or P). */
  readonly read: number;
  readonly index: "body" | "proof";
  readonly slot: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** An endpoint use of a correction. Any other use throws TypeError. */
export function calculationEndpointUse(x: BasisCalculation, u: number): CalculationEndpointUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 2) throw new TypeError("not an endpoint use: use calculationUse or calculationIncomingUse");
  const k = s.corrections[s.useRead[at]!]!;
  const r = k.endpointReads[s.useKey[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, read: s.useKey[at]!, index: r.index, slot: r.slot,
    member, component: r.components[member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The endpoint reads of correction c, in first-use order. */
export function calculationEndpointReads(x: BasisCalculation, c: number): number {
  return correctionOf(x, c).endpointReads.length;
}

export interface CalculationEndpointReadFields {
  readonly index: "body" | "proof";
  /** A fresh copy of the Ref asked about. */
  readonly ref: Uint8Array;
  /** The local slot, its projected components, and the read's global uses first .. first + width. */
  readonly slot: number;
  readonly components: number[];
  readonly first: number;
  readonly width: number;
  /** The global uses whose component answered with no row, in slot order. */
  readonly misses: number[];
  /** The one-key response union, its distinct rows and its contributor pairs. */
  readonly union: Value;
  readonly rows: number;
  readonly contributions: number;
  /** The projected field Value and its elements (0 or 1 for a Header, one per signer). */
  readonly value: Value;
  readonly elements: number;
  /** Every (pair, field) it answers, in encounter then field order, both uses of a self-pair included. */
  readonly answers: { readonly pair: number; readonly field: EndpointField }[];
}
/** Endpoint read r of correction c. */
export function calculationEndpointRead(x: BasisCalculation, c: number, r: number): CalculationEndpointReadFields {
  const k = correctionOf(x, c);
  const read = endpointReadOf(k, r);
  const w = read.components.length;
  return {
    index: read.index, ref: copy(read.ref), slot: read.slot, components: read.components.slice(), first: read.first, width: w, misses: read.misses.slice(),
    union: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length,
    value: read.projection.value, elements: read.projection.starts.length - 1,
    answers: Array.from(read.answers, (a) => ({ pair: a >> 2, field: FIELDS[a & 3]! })),
  };
}

/** Follow a local response row of global endpoint use u back to its union row and projected element. */
export function calculationEndpointContributor(x: BasisCalculation, u: number, row: number):
  { readonly correction: number; readonly read: number; readonly unionRow: number; readonly element: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 2) throw new TypeError("expected an endpoint use");
  const correction = s.useRead[at]!;
  const read = s.useKey[at]!;
  const r = s.corrections[correction]!.endpointReads[read]!;
  const rows = r.unionRows[s.useMember[at]!]!;
  const unionRow = rows[position(row, rows.length)]!;
  return { correction, read, unionRow, element: r.projection.rowElements[unionRow]! };
}

/** The union rows behind element el of endpoint read r (Some at 0, or a signer in Set order), ascending. */
export function calculationEndpointElement(x: BasisCalculation, c: number, r: number, el: number): number[] {
  const read = endpointReadOf(correctionOf(x, c), r);
  const p = read.projection;
  const at = position(el, p.starts.length - 1);
  return Array.from(p.rows.subarray(p.starts[at]!, p.starts[at + 1]!));
}

/** Union row `row` of endpoint read r: its element and every contributor (global use, local row), by use then row. */
export function calculationEndpointRow(x: BasisCalculation, c: number, r: number, row: number):
  { readonly element: number; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const read = endpointReadOf(correctionOf(x, c), r);
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let q = u.starts[at]!; q < u.starts[at + 1]!; q += 1) out.push({ use: read.first + u.demands[q]!, row: u.rows[q]! });
  return { element: read.projection.rowElements[at]!, contributors: out };
}

// ---------------------------------------------------------------------------------------------
// Inspection of source pointers (docs/alg2/4-15-source-pointers.md, "What a recipient can follow")

function sourceReadOf(k: CorrectionRun, r: unknown): SourceReadRun {
  return k.sourceReads[position(r, k.sourceReads.length)]!;
}

/**
 * Site `site` of test `test` at pair p of correction c: its kind, read from the checked plan, and
 * its hits in ascending order in its own domain, the empty list included. A matching hit is a
 * member of the pair's group (calculationMember); a pointer hit is a union row of the pair's source
 * read (calculationSourceRow).
 */
export function calculationSite(x: BasisCalculation, c: number, p: number, test: number, site: number): { readonly kind: SiteKind; readonly hits: number[] } {
  const k = correctionOf(x, c);
  const r = k.pairs[position(p, k.pairs.length)]!;
  const t = position(test, k.base.length - 1);
  const at = position(site, k.base[t + 1]! - k.base[t]!);
  return { kind: ruleSite(k.rule, t, at), hits: r.judged.hits[k.base[t]! + at]!.slice() };
}

export interface CalculationSourceUseFields {
  readonly correction: number;
  readonly instance: number;
  readonly instruction: number;
  /** Its source read within the correction and the local slot S. */
  readonly read: number;
  readonly slot: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
/** A source use of a correction. Any other use throws TypeError. */
export function calculationSourceUse(x: BasisCalculation, u: number): CalculationSourceUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 3) throw new TypeError("not a source use: use calculationUse, calculationIncomingUse or calculationEndpointUse");
  const k = s.corrections[s.useRead[at]!]!;
  const member = s.useMember[at]!;
  return {
    correction: s.useRead[at]!, instance: k.instance, instruction: k.instruction, read: s.useKey[at]!, slot: k.S,
    member, component: k.components[0]![member]!, entry: s.useEntry[at]!, rows: k.sizes[at - k.first]!,
  };
}

/** The source reads of correction c, in first-need order. */
export function calculationSourceReads(x: BasisCalculation, c: number): number {
  return correctionOf(x, c).sourceReads.length;
}

export interface CalculationSourceReadFields {
  /** A fresh copy of the Ref n asked about. */
  readonly ref: Uint8Array;
  /** The local slot S, its projected components, and the read's global uses first .. first + width. */
  readonly slot: number;
  readonly components: number[];
  readonly first: number;
  readonly width: number;
  /** The global uses whose component answered with no row, in slot order. */
  readonly misses: number[];
  /** The keyed response union, its distinct rows and its contributor pairs. */
  readonly union: Value;
  readonly rows: number;
  readonly contributions: number;
  /** Every pair using it, in encounter order. */
  readonly pairs: number[];
}
/** Source read r of correction c. */
export function calculationSourceRead(x: BasisCalculation, c: number, r: number): CalculationSourceReadFields {
  const k = correctionOf(x, c);
  const read = sourceReadOf(k, r);
  const S = k.components[0]!;
  return {
    ref: copy(read.ref), slot: k.S, components: S.slice(), first: read.first, width: S.length, misses: read.misses.slice(),
    union: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length, pairs: Array.from(read.pairs),
  };
}

/** Union row `row` of source read r: its Pointer and every contributor (global use, local row), by use then row. */
export function calculationSourceRow(x: BasisCalculation, c: number, r: number, row: number):
  { readonly pointer: Value; readonly contributors: { readonly use: number; readonly row: number }[] } {
  const read = sourceReadOf(correctionOf(x, c), r);
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let q = u.starts[at]!; q < u.starts[at + 1]!; q += 1) out.push({ use: read.first + u.demands[q]!, row: u.rows[q]! });
  return { pointer: read.source.pointers[at]!, contributors: out };
}

/** Follow a local response row of global source use u back to its correction, source read and union row. */
export function calculationSourceContributor(x: BasisCalculation, u: number, row: number):
  { readonly correction: number; readonly read: number; readonly unionRow: number } {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 3) throw new TypeError("expected a source use");
  const correction = s.useRead[at]!;
  const read = s.useKey[at]!;
  const rows = s.corrections[correction]!.sourceReads[read]!.unionRows[s.useMember[at]!]!;
  return { correction, read, unionRow: rows[position(row, rows.length)]! };
}

// ---------------------------------------------------------------------------------------------
// Discoveries (docs/alg2/3-62-echoes.md). Discovery d's uses are first .. first + demands, local
// demand (visit × r + role) × |S| + j at use first + demand. Direct lookups; fresh copies.

/** The discoveries executed, in execution order. */
export function calculationDiscoveries(x: BasisCalculation): number { return stateOf(x).discoveries.length; }

export interface CalculationDiscoveryFields {
  readonly instance: number;
  readonly instruction: number;
  /** K then roles. */
  readonly operands: CheckedLink[];
  /** The local slot S and its projected components in slot order. */
  readonly slot: number;
  readonly components: number[];
  readonly seeds: Value;
  readonly roles: Value;
  /** Set({ref Ref}) of every Ref reached on the received rows, seeds included. */
  readonly reached: Value;
  /** The Set(Pointer) result. */
  readonly value: Value;
  readonly visits: number;
  readonly roleCount: number;
  /** Its uses are first .. first + demands. */
  readonly first: number;
  readonly demands: number;
  readonly rows: number;
  readonly contributions: number;
  /** The pinned mode (docs/alg2/3-63-inside.md) and, for whole-and-parts, its targets over all visits. */
  readonly mode: "whole" | "whole-and-parts";
  readonly targets: number;
}

function discoveryOf(x: BasisCalculation, d: number): DiscoveryRun {
  const s = stateOf(x);
  return s.discoveries[position(d, s.discoveries.length)]!;
}

export function calculationDiscovery(x: BasisCalculation, d: number): CalculationDiscoveryFields {
  const k = discoveryOf(x, d);
  return {
    instance: k.instance, instruction: k.instruction, operands: k.operands.slice(), slot: k.S, components: k.components.slice(), seeds: k.seeds,
    roles: k.roles, reached: k.reached, value: k.union.value, visits: k.visits, roleCount: k.roleCount, first: k.first,
    demands: k.sizes.length, rows: k.union.starts.length - 1, contributions: k.union.demands.length, mode: k.mode,
    targets: k.parts === null ? k.visits : k.parts.positions.length,
  };
}

/** A fresh copy of the Ref of visit v, in visit order (seeds first, in typed order). */
export function calculationDiscoveryVisit(x: BasisCalculation, d: number, v: number): Uint8Array {
  const k = discoveryOf(x, d);
  return new Uint8Array(k.order[position(v, k.visits)]!);
}

export interface CalculationDiscoveryUseFields {
  readonly discovery: number;
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  /** Its local demand, visit, role row, slot position and projected component. */
  readonly demand: number;
  readonly visit: number;
  readonly role: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
export function calculationDiscoveryUse(x: BasisCalculation, u: number): CalculationDiscoveryUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 4) throw new TypeError("not a discovery use: use calculationUseKind first");
  const k = s.discoveries[s.useRead[at]!]!;
  if (k.parts !== null) throw new TypeError("a use of a whole-and-parts discovery: use calculationPartsUse");
  const member = s.useMember[at]!;
  return {
    discovery: s.useRead[at]!, instance: k.instance, instruction: k.instruction, slot: k.S, demand: at - k.first, visit: s.useKey[at]!,
    // A whole discovery's union holds every local demand's response in demand order.
    role: s.useRole[at]!, member, component: k.components[member]!, entry: s.useEntry[at]!, rows: k.union.sizes[at - k.first]!,
  };
}

/** The (use, local row) contributors of result row `row` of discovery d, in use order. */
export function calculationDiscoveryContributors(x: BasisCalculation, d: number, row: number): { readonly use: number; readonly row: number }[] {
  const k = discoveryOf(x, d);
  const r = position(row, k.union.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let p = k.union.starts[r]!; p < k.union.starts[r + 1]!; p += 1) out.push(Object.freeze({ use: k.first + k.pairDemands[p]!, row: k.union.rows[p]! }));
  return out;
}

/** Uses with empty responses in ascending order, optionally restricted to one index. */
export function calculationDiscoveryMisses(x: BasisCalculation, d: number, index?: "pointers" | "incoming"): number[] {
  const k = discoveryOf(x, d);
  if (index === undefined) return k.misses.map((p) => k.first + p);
  if (index !== "pointers" && index !== "incoming") throw new TypeError("the index is pointers or incoming");
  if (k.byIndex === null && index === "pointers") return [];
  return (k.byIndex === null ? k.misses : k.byIndex[index]).map((p) => k.first + p);
}

// ---------------------------------------------------------------------------------------------
// Whole-and-parts discoveries (docs/alg2/3-63-inside.md). Local demand n of discovery d is use
// first + n; both batches of each visit count in visit order. Direct lookups over the stored
// ranges; fresh copies. A whole discovery throws TypeError; −0 or another position outside its
// list RangeError.

function strictAt(x: unknown, length: number): number {
  if (typeof x !== "number" || !Number.isInteger(x) || Object.is(x, -0) || x < 0 || x >= length) {
    throw new RangeError("a position must be an integer within the list");
  }
  return x;
}

function partsRun(x: BasisCalculation, d: number): { k: DiscoveryRun; p: PartsState } {
  const s = stateOf(x);
  const k = s.discoveries[strictAt(d, s.discoveries.length)]!;
  if (k.parts === null) throw new TypeError("a whole discovery: use the calculationDiscovery accessors");
  return { k, p: k.parts };
}

export interface CalculationPartsVisitFields {
  readonly visit: number;
  readonly ref: Uint8Array;
  /** The use of its first pointers demand, its demand count and its target count. */
  readonly first: number;
  readonly demands: number;
  readonly targets: number;
}

/** Visit v of whole-and-parts discovery d. */
export function calculationPartsVisit(x: BasisCalculation, d: number, v: number): CalculationPartsVisitFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  return {
    visit: at, ref: new Uint8Array(k.order[at]!), first: k.first + p.visitStarts[at]!, demands: p.visitStarts[at + 1]! - p.visitStarts[at]!,
    targets: p.targetStarts[at + 1]! - p.targetStarts[at]!,
  };
}

export interface CalculationPartsTargetFields {
  readonly visit: number;
  readonly target: number;
  /** The claimed position, exact; null for the whole Ref. */
  readonly position: bigint | null;
  /** Every exposing (pointers use, local row), in slot then row order. */
  readonly contributors: { readonly use: number; readonly row: number }[];
  /** The use of its first role and first component. */
  readonly first: number;
}

function partsTargetFields(k: DiscoveryRun, p: PartsState, v: number, t: number): CalculationPartsTargetFields {
  const g = p.targetStarts[v]! + t;
  const contributors: { use: number; row: number }[] = [];
  for (let i = p.exposeStarts[g]!; i < p.exposeStarts[g + 1]!; i += 1) contributors.push(Object.freeze({ use: k.first + p.exposeDemands[i]!, row: p.exposeRows[i]! }));
  const w = k.components.length;
  return { visit: v, target: t, position: p.positions[g]!, contributors, first: k.first + p.visitStarts[v]! + w + t * k.roleCount * w };
}

/** Target t of visit v: 0 is the whole Ref, 1 + e the e-th distinct claimed position in increasing order. */
export function calculationPartsTarget(x: BasisCalculation, d: number, v: number, t: number): CalculationPartsTargetFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  return partsTargetFields(k, p, at, strictAt(t, p.targetStarts[at + 1]! - p.targetStarts[at]!));
}

export interface CalculationPartsUseFields {
  readonly discovery: number;
  readonly use: number;
  readonly demand: number;
  readonly index: "pointers" | "incoming";
  readonly visit: number;
  /** For incoming: the visit's target and its position (null for the whole Ref) and the typed role position. Null for pointers. */
  readonly target: number | null;
  readonly position: bigint | null;
  readonly role: number | null;
  /** The slot position and projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}

function partsUseFields(s: CalculationState, dIndex: number, k: DiscoveryRun, p: PartsState, n: number): CalculationPartsUseFields {
  const w = k.components.length;
  const v = p.demandVisit[n]!;
  const offset = n - p.visitStarts[v]!;
  const use = k.first + n;
  const common = { discovery: dIndex, use, demand: n, visit: v, entry: s.useEntry[use]!, rows: k.sizes[n]! };
  if (offset < w) return { ...common, index: "pointers", target: null, position: null, role: null, member: offset, component: k.components[offset]! };
  const o = offset - w;
  const member = o % w;
  const tr = (o - member) / w;
  const role = tr % k.roleCount;
  const target = (tr - role) / k.roleCount;
  return { ...common, index: "incoming", target, position: p.positions[p.targetStarts[v]! + target]!, role, member, component: k.components[member]! };
}

/** Use u of a whole-and-parts discovery. Any other use throws TypeError. */
export function calculationPartsUse(x: BasisCalculation, u: number): CalculationPartsUseFields {
  const s = stateOf(x);
  const at = strictAt(u, s.useEntry.length);
  if (s.useKind[at] !== 4) throw new TypeError("not a discovery use: use calculationUseKind first");
  const dIndex = s.useRead[at]!;
  const k = s.discoveries[dIndex]!;
  if (k.parts === null) throw new TypeError("a use of a whole discovery: use calculationDiscoveryUse");
  return partsUseFields(s, dIndex, k, k.parts, at - k.first);
}

/** The pointers use of visit v at slot position j. */
export function calculationPartsPointers(x: BasisCalculation, d: number, v: number, j: number): CalculationPartsUseFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  const m = strictAt(j, k.components.length);
  return partsUseFields(stateOf(x), d, k, p, p.visitStarts[at]! + m);
}

/** The incoming use of visit v, target t, typed role position i and slot position j. */
export function calculationPartsIncoming(x: BasisCalculation, d: number, v: number, t: number, i: number, j: number): CalculationPartsUseFields {
  const { k, p } = partsRun(x, d);
  const at = strictAt(v, k.visits);
  const tt = strictAt(t, p.targetStarts[at + 1]! - p.targetStarts[at]!);
  const ii = strictAt(i, k.roleCount);
  const w = k.components.length;
  const m = strictAt(j, w);
  return partsUseFields(stateOf(x), d, k, p, p.visitStarts[at]! + w + (tt * k.roleCount + ii) * w + m);
}

/** The target exposed by row `row` of a pointers use. An incoming use throws RangeError. */
export function calculationPartsExposed(x: BasisCalculation, u: number, row: number): CalculationPartsTargetFields {
  const f = calculationPartsUse(x, u);
  if (f.index !== "pointers") throw new RangeError("an incoming use exposes no position");
  const { k, p } = partsRun(x, f.discovery);
  const kk = f.visit * k.components.length + f.member;
  const r = strictAt(row, p.rowStarts[kk + 1]! - p.rowStarts[kk]!);
  return partsTargetFields(k, p, f.visit, p.rowTargets[p.rowStarts[kk]! + r]! - p.targetStarts[f.visit]!);
}
