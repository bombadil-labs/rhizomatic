// The ceilings and the meter of a Basis calculation: spec/alg2/14-basis.md §4.

import { DiscoverWork } from "../discover-work.ts";
import { ImpliedWork } from "../implied.ts";
import { ExpressionWork, RuleWork, ValueWork } from "../../value.ts";
import { StrictWork } from "../strict.ts";
import { ProbeWork } from "../probe.ts";
import { StandingWork } from "../standing-work.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one calculation, inclusive. The program budgets are those of one program
 * run (PROGRAM_LIMITS of ../program.ts) shared by every call; steps, slot positions and uses are
 * the strict-read reservations of the runner's sequence, a correction taking one step of the same
 * sixteen; key octets bound the embedded key pairs charged per logical use. The rule allowances
 * are one each for every pair and correction of the calculation (docs/alg2/3-45-shared-evidence.md);
 * the reached Set, group, pair and output ceilings hold per correction. The 4.11 instance ceiling
 * has already bounded the expansion. Written out: this module and ../../value.ts import each other.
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
export type Counters = ReturnType<typeof counters>;
export let countsOf: (meter: unknown) => Counters;
export let metersOf: (meter: CalculationWork) => {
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
