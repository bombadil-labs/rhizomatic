// Counts for acquiring a fixed sequence of operations (docs/alg2/3-25-reuse.md). The sequence
// itself is in ./sequence.ts and ./decisions.ts. Only those write these counts; no decision reads
// them. The 3.20 joint totals, lookups, verifications and decodes stay on the DemandsWork meter.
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

  /** Sequence calls with a genuine meter. */
  get calls() { return this.#calls; }
  /** Columns read and checked, each once per call. */
  get columns() { return this.#columns; }
  /** Cutoff triples read across those columns. */
  get cutoffs() { return this.#cutoffs; }
  /** Octets of the canonical column prefixes through the common clock, each column once. */
  get prefixOctets() { return this.#prefixOctets; }
  /** Steps whose questions were built. A step after a refusal is never counted. */
  get steps() { return this.#steps; }
  /** Logical uses: one checked q built per (step, demand), repeats included. */
  get uses() { return this.#uses; }
  /** Octets of those questions, repeats included: the logical q charge. */
  get useOctets() { return this.#useOctets; }
  /** Distinct (column, q) entries, numbered by first use. */
  get entries() { return this.#entries; }
  /** Uses that found an earlier entry. */
  get hits() { return this.#hits; }
  /** Octets of index and key pair copied to find an entry, one question per use. */
  get indexOctets() { return this.#indexOctets; }
  /** Prefix spans compared in the question index. */
  get comparisons() { return this.#comparisons; }
  /** Octets compared across spans, at most the indexed octets. */
  get comparedOctets() { return this.#comparedOctets; }
  /** Calls of the caller's pin functions: one per entry, on its first use. */
  get pins() { return this.#pins; }
  /** Calls of the answer functions: one per entry, on its first strict use. */
  get answers() { return this.#answers; }
  /** Cumulative implied-row checks: at most one per step that adds a strict answer. */
  get rowChecks() { return this.#rowChecks; }
  /** Distinct strict entries given to those checks, summed over checks. */
  get rowCheckEntries() { return this.#rowCheckEntries; }
  /** Sequences that returned a semantic refusal. */
  get refusals() { return this.#refusals; }
  /** Slot positions summed over the steps of a run of reads and corrections: all three slots of a correction. */
  get widths() { return this.#widths; }
  /** Logical uses by kind in a run of reads and corrections (docs/alg2/3-45-shared-evidence.md):
   * ordinary reads (probes of a fixed sequence included), then the incoming, endpoint and source
   * demands of corrections. */
  get readUses() { return this.#readUses; }
  get incomingUses() { return this.#incomingUses; }
  get endpointUses() { return this.#endpointUses; }
  get sourceUses() { return this.#sourceUses; }
  /** The incoming demands of program discoveries (docs/alg2/3-62-echoes.md), hits and misses included. */
  get discoveryUses() { return this.#discoveryUses; }
  /** Probe uses (docs/alg2/3-64-ready.md): the uses of probe steps, of a 3.25 sequence or a program run, also counted in readUses. */
  get probeUses() { return this.#probeUses; }
  /** The 3.21 counts of the cumulative checks only. assembleStrict counts on DemandsWork.implied. */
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

  // Private fields throughout: a caller can shadow the public getters.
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
      // readUses keeps its meaning: every ordinary use, probes included; probeUses is that subset.
      m.#readUses++;
      m.#probeUses++;
    }
    else if (kind === "incoming") m.#incomingUses++;
    else if (kind === "endpoint") m.#endpointUses++;
    else if (kind === "discovery") m.#discoveryUses++;
    else m.#sourceUses++;
  }
}
