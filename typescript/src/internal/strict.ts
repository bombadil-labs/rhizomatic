// Counts for strict reads over compared demands (docs/alg2/3-23-strict.md). The assembly itself is
// in ../strict.ts and the union constructor in ../value.ts. Only those write these counts; no
// decision reads them.

export class StrictWork {
  #calls = 0;
  #names = 0;
  #nameComparisons = 0;
  #positions = 0;
  #keyChecks = 0;
  #scopeChecks = 0;
  #refusals = 0;
  #received = 0;
  #comparisons = 0;
  #boundaries = 0;
  #rows = 0;
  #nodes = 0;
  #contributors = 0;
  #misses = 0;
  #retained = 0;

  /** Assembly calls with genuine input handles and meter. */
  get calls() { return this.#calls; }
  /** Component names read and checked as Text. */
  get names() { return this.#names; }
  /** Whole name comparisons: the sort and the adjacent check for duplicates. */
  get nameComparisons() { return this.#nameComparisons; }
  /** Demand positions visited. */
  get positions() { return this.#positions; }
  /** Key checks: one type check and one element comparison of q's key with its input key. */
  get keyChecks() { return this.#keyChecks; }
  /** Scope comparisons of a later q in a column with the first q of that column. */
  get scopeChecks() { return this.#scopeChecks; }
  /** Assemblies that the implied-row test (3.21) refused as incomplete. */
  get refusals() { return this.#refusals; }
  /** Received response rows read by union constructions, across all positions. */
  get received() { return this.#received; }
  /** Whole row comparisons in the merges of the responses at one key. */
  get comparisons() { return this.#comparisons; }
  /** Whole row comparisons between the last row of one nonempty key range and the first of the next. */
  get boundaries() { return this.#boundaries; }
  /** Distinct result rows emitted by successful constructions. */
  get rows() { return this.#rows; }
  /** Expanded type and payload nodes of their results. */
  get nodes() { return this.#nodes; }
  /** Contributor pairs (demand position, row position) linked by successful constructions. */
  get contributors() { return this.#contributors; }
  /** Completed misses: demand positions with an explicit empty response in successful runs. */
  get misses() { return this.#misses; }
  /**
   * Positions retained by successful runs: one ordinal per name, k + 1 range bounds, one size per
   * demand, one entry per miss, u + 1 group bounds and two per contributor pair.
   */
  get retained() { return this.#retained; }

  toJSON() {
    return {
      calls: this.#calls,
      names: this.#names,
      nameComparisons: this.#nameComparisons,
      positions: this.#positions,
      keyChecks: this.#keyChecks,
      scopeChecks: this.#scopeChecks,
      refusals: this.#refusals,
      received: this.#received,
      comparisons: this.#comparisons,
      boundaries: this.#boundaries,
      rows: this.#rows,
      nodes: this.#nodes,
      contributors: this.#contributors,
      misses: this.#misses,
      retained: this.#retained,
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a StrictWork.
  static check(m: StrictWork): void { void m.#calls; }
  static call(m: StrictWork): void { m.#calls++; }
  static readName(m: StrictWork): void { m.#names++; }
  static compare(m: StrictWork): void { m.#nameComparisons++; }
  static position(m: StrictWork): void { m.#positions++; }
  static keyCheck(m: StrictWork): void { m.#keyChecks++; }
  static scopeCheck(m: StrictWork): void { m.#scopeChecks++; }
  static refuse(m: StrictWork): void { m.#refusals++; }
  static receive(m: StrictWork, rows: number): void { m.#received += rows; }
  static comparison(m: StrictWork): void { m.#comparisons++; }
  static boundary(m: StrictWork): void { m.#boundaries++; }
  static result(m: StrictWork, rows: number, nodes: number, contributors: number): void {
    m.#rows += rows;
    m.#nodes += nodes;
    m.#contributors += contributors;
  }
  static retain(m: StrictWork, misses: number, retained: number): void {
    m.#misses += misses;
    m.#retained += retained;
  }
  /** Whether x carries this class's private fields. Reads no caller-defined property. */
  static is(x: unknown): x is StrictWork {
    return typeof x === "object" && x !== null && #calls in x;
  }
}
