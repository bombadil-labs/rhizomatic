import { LIMITS } from "./totals.ts";

export const MAX_REPORTS = LIMITS.demands;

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

  get calls() { return this.#calls; }
  get names() { return this.#names; }
  get nameComparisons() { return this.#nameComparisons; }
  get positions() { return this.#positions; }
  get keyChecks() { return this.#keyChecks; }
  get scopeChecks() { return this.#scopeChecks; }
  get rows() { return this.#rows; }
  get nodes() { return this.#nodes; }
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

  static call(m: ProbeWork): void { m.#calls++; }
  static readName(m: ProbeWork): void { m.#names++; }
  static compare(m: ProbeWork): void { m.#nameComparisons++; }
  static position(m: ProbeWork): void { m.#positions++; }
  static keyCheck(m: ProbeWork): void { m.#keyChecks++; }
  static scopeCheck(m: ProbeWork): void { m.#scopeChecks++; }
  static result(m: ProbeWork, rows: number, nodes: number, retained: number): void {
    m.#rows += rows;
    m.#nodes += nodes;
    m.#retained += retained;
  }
}
