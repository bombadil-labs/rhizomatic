import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import { StandingWork } from "./standing-work.ts";
import { StrictWork } from "./strict.ts";
import { EndpointWork, ExpressionWork, RuleWork, SourceWork, type ValueWork } from "../value.ts";

export class CorrectWork {
  readonly #traversal = new DiscoverWork(new ImpliedWork());
  readonly #standing: StandingWork;
  readonly #rules: RuleWork;
  readonly #endpoints = new DiscoverWork(new ImpliedWork());
  readonly #unions = new StrictWork();
  readonly #fields: EndpointWork;
  readonly #sources = new DiscoverWork(new ImpliedWork());
  readonly #sourceUnions = new StrictWork();
  readonly #preparations: SourceWork;
  #sourceDemands = 0;
  #sourceReads = 0;
  #sourceUses = 0;
  #sourceReuses = 0;
  #failedSourceReads = 0;
  #endpointCalls = 0;
  #endpointDemands = 0;
  #reads = 0;
  #uses = 0;
  #reuses = 0;
  #failedReads = 0;
  #blockedPairs = 0;
  #projected = 0;
  #calls = 0;
  #ruleCalls = 0;
  #judgments = 0;
  #blocked = 0;
  #pairs = 0;
  #followed = 0;
  #occurrences = 0;
  #links = 0;
  #groups = 0;
  #joined = 0;
  #refusals = 0;
  #retained = 0;

  constructor(values: ValueWork) {
    this.#standing = new StandingWork(values);
    this.#rules = new RuleWork(new ExpressionWork(values));
    this.#fields = new EndpointWork(values);
    this.#preparations = new SourceWork(values);
  }

  get sources() { return this.#sources; }
  get sourceUnions() { return this.#sourceUnions; }
  get preparations() { return this.#preparations; }
  get sourceDemands() { return this.#sourceDemands; }
  get sourceReads() { return this.#sourceReads; }
  get sourceUses() { return this.#sourceUses; }
  get sourceReuses() { return this.#sourceReuses; }
  get failedSourceReads() { return this.#failedSourceReads; }

  get endpoints() { return this.#endpoints; }
  get unions() { return this.#unions; }
  get fields() { return this.#fields; }
  get endpointCalls() { return this.#endpointCalls; }
  get endpointDemands() { return this.#endpointDemands; }
  get reads() { return this.#reads; }
  get uses() { return this.#uses; }
  get reuses() { return this.#reuses; }
  get failedReads() { return this.#failedReads; }
  get blockedPairs() { return this.#blockedPairs; }
  get projected() { return this.#projected; }

  get traversal() { return this.#traversal; }
  get standing() { return this.#standing; }
  get calls() { return this.#calls; }
  get ruleCalls() { return this.#ruleCalls; }
  get rules() { return this.#rules; }
  get judgments() { return this.#judgments; }
  get blocked() { return this.#blocked; }
  get pairs() { return this.#pairs; }
  get followed() { return this.#followed; }
  get occurrences() { return this.#occurrences; }
  get links() { return this.#links; }
  get groups() { return this.#groups; }
  get joined() { return this.#joined; }
  get refusals() { return this.#refusals; }
  get retained() { return this.#retained; }

  toJSON() {
    return {
      calls: this.#calls,
      pairs: this.#pairs,
      followed: this.#followed,
      occurrences: this.#occurrences,
      links: this.#links,
      groups: this.#groups,
      joined: this.#joined,
      refusals: this.#refusals,
      retained: this.#retained,
      ruleCalls: this.#ruleCalls,
      judgments: this.#judgments,
      blocked: this.#blocked,
      endpointCalls: this.#endpointCalls,
      endpointDemands: this.#endpointDemands,
      reads: this.#reads,
      uses: this.#uses,
      reuses: this.#reuses,
      failedReads: this.#failedReads,
      blockedPairs: this.#blockedPairs,
      projected: this.#projected,
      sourceDemands: this.#sourceDemands,
      sourceReads: this.#sourceReads,
      sourceUses: this.#sourceUses,
      sourceReuses: this.#sourceReuses,
      failedSourceReads: this.#failedSourceReads,
      sources: this.#sources.toJSON(),
      sourceUnions: this.#sourceUnions.toJSON(),
      preparations: this.#preparations.toJSON(),
      endpoints: this.#endpoints.toJSON(),
      unions: this.#unions.toJSON(),
      fields: this.#fields.toJSON(),
      rules: this.#rules.toJSON(),
      traversal: this.#traversal.toJSON(),
      standing: this.#standing.toJSON(),
    };
  }

  static traversalMeter(m: CorrectWork): DiscoverWork { return m.#traversal; }
  static endpointMeter(m: CorrectWork): DiscoverWork { return m.#endpoints; }
  static unionMeter(m: CorrectWork): StrictWork { return m.#unions; }
  static fieldMeter(m: CorrectWork): EndpointWork { return m.#fields; }
  static endpointCall(m: CorrectWork): void { m.#endpointCalls++; }
  static sourceMeter(m: CorrectWork): DiscoverWork { return m.#sources; }
  static sourceUnionMeter(m: CorrectWork): StrictWork { return m.#sourceUnions; }
  static preparationMeter(m: CorrectWork): SourceWork { return m.#preparations; }
  static sourceRead(m: CorrectWork, width: number): void {
    m.#sourceReads++;
    m.#sourceDemands += width;
  }
  static sourceUse(m: CorrectWork, reused: boolean): void {
    m.#sourceUses++;
    if (reused) m.#sourceReuses++;
  }
  static failedSourceRead(m: CorrectWork): void { m.#failedSourceReads++; }
  static read(m: CorrectWork, width: number): void {
    m.#reads++;
    m.#endpointDemands += width;
  }
  static use(m: CorrectWork, reused: boolean): void {
    m.#uses++;
    if (reused) m.#reuses++;
  }
  static failedRead(m: CorrectWork): void { m.#failedReads++; }
  static blockedPair(m: CorrectWork): void { m.#blockedPairs++; }
  static projected(m: CorrectWork): void { m.#projected++; }
  static standingMeter(m: CorrectWork): StandingWork { return m.#standing; }
  static call(m: CorrectWork): void { m.#calls++; }
  static ruleCall(m: CorrectWork): void { m.#ruleCalls++; }
  static ruleMeter(m: CorrectWork): RuleWork { return m.#rules; }
  static judgment(m: CorrectWork): void { m.#judgments++; }
  static block(m: CorrectWork): void { m.#blocked++; }
  static pair(m: CorrectWork, followed: boolean): void {
    m.#pairs++;
    if (followed) m.#followed++;
  }
  static occurrence(m: CorrectWork): void { m.#occurrences++; }
  static link(m: CorrectWork): void { m.#links++; }
  static groups(m: CorrectWork, n: number): void { m.#groups += n; }
  static joined(m: CorrectWork, n: number): void { m.#joined += n; }
  static refuse(m: CorrectWork): void { m.#refusals++; }
  static retain(m: CorrectWork, n: number): void { m.#retained += n; }
}
