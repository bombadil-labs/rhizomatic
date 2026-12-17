// Counts for whole discovery (docs/alg2/3-26-whole.md) and whole-and-parts discovery
// (docs/alg2/3-27-parts.md). The traversal is in ./discover.ts and
// ./decisions.ts, the result in ../discover.ts and the union constructor in ../value.ts. Only
// those write these counts; no decision reads them. The 3.20 joint totals, lookups,
// verifications and decodes stay on the DemandsWork meter.
// Only a type import: ../value.ts imports this module, and a runtime import of ./implied.ts
// would close an evaluation cycle through ../request.ts.
import type { ImpliedWork } from "./implied.ts";

export class DiscoverWork {
  readonly #implied: ImpliedWork;
  #calls = 0;
  #columns = 0;
  #cutoffs = 0;
  #prefixOctets = 0;
  #seeds = 0;
  #reserved = 0;
  #visits = 0;
  #questions = 0;
  #questionOctets = 0;
  #pins = 0;
  #answers = 0;
  #received = 0;
  #marks = 0;
  #enqueued = 0;
  #rowChecks = 0;
  #rowCheckEntries = 0;
  #refusals = 0;
  #sortComparisons = 0;
  #keyChecks = 0;
  #comparisons = 0;
  #rows = 0;
  #nodes = 0;
  #contributors = 0;
  #misses = 0;
  #retained = 0;
  #pointerRows = 0;
  #positions = 0;
  #positionComparisons = 0;
  #positionLinks = 0;

  /** DemandsWork supplies the 3.21 meter of the closure checks. */
  constructor(implied: ImpliedWork) {
    this.#implied = implied;
  }

