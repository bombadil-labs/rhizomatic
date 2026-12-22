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

  constructor(implied: ImpliedWork) {
    this.#implied = implied;
  }

  get calls() { return this.#calls; }
  get columns() { return this.#columns; }
  get cutoffs() { return this.#cutoffs; }
  get prefixOctets() { return this.#prefixOctets; }
  get seeds() { return this.#seeds; }
  get reserved() { return this.#reserved; }
  get visits() { return this.#visits; }
  get questions() { return this.#questions; }
  get questionOctets() { return this.#questionOctets; }
  get pins() { return this.#pins; }
  get answers() { return this.#answers; }
  get received() { return this.#received; }
  get marks() { return this.#marks; }
  get enqueued() { return this.#enqueued; }
  get rowChecks() { return this.#rowChecks; }
  get rowCheckEntries() { return this.#rowCheckEntries; }
  get refusals() { return this.#refusals; }
  get sortComparisons() { return this.#sortComparisons; }
  get keyChecks() { return this.#keyChecks; }
  get comparisons() { return this.#comparisons; }
  get rows() { return this.#rows; }
  get nodes() { return this.#nodes; }
  get contributors() { return this.#contributors; }
  get misses() { return this.#misses; }
  get retained() { return this.#retained; }
  get pointerRows() { return this.#pointerRows; }
  get positions() { return this.#positions; }
  get positionComparisons() { return this.#positionComparisons; }
  get positionLinks() { return this.#positionLinks; }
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
