// Counts for one correction under a constant rule (docs/alg2/3-29-constant.md). The traversal is in
// ./decisions.ts, the links and the standing call in ../correct.ts. Only those write these counts; no
// decision reads them. The 3.20 joint totals, lookups, verifications and decodes stay on the
// DemandsWork meter, as for discovery.
//
// The traversal of a correction has its own DiscoverWork, separate from the one of discover and
// discoverParts, so neither discovery mode changes its counts. Its counters keep their meanings with
// two exceptions: `marks` counts one lookup in the keyed visited set per followed pair (dispute or
// suppress), not per received row, and `received` counts every row of an individually valid
// response, each once. The standing step has its own StandingWork on the same ValueWork, so one
// Value meter and one fraction allowance cover the whole call.
import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import { StandingWork } from "./standing-work.ts";
import type { ValueWork } from "../value.ts";

export class CorrectWork {
  readonly #traversal = new DiscoverWork(new ImpliedWork());
  readonly #standing: StandingWork;
  #calls = 0;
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
  }

  /** Visits, questions, pins, answers, received rows, the closure check and position sorts. */
  get traversal() { return this.#traversal; }
  /** The standing step: its lookups of the local groups, judgment and the three outputs. */
  get standing() { return this.#standing; }
  /** Correction calls with genuine operands, a valid fallback and a genuine meter. */
  get calls() { return this.#calls; }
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
   * received row.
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
      traversal: this.#traversal.toJSON(),
      standing: this.#standing.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters. Each static method throws
  // TypeError for anything but a CorrectWork.
  static traversalMeter(m: CorrectWork): DiscoverWork { return m.#traversal; }
  static standingMeter(m: CorrectWork): StandingWork { return m.#standing; }
  static call(m: CorrectWork): void { m.#calls++; }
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
