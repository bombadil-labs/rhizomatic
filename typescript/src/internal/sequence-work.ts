import { ImpliedWork } from "./implied.ts";

export class SequenceWork {
  readonly #implied = new ImpliedWork();
  #calls = 0;
  #columns = 0;
  #cutoffs = 0;
  #prefixOctets = 0;
  #steps = 0;
  #uses = 0;
  #useOctets = 0;
  #entries = 0;
  #hits = 0;
  #indexOctets = 0;
  #comparisons = 0;
  #comparedOctets = 0;
  #pins = 0;
  #answers = 0;
  #rowChecks = 0;
  #rowCheckEntries = 0;
  #refusals = 0;
  #widths = 0;
  #readUses = 0;
  #incomingUses = 0;
  #endpointUses = 0;
  #sourceUses = 0;
  #discoveryUses = 0;
  #probeUses = 0;

  get calls() { return this.#calls; }
  get columns() { return this.#columns; }
  get cutoffs() { return this.#cutoffs; }
  get prefixOctets() { return this.#prefixOctets; }
  get steps() { return this.#steps; }
  get uses() { return this.#uses; }
  get useOctets() { return this.#useOctets; }
  get entries() { return this.#entries; }
  get hits() { return this.#hits; }
  get indexOctets() { return this.#indexOctets; }
  get comparisons() { return this.#comparisons; }
  get comparedOctets() { return this.#comparedOctets; }
  get pins() { return this.#pins; }
  get answers() { return this.#answers; }
  get rowChecks() { return this.#rowChecks; }
  get rowCheckEntries() { return this.#rowCheckEntries; }
  get refusals() { return this.#refusals; }
  get widths() { return this.#widths; }
  get readUses() { return this.#readUses; }
  get incomingUses() { return this.#incomingUses; }
  get endpointUses() { return this.#endpointUses; }
  get sourceUses() { return this.#sourceUses; }
  get discoveryUses() { return this.#discoveryUses; }
  get probeUses() { return this.#probeUses; }
  get implied() { return this.#implied; }

  toJSON() {
    return {
      calls: this.#calls,
      columns: this.#columns,
      cutoffs: this.#cutoffs,
      prefixOctets: this.#prefixOctets,
      steps: this.#steps,
      uses: this.#uses,
      useOctets: this.#useOctets,
      entries: this.#entries,
      hits: this.#hits,
      indexOctets: this.#indexOctets,
      comparisons: this.#comparisons,
      comparedOctets: this.#comparedOctets,
      pins: this.#pins,
      answers: this.#answers,
      rowChecks: this.#rowChecks,
      rowCheckEntries: this.#rowCheckEntries,
      refusals: this.#refusals,
      widths: this.#widths,
      readUses: this.#readUses,
      incomingUses: this.#incomingUses,
      endpointUses: this.#endpointUses,
      sourceUses: this.#sourceUses,
      discoveryUses: this.#discoveryUses,
      probeUses: this.#probeUses,
      implied: this.#implied.toJSON(),
    };
  }

  static impliedMeter(m: SequenceWork): ImpliedWork { return m.#implied; }
  static call(m: SequenceWork): void { m.#calls++; }
  static column(m: SequenceWork, cutoffs: number, prefixOctets: number): void {
    m.#columns++;
    m.#cutoffs += cutoffs;
    m.#prefixOctets += prefixOctets;
  }
  static step(m: SequenceWork): void { m.#steps++; }
  static use(m: SequenceWork, octets: number): void {
    m.#uses++;
    m.#useOctets += octets;
  }
  static entry(m: SequenceWork): void { m.#entries++; }
  static hit(m: SequenceWork): void { m.#hits++; }
  static index(m: SequenceWork, octets: number): void { m.#indexOctets += octets; }
  static compare(m: SequenceWork, octets: number): void {
    m.#comparisons++;
    m.#comparedOctets += octets;
  }
  static pin(m: SequenceWork): void { m.#pins++; }
  static answer(m: SequenceWork): void { m.#answers++; }
  static rowCheck(m: SequenceWork, entries: number): void {
    m.#rowChecks++;
    m.#rowCheckEntries += entries;
  }
  static refuse(m: SequenceWork): void { m.#refusals++; }
  static widths(m: SequenceWork, n: number): void { m.#widths += n; }
  static kind(m: SequenceWork, kind: "read" | "probe" | "incoming" | "endpoint" | "source" | "discovery"): void {
    if (kind === "read") m.#readUses++;
    else if (kind === "probe") {
      m.#readUses++;
      m.#probeUses++;
    }
    else if (kind === "incoming") m.#incomingUses++;
    else if (kind === "endpoint") m.#endpointUses++;
    else if (kind === "discovery") m.#discoveryUses++;
    else m.#sourceUses++;
  }
}