  /** Discovery calls with genuine operands and meter. */
  get calls() { return this.#calls; }
  /** Slot columns read and checked, each once per call. */
  get columns() { return this.#columns; }
  /** Cutoff triples read across those columns. */
  get cutoffs() { return this.#cutoffs; }
  /** Octets of the canonical column prefixes through the common clock, each column once. */
  get prefixOctets() { return this.#prefixOctets; }
  /** Seed Refs inserted into the keyed visited set on entry, without a lookup. */
  get seeds() { return this.#seeds; }
  /**
   * Demands reserved: r × c per reached Ref in whole mode; c × (1 + r) per reached Ref and then
   * p × r × c for p positions at its visit in whole-and-parts mode. The seed product is checked together.
   */
  get reserved() { return this.#reserved; }
  /** Reached Refs whose questions were built, each once. */
  get visits() { return this.#visits; }
  /** Checked questions q built, one per demand position. */
  get questions() { return this.#questions; }
  /** Octets of those questions, each q once. */
  get questionOctets() { return this.#questionOctets; }
  /** Calls of the caller's pin functions, one per demand. */
  get pins() { return this.#pins; }
  /** Calls of the answer functions, one per demand. */
  get answers() { return this.#answers; }
  /** Rows of individually valid incoming responses read for exploration, each once. */
  get received() { return this.#received; }
  /** Lookups in the keyed visited set: one per received incoming row. Seeds are counted by `seeds`. */
  get marks() { return this.#marks; }
  /** Citing Refs queued at their first encounter. */
  get enqueued() { return this.#enqueued; }
  /** Implied-row checks: at most one per call, over the whole closure. */
  get rowChecks() { return this.#rowChecks; }
  /** Strict demands given to those checks, summed over checks. */
  get rowCheckEntries() { return this.#rowCheckEntries; }
  /** Calls that returned a semantic refusal. */
  get refusals() { return this.#refusals; }
  /** Whole Ref comparisons placing discovered Refs among the seeds in the reached Set. */
  get sortComparisons() { return this.#sortComparisons; }
  /** Key comparisons proving that each response holds one key. */
  get keyChecks() { return this.#keyChecks; }
  /** Whole Pointer comparisons in the merges of the result. */
  get comparisons() { return this.#comparisons; }
  /** Distinct result Pointers of successful runs. */
  get rows() { return this.#rows; }
  /** Expanded type and payload nodes of their results. */
  get nodes() { return this.#nodes; }
  /** Contributor pairs (demand, local row) linked by successful runs. */
  get contributors() { return this.#contributors; }
  /** Completed misses: demands with an explicit empty response in successful runs. */
  get misses() { return this.#misses; }
  /**
   * Positions retained by successful runs: one Ref per visit, one ordinal per name, one size per
   * demand, one entry per miss, u + 1 group bounds and two per contributor pair. Whole-and-parts
   * runs also retain two arrays of visit count + 1 bounds, one position per target, target count + 1
   * bounds, two entries per pointers contributor pair and one visit per demand.
   */
  get retained() { return this.#retained; }
  /** Rows of individually valid pointers responses read for their positions, each once. */
  get pointerRows() { return this.#pointerRows; }
  /** Distinct positions exposed at each visit, summed over visits. */
  get positions() { return this.#positions; }
  /** Position comparisons in the one sort of the distinct positions of each visit. */
  get positionComparisons() { return this.#positionComparisons; }
  /** Pointers contributor pairs (demand, local row) linked by successful runs. */
  get positionLinks() { return this.#positionLinks; }
  /** The 3.21 counts of the closure checks only. */
  get implied() { return this.#implied; }

  toJSON() {
    return {
      calls: this.#calls,
      columns: this.#columns,
      cutoffs: this.#cutoffs,
      prefixOctets: this.#prefixOctets,
      seeds: this.#seeds,
      reserved: this.#reserved,
      visits: this.#visits,
      questions: this.#questions,
      questionOctets: this.#questionOctets,
      pins: this.#pins,
      answers: this.#answers,
      received: this.#received,
      marks: this.#marks,
      enqueued: this.#enqueued,
      rowChecks: this.#rowChecks,
      rowCheckEntries: this.#rowCheckEntries,
      refusals: this.#refusals,
      sortComparisons: this.#sortComparisons,
      keyChecks: this.#keyChecks,
      comparisons: this.#comparisons,
      rows: this.#rows,
      nodes: this.#nodes,
      contributors: this.#contributors,
      misses: this.#misses,
      retained: this.#retained,
      pointerRows: this.#pointerRows,
      positions: this.#positions,
      positionComparisons: this.#positionComparisons,
      positionLinks: this.#positionLinks,
      implied: this.#implied.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a DiscoverWork.
  static check(m: DiscoverWork): void { void m.#calls; }
  static impliedMeter(m: DiscoverWork): ImpliedWork { return m.#implied; }
  static call(m: DiscoverWork): void { m.#calls++; }
  static column(m: DiscoverWork, cutoffs: number, prefixOctets: number): void {
    m.#columns++;
    m.#cutoffs += cutoffs;
    m.#prefixOctets += prefixOctets;
  }
  static seed(m: DiscoverWork): void { m.#seeds++; }
  static reserve(m: DiscoverWork, n: number): void { m.#reserved += n; }
  static visit(m: DiscoverWork): void { m.#visits++; }
  static question(m: DiscoverWork, octets: number): void {
    m.#questions++;
    m.#questionOctets += octets;
  }
  static pin(m: DiscoverWork): void { m.#pins++; }
  static answer(m: DiscoverWork): void { m.#answers++; }
  static receive(m: DiscoverWork, rows: number): void { m.#received += rows; }
  static mark(m: DiscoverWork): void { m.#marks++; }
  static enqueue(m: DiscoverWork): void { m.#enqueued++; }
  static rowCheck(m: DiscoverWork, entries: number): void {
    m.#rowChecks++;
    m.#rowCheckEntries += entries;
  }
  static refuse(m: DiscoverWork): void { m.#refusals++; }
  static sortComparison(m: DiscoverWork): void { m.#sortComparisons++; }
  static keyCheck(m: DiscoverWork): void { m.#keyChecks++; }
  static comparison(m: DiscoverWork): void { m.#comparisons++; }
  static result(m: DiscoverWork, rows: number, nodes: number, contributors: number): void {
    m.#rows += rows;
    m.#nodes += nodes;
    m.#contributors += contributors;
  }
  static pointerRows(m: DiscoverWork, rows: number): void { m.#pointerRows += rows; }
  static positions(m: DiscoverWork, n: number): void { m.#positions += n; }
  static positionComparison(m: DiscoverWork): void { m.#positionComparisons++; }
  static positionLinks(m: DiscoverWork, n: number): void { m.#positionLinks += n; }
  static retain(m: DiscoverWork, misses: number, retained: number): void {
    m.#misses += misses;
    m.#retained += retained;
  }
}
