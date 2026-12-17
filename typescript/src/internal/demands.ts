// Input snapshots and work shared across all positions of one comparison.
import { EvidenceWork } from "../evidence.ts";
import { isRequest, requestOctets, RequestWork, type Request } from "../request.ts";
import { Work } from "../restricted.ts";
import { ValueWork } from "../value.ts";
import { CoverageWork, snapshotRoster, type Entry, type Lookup, type RosterEntry } from "./coverage.ts";
import { ImpliedWork } from "./implied.ts";
import { ProbeWork } from "./probe.ts";
import { ResponseWork, snapshotResponse, type Supplied } from "./response.ts";
import { AcquireWork } from "./acquire-work.ts";
import { SequenceWork } from "./sequence-work.ts";
import { DiscoverWork } from "./discover-work.ts";
import { CorrectWork } from "./correct-work.ts";
import { StrictWork } from "./strict.ts";
import { Totals, type Counts, type Limits } from "./totals.ts";

export { LIMITS, type Limits } from "./totals.ts";

/** A probe demand: the caller's expected checked q, its independently chosen roster and lookup. */
export interface ProbeDemand {
  readonly mode: "probe";
  readonly request: Request;
  readonly roster: readonly RosterEntry[];
  readonly lookup: Lookup;
}

/** A strict demand also supplies its own standalone response or an explicit null, and its candidates. */
export interface StrictDemand {
  readonly mode: "strict";
  readonly request: Request;
  readonly roster: readonly RosterEntry[];
  readonly lookup: Lookup;
  readonly response: Uint8Array | null;
  readonly candidates: readonly Uint8Array[];
}

export type Demand = ProbeDemand | StrictDemand;

/**
 * Counts for one or more comparisons. The coverage and response meters of every position share
 * one ValueWork, so one Work holds the framing, copies, hashes, verifications and the single
 * fraction budget of the whole call. The meter only accumulates counts. Per-call limits and
 * indexes never live here, so a callback that holds the meter cannot change a running call.
 */
export class DemandsWork {
  readonly #value: ValueWork;
  readonly #coverage: CoverageWork;
  readonly #response: ResponseWork;
  readonly #implied = new ImpliedWork();
  readonly #probe = new ProbeWork();
  readonly #strict = new StrictWork();
  readonly #acquire = new AcquireWork();
  readonly #sequence = new SequenceWork();
  readonly #discover = new DiscoverWork(new ImpliedWork());
  readonly #correct: CorrectWork;
  readonly #counts: Counts = { demands: 0, rosters: 0, members: 0, candidates: 0, octets: 0 };
  #addresses = 0;
  #repeats = 0;
  #inventories = 0;

