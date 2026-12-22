import { DiscoverWork } from "../discover-work.ts";
import { ImpliedWork } from "../implied.ts";
import { ExpressionWork, RuleWork, ValueWork } from "../../value.ts";
import { StrictWork } from "../strict.ts";
import { ProbeWork } from "../probe.ts";
import { StandingWork } from "../standing-work.ts";

export interface CalculationLimits {
  readonly occurrences: number;
  readonly operandRows: number;
  readonly resultNodes: number;
  readonly reads: number;
  readonly widths: number;
  readonly uses: number;
  readonly keyOctets: number;
  readonly ruleSteps: number;
  readonly ruleComponents: number;
  readonly ruleUnits: number;
  readonly reached: number;
  readonly members: number;
  readonly pairs: number;
  readonly outputNodes: number;
  readonly unionNodes: number;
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

  get value() { return this.#value; }
  get expression() { return this.#expression; }
  get strict() { return this.#strict; }
  get rule() { return this.#rule; }
  get standing() { return this.#standing; }
  get discover() { return this.#discover; }
  get discoveries() { return this.#counts.discoveries; }
  get discoveryVisits() { return this.#counts.discoveryVisits; }
  get discoveryReserved() { return this.#counts.discoveryReserved; }
  get discoveryUses() { return this.#counts.discoveryUses; }
  get discoveryRows() { return this.#counts.discoveryRows; }
  get discoveryLinks() { return this.#counts.discoveryLinks; }
  get discoveryPointers() { return this.#counts.discoveryPointers; }
  get discoveryPointerRows() { return this.#counts.discoveryPointerRows; }
  get discoveryPositions() { return this.#counts.discoveryPositions; }
  get discoveryComparisons() { return this.#counts.discoveryComparisons; }
  get probeSteps() { return this.#counts.probeSteps; }
  get probeUses() { return this.#counts.probeUses; }
  get probeReports() { return this.#counts.probeReports; }
  get probeNodes() { return this.#counts.probeNodes; }
  get probeLinks() { return this.#counts.probeLinks; }
  get probe() { return this.#probe; }
  get calculations() { return this.#counts.calculations; }
  get described() { return this.#counts.described; }
  get negatives() { return this.#counts.negatives; }
  get stops() { return this.#counts.stops; }
  get scanned() { return this.#counts.scanned; }
  get entries() { return this.#counts.entries; }
  get entryOctets() { return this.#counts.entryOctets; }
  get groups() { return this.#counts.groups; }
  get copiedOctets() { return this.#counts.copiedOctets; }
  get instances() { return this.#counts.instances; }
  get instructions() { return this.#counts.instructions; }
  get calls() { return this.#counts.calls; }
  get relationArguments() { return this.#counts.relationArguments; }
  get valueArguments() { return this.#counts.valueArguments; }
  get results() { return this.#counts.results; }
  get operandRows() { return this.#counts.operandRows; }
  get reads() { return this.#counts.reads; }
  get widths() { return this.#counts.widths; }
  get reserved() { return this.#counts.reserved; }
  get keys() { return this.#counts.keys; }
  get keyOctets() { return this.#counts.keyOctets; }
  get encodedOctets() { return this.#counts.encodedOctets; }
  get lookups() { return this.#counts.lookups; }
  get probes() { return this.#counts.probes; }
  get comparedOctets() { return this.#counts.comparedOctets; }
  get hits() { return this.#counts.hits; }
  get reuses() { return this.#counts.reuses; }
  get misses() { return this.#counts.misses; }
  get unions() { return this.#counts.unions; }
  get visits() { return this.#counts.visits; }
  get fields() { return this.#counts.fields; }
  get links() { return this.#counts.links; }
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
  get ambiguities() { return this.#counts.ambiguities; }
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
