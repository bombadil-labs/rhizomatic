// Counts for probe report relations (docs/alg2/3-22-probe.md). The assembly itself is in
// ../probe.ts. Only the assembly writes these counts; no decision reads them.

export class ProbeWork {
  #calls = 0;
  #names = 0;
  #nameComparisons = 0;
  #positions = 0;
  #keyChecks = 0;
  #scopeChecks = 0;
  #rows = 0;
  #nodes = 0;
  #retained = 0;

  /** Assembly calls that reached the names, successful or not. */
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
  /** Report rows emitted by successful assemblies. */
  get rows() { return this.#rows; }
  /** Expanded type and payload nodes of their results. */
  get nodes() { return this.#nodes; }
  /** Positions retained by successful runs: one link per row and one ordinal per name. */
  get retained() { return this.#retained; }

  toJSON() {
    return {
      calls: this.#calls,
      names: this.#names,
      nameComparisons: this.#nameComparisons,
      positions: this.#positions,
      keyChecks: this.#keyChecks,
      scopeChecks: this.#scopeChecks,
      rows: this.#rows,
      nodes: this.#nodes,
      retained: this.#retained,
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static call(m: ProbeWork): void { m.#calls++; }
  static names(m: ProbeWork, n: number, comparisons: number): void { m.#names += n; m.#nameComparisons += comparisons; }
  static position(m: ProbeWork): void { m.#positions++; }
  static keyCheck(m: ProbeWork): void { m.#keyChecks++; }
  static scopeCheck(m: ProbeWork): void { m.#scopeChecks++; }
  static result(m: ProbeWork, rows: number, nodes: number, retained: number): void {
    m.#rows += rows;
    m.#nodes += nodes;
    m.#retained += retained;
  }
}
