// Shared input state across positions of one demand comparison.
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
import { arrayLength } from "./host.ts";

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
    this.#response = new ResponseWork(value);
    this.#coverage = new CoverageWork(new EvidenceWork(new RequestWork(value)));
    this.#value = value;
    this.#correct = new CorrectWork(value);
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  get coverage() { return this.#coverage; }
  get response() { return this.#response; }
  get implied() { return this.#implied; }
  get probe() { return this.#probe; }
  get strict() { return this.#strict; }
  get acquire() { return this.#acquire; }
  get sequence() { return this.#sequence; }
  get discover() { return this.#discover; }
  get correct() { return this.#correct; }
  get demands() { return this.#counts.demands; }
  get rosters() { return this.#counts.rosters; }
  get members() { return this.#counts.members; }
  get candidates() { return this.#counts.candidates; }
  get octets() { return this.#counts.octets; }
  get addresses() { return this.#addresses; }
  get repeats() { return this.#repeats; }
  get inventories() { return this.#inventories; }
  get lookups() { return this.#coverage.lookups; }
  get hashes() { return Work.hashCount(ValueWork.budget(this.#value)); }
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

export interface Snap {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly entries: readonly Entry[];
  readonly lookup: Lookup;
  readonly supplied: Supplied | null;
}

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
