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

  get calls() { return this.#calls; }
  get names() { return this.#names; }
  get nameComparisons() { return this.#nameComparisons; }
  get positions() { return this.#positions; }
  get keyChecks() { return this.#keyChecks; }
  get scopeChecks() { return this.#scopeChecks; }
  get refusals() { return this.#refusals; }
  get received() { return this.#received; }
  get comparisons() { return this.#comparisons; }
  get boundaries() { return this.#boundaries; }
  get rows() { return this.#rows; }
  get nodes() { return this.#nodes; }
  get contributors() { return this.#contributors; }
  get misses() { return this.#misses; }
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
  static is(x: unknown): x is StrictWork {
    return typeof x === "object" && x !== null && #calls in x;
  }
}
