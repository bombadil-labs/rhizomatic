// Counts for one correction under a constant rule (docs/alg2/3-29-constant.md) or a bound rule
// (docs/alg2/3-31-follow.md). The traversal is in
// ./decisions.ts, the links and the standing call in ../correct.ts. Only those write these counts; no
// decision reads them. The 3.20 joint totals, lookups, verifications and decodes stay on the
// DemandsWork meter, as for discovery.
//
// The traversal of a correction has its own DiscoverWork, separate from the one of discover and
// discoverParts, so neither discovery mode changes its counts. Under a bound rule the judgments have
// their own RuleWork, with an ExpressionWork on the same ValueWork: entries, tests, sites, predicate
// runs, hits and executed occurrences, apart from traversal and standing. A constant call never
// writes it, nor the judgment and blocked-visit counts. For corrections, the traversal meter
// counts one mark per followed pair (dispute or suppress) and one received row per row entering
// grouping. Only 3.31 skips grouping at a blocked visit. The standing step has its own
// StandingWork on the same ValueWork, so one Value meter and fraction allowance cover the call.
//
// A correction with endpoints (docs/alg2/3-34-acquire-endpoints.md) keeps its endpoint batches on a
// second DiscoverWork (questions, their octets, pins and answers), the one-key unions on a StrictWork
// and the projections and resolved pairs on an EndpointWork, all on the same ValueWork. Reads, uses,
// reuse, failed reads and blocked pairs are counted here. Its `received` counts every row grouped,
// at a visit blocked by matching too, and `blocked` the visits that matching blocked.
//
// Source pointers acquired during discovery (docs/alg2/3-36-acquire-pointers.md) keep their batches
// on a third DiscoverWork, their one-key unions on a second StrictWork and their preparations on a
// SourceWork, all on the same ValueWork. Source demands, reads, uses, reuse and failed reads are
// counted here apart from the endpoint counts. Blocked pairs and judgments stay one count each.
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

  /** The ValueWork of the enclosing DemandsWork: one Value meter for the whole call. */
  constructor(values: ValueWork) {
    this.#standing = new StandingWork(values);
    this.#rules = new RuleWork(new ExpressionWork(values));
    this.#fields = new EndpointWork(values);
    this.#preparations = new SourceWork(values);
  }

  /** The source batches of 3.36: pointers questions in S, their octets, pins and answers. */
  get sources() { return this.#sources; }
  /** The one-key unions of complete source reads: received rows, merges, rows, nodes and contributors. */
  get sourceUnions() { return this.#sourceUnions; }
  /** Preparations of complete source reads, each once, and the union rows they checked. */
  get preparations() { return this.#preparations; }
  /** Source component demands reserved and asked: the width of S for each distinct pointers(n) read. */
  get sourceDemands() { return this.#sourceDemands; }
  /** Distinct pointers(n) reads in S, each asked once per call. */
  get sourceReads() { return this.#sourceReads; }
  /** Source uses: one per witnessed pair under a rule with a pointer or correlate site, blocked pairs included. */
  get sourceUses() { return this.#sourceUses; }
  /** Of those, the uses that found an earlier source read of the call. */
  get sourceReuses() { return this.#sourceReuses; }
  /** Source reads with at least one component response that failed individually, counted once after the batch conflict check. */
  get failedSourceReads() { return this.#failedSourceReads; }

  /** The endpoint batches of 3.34 calls: questions, their octets, pins and answers. */
  get endpoints() { return this.#endpoints; }
  /** The one-key unions of complete endpoint reads: received rows, merges, rows, nodes and links. */
  get unions() { return this.#unions; }
  /** Projections of complete endpoint reads and resolved pairs: keys, rows, elements, uses and nodes. */
  get fields() { return this.#fields; }
  /** Calls with H and P routes that passed the preflight. */
  get endpointCalls() { return this.#endpointCalls; }
  /** Endpoint component demands reserved and asked: the slot width of each distinct read. */
  get endpointDemands() { return this.#endpointDemands; }
  /** Distinct (index, Ref) endpoint reads, each asked once per call. */
  get reads() { return this.#reads; }
  /** Field uses: one per selected field of every witnessed pair, blocked pairs included. */
  get uses() { return this.#uses; }
  /** Of those, the uses that found an earlier read of the call. */
  get reuses() { return this.#reuses; }
  /** Reads with at least one component response that failed individually, counted once after the batch conflict check. */
  get failedReads() { return this.#failedReads; }
  /** Witnessed pairs left undecided by a failed read or a visit blocked by matching, each once. */
  get blockedPairs() { return this.#blockedPairs; }
  /** Complete reads given their union and projection, each once. */
  get projected() { return this.#projected; }

  /** Visits, questions, pins, answers, received rows, the closure check and position sorts. */
  get traversal() { return this.#traversal; }
  /** The standing step: its lookups of the local groups, judgment and the three outputs. */
  get standing() { return this.#standing; }
  /** Correction calls with genuine operands, a valid fallback or bound rule and a genuine meter. */
  get calls() { return this.#calls; }
  /** Of those, the calls under a bound rule. */
  get ruleCalls() { return this.#ruleCalls; }
  /** The judgments under a bound rule: group entries, tests, sites, predicate runs, hits and expressions. */
  get rules() { return this.#rules; }
  /** Pairs judged under a bound rule, each once. */
  get judgments() { return this.#judgments; }
  /** Visits where a rule with a matching form judged nothing because a request there failed. */
  get blocked() { return this.#blocked; }
  /** Ordered pairs (n, t) decided, each once, ignored ones included. */
  get pairs() { return this.#pairs; }
  /** Decided pairs whose source the traversal followed: dispute or suppress. */
  get followed() { return this.#followed; }
  /** Distinct authored positions per pair: the matching occurrences, summed over pairs. */
  get occurrences() { return this.#occurrences; }
  /** (demand, local row) links to occurrences: every received row exactly once. */
  get links() { return this.#links; }
  /** Local groups supplied to standing: one per reached target, empty at leaves. */
  get groups() { return this.#groups; }
  /** Decisions rows connected to their pair by one indexed pass. */
  get joined() { return this.#joined; }
  /** Calls that returned identity-conflict, incomplete or cycle. */
  get refusals() { return this.#refusals; }
  /**
   * Positions retained by successful runs beside the Demands and the Standing: one Ref per visit,
   * one reference per name, one size per demand, one entry per miss, demand count + 1 row bounds,
   * per pair its decisions row, P + 1 occurrence bounds and per decisions row its pair, per
   * occurrence its position, pair and O + 1 link bounds, two entries per link, one occurrence per
   * received row. Under a bound rule also the rule and one judgment per pair. For correctEndpoints
   * include the endpoint and source indexes described in correct.ts, only for reads in this call.
   */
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

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a CorrectWork.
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
