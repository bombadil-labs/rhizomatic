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
// writes it, nor the judgment and blocked-visit counts. Its counters keep their meanings with
// two exceptions: `marks` counts one lookup in the keyed visited set per followed pair (dispute or
// suppress), not per received row, and `received` counts rows entering grouping, once each. A blocked
// visit skips grouping. The standing step has its own StandingWork on the same ValueWork, so one
// Value meter and one fraction allowance cover the whole call.
import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import { StandingWork } from "./standing-work.ts";
import { ExpressionWork, RuleWork, type ValueWork } from "../value.ts";

export class CorrectWork {
  readonly #traversal = new DiscoverWork(new ImpliedWork());
  readonly #standing: StandingWork;
  readonly #rules: RuleWork;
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
  }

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
   * received row. Under a bound rule also the rule and one judgment per pair.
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
      rules: this.#rules.toJSON(),
      traversal: this.#traversal.toJSON(),
      standing: this.#standing.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a CorrectWork.
  static traversalMeter(m: CorrectWork): DiscoverWork { return m.#traversal; }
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