  constructor(value: ValueWork = new ValueWork()) {
    this.#response = new ResponseWork(value); // TypeError for anything but a ValueWork.
    this.#coverage = new CoverageWork(new EvidenceWork(new RequestWork(value)));
    this.#value = value;
    this.#correct = new CorrectWork(value);
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  /** The 3.18 meter of every position: issuer visits, lookups, misses, members and deliveries. */
  get coverage() { return this.#coverage; }
  /** The 3.19 meter of every strict position: decodes, rows, retained bodies. */
  get response() { return this.#response; }
  /** The 3.21 implied-row counts: positions, scopes, questions, witnesses, visits and lookups. */
  get implied() { return this.#implied; }
  /** The 3.22 report assembly counts: names, comparisons, positions, key checks and results. */
  get probe() { return this.#probe; }
  /** The 3.23 strict read counts: names, positions, merge comparisons, rows, nodes and links. */
  get strict() { return this.#strict; }
  /** The 3.24 acquisition counts: columns, cutoffs, prefix and question octets, pin and answer calls. */
  get acquire() { return this.#acquire; }
  /** The 3.25 sequence counts: steps, logical uses, entries, hits, index work and cumulative row checks. */
  get sequence() { return this.#sequence; }
  /** The 3.26 discovery counts: columns, visits, questions, received rows, closure checks and the result. */
  get discover() { return this.#discover; }
  /** The 3.29 correction counts: its own traversal, pairs, occurrences, links and the standing step. */
  get correct() { return this.#correct; }
  /** Demands read. */
  get demands() { return this.#counts.demands; }
  /** Roster entries read across demands. */
  get rosters() { return this.#counts.rosters; }
  /** Member references followed across eligible lists. */
  get members() { return this.#counts.members; }
  /** Strict body candidates and coverage body and proof candidates, repeats and refused inputs included. */
  get candidates() { return this.#counts.candidates; }
  /** Octets of each expected q, each supplied strict response and all those candidates. */
  get octets() { return this.#counts.octets; }
  /** Distinct addresses in the joint identity comparison. */
  get addresses() { return this.#addresses; }
  /** Encountered bodies equal to the representative at their address in the joint comparison. */
  get repeats() { return this.#repeats; }
  /** Distinct inventories among established coverage decisions. */
  get inventories() { return this.#inventories; }
  /** Lookups summed across positions, including misses. Each position has its own cache. */
  get lookups() { return this.#coverage.lookups; }
  /** SHA-256 calls on the shared Work. */
  get hashes() { return Work.hashCount(ValueWork.budget(this.#value)); }
  /** Ed25519 verifications on the shared Work. */
  get verifications() { return ValueWork.budget(this.#value).verifications; }

  toJSON() {
    return {
      ...this.#counts,
      addresses: this.#addresses,
      repeats: this.#repeats,
      inventories: this.#inventories,
      coverage: this.#coverage.toJSON(),
      response: this.#response.toJSON(),
      implied: this.#implied.toJSON(),
      probe: this.#probe.toJSON(),
      strict: this.#strict.toJSON(),
      acquire: this.#acquire.toJSON(),
      sequence: this.#sequence.toJSON(),
      discover: this.#discover.toJSON(),
      correct: this.#correct.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static coverageMeter(m: DemandsWork): CoverageWork { return m.#coverage; }
  static responseMeter(m: DemandsWork): ResponseWork { return m.#response; }
  static impliedMeter(m: DemandsWork): ImpliedWork { return m.#implied; }
  static probeMeter(m: DemandsWork): ProbeWork { return m.#probe; }
  static strictMeter(m: DemandsWork): StrictWork { return m.#strict; }
  static acquireMeter(m: DemandsWork): AcquireWork { return m.#acquire; }
  static sequenceMeter(m: DemandsWork): SequenceWork { return m.#sequence; }
  static discoverMeter(m: DemandsWork): DiscoverWork { return m.#discover; }
  static correctMeter(m: DemandsWork): CorrectWork { return m.#correct; }
  static totals(m: DemandsWork, bounds: Limits): Totals { return new Totals(bounds, m.#counts); }
  static address(m: DemandsWork): void { m.#addresses++; }
  static repeat(m: DemandsWork): void { m.#repeats++; }
  static inventory(m: DemandsWork): void { m.#inventories++; }
}

// ---------------------------------------------------------------------------------------------
// The snapshot

export interface Snap {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly entries: readonly Entry[];
  readonly lookup: Lookup;
  readonly supplied: Supplied | null;
}

// A proxy around an array can report a length that no actual array could have.
function arrayLength(array: readonly unknown[]): number {
  const n = array.length;
  if (!Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

/**
 * The whole input before any lookup: the demand count before any entry, then each slot and
 * field once, in the order mode, request, roster, lookup and, for strict only, response and
 * candidates. Each view is copied as read; handles are used directly.
 */
export function snapshot(demands: unknown, m: DemandsWork, totals: Totals): Snap[] {
  const rw = DemandsWork.responseMeter(m);
  const work = ValueWork.budget(ResponseWork.valueMeter(rw));
  if (!Array.isArray(demands)) throw new TypeError("the demands must be an array");
  const count = arrayLength(demands);
  totals.demands(count);
  const snaps: Snap[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: unknown = demands[i];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each demand must be an object");
    const fields = raw as Record<string, unknown>;
    const mode: unknown = fields.mode;
    if (mode !== "probe" && mode !== "strict") throw new TypeError("a demand mode is probe or strict");
    const request: unknown = fields.request;
    if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
    totals.octets(requestOctets(request)); // by length, never copied
    const entries = snapshotRoster(work, fields.roster, totals);
    const lookup: unknown = fields.lookup;
    if (typeof lookup !== "function") throw new TypeError("the lookup must be a function");
    // A probe's response and candidate fields are never read.
    const supplied = mode === "strict" ? snapshotResponse(work, fields.response, () => fields.candidates, rw, totals) : null;
    snaps.push({ mode, request, entries, lookup: lookup as Lookup, supplied });
  }
  return snaps;
}
