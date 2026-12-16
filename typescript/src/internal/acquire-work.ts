// Counts for acquiring one fixed read or probe (docs/alg2/3-24-acquire.md). The acquisition itself
// is in ./acquire.ts and ../acquire.ts. Only those write these counts; no decision reads them.

export class AcquireWork {
  #calls = 0;
  #columns = 0;
  #cutoffs = 0;
  #prefixOctets = 0;
  #questions = 0;
  #questionOctets = 0;
  #pins = 0;
  #answers = 0;
  #refusals = 0;

  /** Acquisition calls with a genuine key Set and meter. */
  get calls() { return this.#calls; }
  /** Slot columns read and checked, each once. */
  get columns() { return this.#columns; }
  /** Cutoff triples read across those columns. */
  get cutoffs() { return this.#cutoffs; }
  /** Octets of the canonical column prefixes through the common clock, each column once. */
  get prefixOctets() { return this.#prefixOctets; }
  /** Checked questions q built, one per demand position. */
  get questions() { return this.#questions; }
  /** Octets of those questions, each q once. */
  get questionOctets() { return this.#questionOctets; }
  /** Calls of the caller's pin functions, one per position. */
  get pins() { return this.#pins; }
  /** Calls of the strict answer functions, one per strict position. */
  get answers() { return this.#answers; }
  /** Acquisitions that returned a semantic refusal. */
  get refusals() { return this.#refusals; }

  toJSON() {
    return {
      calls: this.#calls,
      columns: this.#columns,
      cutoffs: this.#cutoffs,
      prefixOctets: this.#prefixOctets,
      questions: this.#questions,
      questionOctets: this.#questionOctets,
      pins: this.#pins,
      answers: this.#answers,
      refusals: this.#refusals,
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static call(m: AcquireWork): void { m.#calls++; }
  static column(m: AcquireWork, cutoffs: number, prefixOctets: number): void {
    m.#columns++;
    m.#cutoffs += cutoffs;
    m.#prefixOctets += prefixOctets;
  }
  static question(m: AcquireWork, octets: number): void {
    m.#questions++;
    m.#questionOctets += octets;
  }
  static pin(m: AcquireWork): void { m.#pins++; }
  static answer(m: AcquireWork): void { m.#answers++; }
  static refuse(m: AcquireWork): void { m.#refusals++; }
}
