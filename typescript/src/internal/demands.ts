// Internal joint step for 3.20. Only ../demands.ts can seal a joint result. It returns, on a
// semantic refusal as on success, one entry per position with its individual outcomes.
import "../coverage.ts"; // installs the coverage seal
import "../response.ts"; // installs the response seal
import type { Coverage } from "../coverage.ts";
import { EvidenceWork, type Qualification } from "../evidence.ts";
import { isRequest, requestInventory, requestOctets, RequestWork, type Request } from "../request.ts";
import type { IndividualResponse } from "../response.ts";
import { Work } from "../restricted.ts";
import { ValueWork } from "../value.ts";
import {
  CoverageWork,
  seal as sealCoverage,
  snapshotRoster,
  traverse,
  type Disposition,
  type Entry,
  type Lookup,
  type RosterEntry,
} from "./coverage.ts";
import { Encounters } from "./identity.ts";
import {
  check,
  decodeCandidates,
  ResponseWork,
  seal as sealResponse,
  snapshotResponse,
  type Accepted,
  type Supplied,
} from "./response.ts";
import { LIMITS, Totals, type Counts, type Limits } from "./totals.ts";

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
  readonly #counts: Counts = { demands: 0, rosters: 0, members: 0, candidates: 0, octets: 0 };
  #addresses = 0;
  #repeats = 0;
  #inventories = 0;

  constructor(value: ValueWork = new ValueWork()) {
    this.#response = new ResponseWork(value); // TypeError for anything but a ValueWork.
    this.#coverage = new CoverageWork(new EvidenceWork(new RequestWork(value)));
    this.#value = value;
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  /** The 3.18 meter of every position: issuer visits, lookups, misses, members and deliveries. */
  get coverage() { return this.#coverage; }
  /** The 3.19 meter of every strict position: decodes, rows, retained bodies. */
  get response() { return this.#response; }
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
  /** Distinct addresses given to the lookups, misses included. */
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
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static coverageMeter(m: DemandsWork): CoverageWork { return m.#coverage; }
  static responseMeter(m: DemandsWork): ResponseWork { return m.#response; }
  static counts(m: DemandsWork): Counts { return m.#counts; }
  static address(m: DemandsWork): void { m.#addresses++; }
  static repeat(m: DemandsWork): void { m.#repeats++; }
  static inventory(m: DemandsWork): void { m.#inventories++; }
}

// ---------------------------------------------------------------------------------------------
// The snapshot

interface Snap {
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
function snapshot(demands: unknown, m: DemandsWork, totals: Totals): Snap[] {
  const work = ValueWork.budget(DemandsWork.responseMeter(m).value);
  const rw = DemandsWork.responseMeter(m);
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
    const supplied = mode === "strict" ? snapshotResponse(work, fields.response, fields.candidates, rw, totals) : null;
    snaps.push({ mode, request, entries, lookup: lookup as Lookup, supplied });
  }
  return snaps;
}

// ---------------------------------------------------------------------------------------------
// The joint step

export type Failure = "identity-conflict" | "incomplete";

/** The individual outcomes at one position. */
export interface Position {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  /** The 3.18 decision. The handle is null only at a position traversed under a symbolic label. */
  readonly coverage:
    | { readonly ok: true; readonly disposition: Disposition; readonly qualification: Qualification; readonly coverage: Coverage | null }
    | { readonly ok: false; readonly reason: Failure };
  /**
   * The 3.19 check of a strict position, otherwise null. Without successful unlabelled coverage
   * the individual check cannot run and the response fails as incomplete; the strict candidates
   * still enter the joint comparison.
   */
  readonly response:
    | { readonly ok: true; readonly response: IndividualResponse }
    | { readonly ok: false; readonly reason: Failure }
    | null;
}

export interface Joint {
  readonly outcome: "passed" | Failure;
  /** One entry per position in input order, kept on refusal as on success. */
  readonly positions: readonly Position[];
}

/** A test seam: the 3.18 symbolic traversal at one position. Its decision is never sealed. */
export interface Traversal {
  readonly position: number;
  readonly label: (ref: Uint8Array) => Uint8Array;
}

/**
 * The joint step. Only the collision tests supply a compare label, which files encountered
 * bodies at a symbolic address in the joint comparison only, or a traversal seam. Only the
 * reset tests supply smaller limits; a limit can never be enlarged.
 */
export function run(
  demands: readonly Demand[],
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  traversal: Traversal | null = null,
): Joint {
  const cw = DemandsWork.coverageMeter(meter); // the private brand before reading caller fields
  const rw = DemandsWork.responseMeter(meter);
  for (const k of ["demands", "rosters", "members", "candidates", "octets"] as const) {
    if (!(limits[k] >= 0 && limits[k] <= LIMITS[k])) throw new TypeError("a private limit can only be lowered");
  }
  const totals = new Totals(limits, DemandsWork.counts(meter));
  const snaps = snapshot(demands, meter, totals);

  const work = ValueWork.budget(rw.value);
  const identity = new Encounters(work, label);
  const inventories = new Map<string, Qualification>();
  const requests = new RequestWork(rw.value);
  let disagreement = false;
  const positions: Position[] = [];

  snaps.forEach((snap, i) => {
    const symbolic = traversal !== null && traversal.position === i ? traversal.label : null;
    // 3.18 at this position: its own call, cache and evidence; the joint totals.
    const decision = traverse(snap.request, snap.entries, snap.lookup, cw, symbolic, totals);
    let coverage: Position["coverage"];
    if (decision.kind === "decided") {
      const { disposition, qualification } = decision.state;
      const handle = symbolic === null ? (sealCoverage(decision, cw) as Coverage) : null;
      coverage = { ok: true, disposition, qualification, coverage: handle };
    } else {
      coverage = { ok: false, reason: decision.kind };
    }

    // 3.19 at a strict position: every supplied candidate is decoded once under chapter 02,
    // whatever happened to coverage; the response is checked only with sealed coverage.
    let accepted: readonly Accepted[] = [];
    let response: Position["response"] = null;
    if (snap.mode === "strict") {
      accepted = decodeCandidates(snap.supplied!.copies, rw);
      if (coverage.ok && coverage.coverage !== null) {
        const checked = check(snap.request, coverage.coverage, snap.supplied!.input, accepted, rw, null);
        response = checked.kind === "checked"
          ? { ok: true, response: sealResponse(checked, rw) as IndividualResponse }
          : { ok: false, reason: checked.kind };
      } else {
        response = { ok: false, reason: "incomplete" };
      }
    }

    // Encountered identity across all uses, this position's own included: the accepted bodies
    // reached at demanded coverage addresses, then every accepted strict candidate.
    const note = (b: { readonly ref: Uint8Array; readonly bytes: Uint8Array }) => {
      const seen = identity.encounter(b.ref, b.bytes);
      if (seen === "new") DemandsWork.address(meter);
      else if (seen === "repeat") DemandsWork.repeat(meter);
    };
    for (const b of decision.encountered) note(b);
    for (const a of accepted) note(a);

    // Inventory qualification of every established decision, probes and unavailable included.
    if (coverage.ok) {
      const inventory = requestInventory(snap.request, requests);
      const first = inventories.get(inventory);
      if (first === undefined) {
        inventories.set(inventory, coverage.qualification);
        DemandsWork.inventory(meter);
      } else if (first !== coverage.qualification) {
        disagreement = true; // unknown (2) is a qualification like any other
      }
    }

    positions.push(Object.freeze({ mode: snap.mode, request: snap.request, coverage, response }));
  });

  let conflict = identity.conflict;
  let failed = disagreement;
  for (const p of positions) {
    if (!p.coverage.ok) {
      failed = true;
      if (p.coverage.reason === "identity-conflict") conflict = true;
    }
    if (p.response !== null && !p.response.ok) {
      failed = true;
      if (p.response.reason === "identity-conflict") conflict = true;
    }
  }
  return { outcome: conflict ? "identity-conflict" : failed ? "incomplete" : "passed", positions };
}
