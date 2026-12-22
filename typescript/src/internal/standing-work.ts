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

  constructor(values: ValueWork = new ValueWork()) {
    ValueWork.budget(values);
    this.#values = values;
  }

  get values() { return this.#values; }
  get calls() { return this.#calls; }
  get candidates() { return this.#candidates; }
  get lookups() { return this.#lookups; }
  get pairs() { return this.#pairs; }
  get admitted() { return this.#admitted; }
  get reached() { return this.#reached; }
  get judged() { return this.#judged; }
  get edgeVisits() { return this.#edgeVisits; }
  get effective() { return this.#effective; }
  get refusals() { return this.#refusals; }
  get sortComparisons() { return this.#sortComparisons; }
  get survivorNodes() { return this.#survivorNodes; }
  get causeNodes() { return this.#causeNodes; }
  get decisionNodes() { return this.#decisionNodes; }
  get causeLinks() { return this.#causeLinks; }
  get decisionLinks() { return this.#decisionLinks; }
  get sourceLinks() { return this.#sourceLinks; }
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
