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

  get calls() { return this.#calls; }
  get columns() { return this.#columns; }
  get cutoffs() { return this.#cutoffs; }
  get prefixOctets() { return this.#prefixOctets; }
  get questions() { return this.#questions; }
  get questionOctets() { return this.#questionOctets; }
  get pins() { return this.#pins; }
  get answers() { return this.#answers; }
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
