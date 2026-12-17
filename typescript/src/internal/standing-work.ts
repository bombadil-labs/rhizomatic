// Counts for the standing step over decided pairs (docs/alg2/3-28-standing.md). The traversal
// and judgment are in ./standing.ts, the three output Sets in ../value.ts and the run in
// ../standing.ts. Only those write these counts; no decision reads them. Construction work of
// the output Values (comparisons, components and type checks) stays on the ValueWork.
// ../value.ts does not import this module: its builder returns its comparison count instead.
import { ValueWork } from "../value.ts";

export class StandingWork {
  readonly #values: ValueWork;
  #calls = 0;
  #candidates = 0;
  #lookups = 0;
  #pairs = 0;
  #admitted = 0;
  #reached = 0;
  #judged = 0;
  #edgeVisits = 0;
  #effective = 0;
  #refusals = 0;
  #sortComparisons = 0;
  #survivorNodes = 0;
  #causeNodes = 0;
  #decisionNodes = 0;
  #causeLinks = 0;
  #decisionLinks = 0;
  #sourceLinks = 0;
  #retained = 0;

  /** The ValueWork receives the schema check of D and the construction of the three outputs. */
  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork)) throw new TypeError("a StandingWork needs a ValueWork");
    this.#values = values;
  }

  /** The ValueWork of the output construction and of the schema check of D. */
  get values() { return this.#values; }
  /** Calls with a genuine D, lookup and meter. */
  get calls() { return this.#calls; }
  /** Candidate Refs of D entered into the reached set, without a lookup. */
  get candidates() { return this.#candidates; }
  /** Calls of the caller's lookup: one per reached Ref, leaves included. */
  get lookups() { return this.#lookups; }
  /** Decided pairs read from the groups, ignores included: the charge against the pair ceiling. */
  get pairs() { return this.#pairs; }
  /** Pairs with dispute or suppress: the admitted edges. */
  get admitted() { return this.#admitted; }
  /** Refs reached by an admitted edge and not already reached, each once. */
  get reached() { return this.#reached; }
  /** Vertices judged, each once, on complete input. */
  get judged() { return this.#judged; }
  /**
   * Admitted edges visited during judgment: once when its target reads the standing of its
   * source, and once when its source releases its target. At most two per admitted edge.
   */
  get edgeVisits() { return this.#edgeVisits; }
  /** Effective pairs: admitted with a standing source. */
  get effective() { return this.#effective; }
  /** Calls that returned incomplete or cycle. */
  get refusals() { return this.#refusals; }
  /** Element comparisons ordering the three outputs and the elements of each cause set. */
  get sortComparisons() { return this.#sortComparisons; }
  /** Expanded nodes of the survivors Set: 4 + 2S. */
  get survivorNodes() { return this.#survivorNodes; }
  /** Expanded nodes of the causes Set: 8 + 4V + E. */
  get causeNodes() { return this.#causeNodes; }
  /** Expanded nodes of the decisions Set: 7 + 5P. */
  get decisionNodes() { return this.#decisionNodes; }
  /** Links from cause elements to decisions rows: one per effective pair. */
  get causeLinks() { return this.#causeLinks; }
  /** Entries of the per-target decision lists: one per pair. */
  get decisionLinks() { return this.#decisionLinks; }
  /** Source causes rows by decision, nulls included: one per pair. */
  get sourceLinks() { return this.#sourceLinks; }
  /**
   * Positions retained by successful runs beside the three Values: per reached target its Ref,
   * standing flag, cause split and causes row (4V); two arrays of V + 1 bounds; one link per
   * effective pair (E); per pair a list entry, a target row, a source Ref, a disposition, an
   * effective flag and a source row (6P).
   */
  get retained() { return this.#retained; }

  toJSON() {
    return {
      calls: this.#calls,
      candidates: this.#candidates,
      lookups: this.#lookups,
      pairs: this.#pairs,
      admitted: this.#admitted,
      reached: this.#reached,
      judged: this.#judged,
      edgeVisits: this.#edgeVisits,
      effective: this.#effective,
      refusals: this.#refusals,
      sortComparisons: this.#sortComparisons,
      survivorNodes: this.#survivorNodes,
      causeNodes: this.#causeNodes,
      decisionNodes: this.#decisionNodes,
      causeLinks: this.#causeLinks,
      decisionLinks: this.#decisionLinks,
      sourceLinks: this.#sourceLinks,
      retained: this.#retained,
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a StandingWork.
  static check(m: StandingWork): void { void m.#calls; }
  static valueMeter(m: StandingWork): ValueWork { return m.#values; }
  static call(m: StandingWork): void { m.#calls++; }
  static candidate(m: StandingWork, n: number): void { m.#candidates += n; }
  static lookup(m: StandingWork): void { m.#lookups++; }
  static pairs(m: StandingWork, n: number): void { m.#pairs += n; }
  static admit(m: StandingWork): void { m.#admitted++; }
  static reach(m: StandingWork): void { m.#reached++; }
  static judge(m: StandingWork): void { m.#judged++; }
  static edgeVisit(m: StandingWork): void { m.#edgeVisits++; }
  static effective(m: StandingWork, n: number): void { m.#effective += n; }
  static refuse(m: StandingWork): void { m.#refusals++; }
  static sortComparisons(m: StandingWork, n: number): void { m.#sortComparisons += n; }
  static nodes(m: StandingWork, survivors: number, causes: number, decisions: number): void {
    m.#survivorNodes += survivors;
    m.#causeNodes += causes;
    m.#decisionNodes += decisions;
  }
  static links(m: StandingWork, causes: number, decisions: number, sources: number, retained: number): void {
    m.#causeLinks += causes;
    m.#decisionLinks += decisions;
    m.#sourceLinks += sources;
    m.#retained += retained;
  }
}
