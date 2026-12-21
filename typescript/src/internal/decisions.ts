// Only these entry points convert private traversal results into trusted handles. A caller
// cannot supply decoded state, a candidate index or a constructor. The standalone and joint
// checks share the same lower-level rules. Symbolic experiments never return handles.
import { askAnswer, askPins, prepare, type Acquisition, type Route } from "./acquire.ts";
import type { Qualification } from "../evidence.ts";
import {
  bindKeys, buildQuestion, MAX_REQUEST_OCTETS, questionOctets, requestSuffix, isRequest, requestInventory, RequestWork,
  type ColumnPrefix, type KeyBinding, type Request,
} from "../request.ts";
import { ExecutionLimit, type Work } from "../restricted.ts";
import {
  DEFAULT_SEQUENCE_LIMITS, MAX_SLOT_ENTRIES, MAX_STEPS, MAX_USE_OCTETS, MAX_USES, prepareCheckedStepwise, prepareSequence, prepareStepwise, questionIndex,
  type CheckedColumns, type Plan, type SequenceColumns, type SequenceEntry, type SequenceLimits, type SequenceRun, type Use,
} from "./sequence.ts";
import { requireProgramKey } from "./program.ts";
import { requireCallsKey } from "./calls.ts";
import { requireExportKey } from "./export.ts";
import { requireListedKey } from "./listed.ts";
import { requireSharedKey } from "./shared.ts";
import { SequenceWork } from "./sequence-work.ts";
import {
  citingRefs, endpointUnion, incomingPointer, incomingRefKeys, incomingTargetKeys, judgmentDisposition, MAX_NODES,
  pointersKeys, prepareSourceRead, projectEndpoints, RULE_LIMITS, seedRefs, sourceUnion, startRule, startSourceRule, ValueWork,
  type BoundRule, type BuiltUnion, type EndpointProjection, type RuleJudgment, type SourcePointers, type Value,
} from "../value.ts";
import { demandsPerRef, Frontier, prepareDiscovery, prepareEndpoints, sortPositions } from "./discover.ts";
import { DiscoverWork } from "./discover-work.ts";
import { CorrectWork } from "./correct-work.ts";
import {
  CoverageWork, run as runCoverage, traverse,
  type Disposition, type Encountered, type Entry, type Kept, type Lookup, type RosterEntry, type State as CoverageState,
} from "./coverage.ts";
import { DemandsWork, snapshot, type Demand, type Snap } from "./demands.ts";
import { Encounters } from "./identity.ts";
import { implied, type Answer, type ImpliedWork } from "./implied.ts";
import {
  check, decodeCandidates, ResponseWork, snapshotResponse,
  type Accepted, type Outcome as ResponseOutcome, type State as ResponseState, type Supplied,
} from "./response.ts";
import { LIMITS, type Limits, type Totals } from "./totals.ts";

/** One accepted body: its exact bytes, its Ref and all distinct valid author proofs, ascending. */
export interface BodyEvidence {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly proofs: Uint8Array[];
}

/** One accepted issuer: its pin, the pinned observation and its receipt, or null for silence. */
export interface IssuerEvidence {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: BodyEvidence;
  readonly receipt: BodyEvidence | null;
}

/** Fresh copies of a decided probe. Issuers in unsigned Key order. */
export interface CoverageFields {
  readonly request: Request;
  readonly disposition: Disposition;
  readonly qualification: Qualification;
  /** The agreed response digest for complete, or null for unavailable. */
  readonly digest: Uint8Array | null;
  readonly issuers: IssuerEvidence[];
}

export type CoverageResult =
  | { readonly ok: true; readonly coverage: Coverage }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealedCoverage = Symbol("decided coverage");
let constructCoverage: (state: CoverageState) => Coverage;
let openCoverage: (coverage: unknown) => CoverageState;

/** One decided probe. Its evidence is private; inspectCoverage returns fresh copies. */
export class Coverage {
  readonly #state: CoverageState;
  private constructor(token: typeof sealedCoverage, state: CoverageState) {
    if (token !== sealedCoverage) throw new TypeError("expected a checked coverage decision");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructCoverage = (state) => new Coverage(sealedCoverage, state);
    openCoverage = (coverage) => {
      if (typeof coverage !== "object" || coverage === null || !(#state in coverage)) {
        throw new TypeError("expected a Coverage from decideCoverage");
      }
      return (coverage as Coverage).#state;
    };
  }
}

export function isCoverage(x: unknown): x is Coverage {
  try {
    openCoverage(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * The checked q, disposition and qualification of a decided probe, read without copying any
 * evidence (docs/alg2/3-22-probe.md). A forged handle throws TypeError.
 */
export function coverageReport(coverage: Coverage): {
  readonly request: Request;
  readonly disposition: Disposition;
  readonly qualification: Qualification;
} {
  const s = openCoverage(coverage);
  return { request: s.request, disposition: s.disposition, qualification: s.qualification };
}

/**
 * What a Basis keeps of a decided probe (spec/alg2/14-basis.md §2): each accepted issuer's Key in
 * unsigned Key order with whether it supplied a receipt, the common qualification and the agreed
 * digest. Fresh copies of the 32-octet keys and digest only: no observation, receipt body, proof or
 * observer is copied. A forged handle throws TypeError.
 */
export function coverageIssuers(coverage: Coverage): {
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
  readonly disposition: Disposition;
  readonly digest: Uint8Array | null;
} {
  const s = openCoverage(coverage);
  return {
    issuers: s.issuers.map((i) => ({ key: new Uint8Array(i.issuer), spoke: i.receipt !== null })),
    qualification: s.qualification,
    disposition: s.disposition,
    digest: s.digest === null ? null : new Uint8Array(s.digest),
  };
}

/**
 * What an evaluation keeps of a decided strict use (spec/alg2/15-replay.md §2), for the Replay
 * producer of ./retain.ts alone, which holds the key: each accepted issuer in unsigned Key order
 * with its observer, the pinned observation's Ref and the distinct accepted author proofs of the
 * observation and of its receipt (null for silence), as this decision kept them. Borrowed, never
 * copied: the key keeps them from every other caller. A forged handle throws TypeError.
 */
export function coverageAuthorities(key: unknown, coverage: Coverage): readonly {
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
  readonly observation: Uint8Array;
  readonly observationProofs: readonly Uint8Array[];
  readonly receiptProofs: readonly Uint8Array[] | null;
}[] {
  requireCallsKey(key);
  return openCoverage(coverage).issuers.map((i) => ({
    issuer: i.issuer, observer: i.observer, observation: i.observation.ref,
    observationProofs: i.observation.proofs, receiptProofs: i.receipt === null ? null : i.receipt.proofs,
  }));
}

/**
 * The exact accepted bodies of a decided probe for the Replay sender of ./export.ts alone, which
 * holds the key (TypeError otherwise): for each accepted issuer in unsigned Key order its pinned
 * observation and its receipt, or null for silence. Borrowed, never copied. A forged handle throws
 * TypeError.
 */
export function coverageBodies(key: unknown, coverage: unknown): readonly { readonly observation: Uint8Array; readonly receipt: Uint8Array | null }[] {
  requireExportKey(key);
  return openCoverage(coverage).issuers.map((i) => ({ observation: i.observation.bytes, receipt: i.receipt === null ? null : i.receipt.bytes }));
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectCoverage(coverage: Coverage): CoverageFields {
  const s = openCoverage(coverage);
  const copy = (k: Kept): BodyEvidence => ({
    ref: new Uint8Array(k.ref),
    bytes: new Uint8Array(k.bytes),
    proofs: k.proofs.map((p) => new Uint8Array(p)),
  });
  return {
    request: s.request,
    disposition: s.disposition,
    qualification: s.qualification,
    digest: s.digest === null ? null : new Uint8Array(s.digest),
    issuers: s.issuers.map((i) => ({
      issuer: new Uint8Array(i.issuer),
      observer: new Uint8Array(i.observer),
      observation: copy(i.observation),
      receipt: i.receipt === null ? null : copy(i.receipt),
    })),
  };
}

/**
 * Decides the probe for one expected q (06 §4, 04 §4). See ../coverage.ts. On success the
 * result reports complete with the agreed digest or unavailable with null, the common
 * qualification, the exact q and, for each issuer in Key order, its pin, the pinned observation
 * and its receipt or silence, with the exact accepted bytes, Refs and all distinct author proofs.
 */
export function decideCoverage(
  request: Request,
  roster: readonly RosterEntry[],
  lookup: Lookup,
  meter: CoverageWork = new CoverageWork(),
): CoverageResult {
  const outcome = runCoverage(request, roster, lookup, meter, null);
  if (outcome.kind !== "decided") return { ok: false, reason: outcome.kind };
  CoverageWork.retain(meter, outcome.retained);
  return { ok: true, coverage: constructCoverage(outcome.state) };
}

/** Fresh copies of an individually valid response. Handles are immutable. */
export interface ResponseFields {
  readonly coverage: Coverage;
  readonly request: Request;
  /** The checked typed Set, usable by relational operations as it is. */
  readonly value: Value;
  /** The exact standalone response octets. */
  readonly bytes: Uint8Array;
  /** Their SHA-256, equal to the agreed commitment. */
  readonly digest: Uint8Array;
  /** The number of result rows. */
  readonly rows: number;
  /** The distinct supporting bodies, in order of first use by a row. */
  readonly bodies: { readonly ref: Uint8Array; readonly bytes: Uint8Array }[];
}

/** The evidence behind one row: its supporting body and, by row kind, its position or proof. */
export interface RowEvidence {
  readonly ref: Uint8Array;
  readonly body: Uint8Array;
  /** The pointer position within the body for a Pointer row, otherwise null. */
  readonly position: number | null;
  /** The exact verified proof contents for a Proof row, otherwise null. */
  readonly proof: Uint8Array | null;
}

export type ResponseResult =
  | { readonly ok: true; readonly response: IndividualResponse }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealedResponse = Symbol("individually valid response");
let constructResponse: (state: ResponseState) => IndividualResponse;
let openResponse: (response: unknown) => ResponseState;

/** One individually valid response. Its evidence is private; inspection returns fresh copies. */
export class IndividualResponse {
  readonly #state: ResponseState;
  private constructor(token: typeof sealedResponse, state: ResponseState) {
    if (token !== sealedResponse) throw new TypeError("expected an individually checked response");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructResponse = (state) => new IndividualResponse(sealedResponse, state);
    openResponse = (response) => {
      if (typeof response !== "object" || response === null || !(#state in response)) {
        throw new TypeError("expected an IndividualResponse from checkResponse");
      }
      return (response as IndividualResponse).#state;
    };
  }
}

export function isIndividualResponse(x: unknown): x is IndividualResponse {
  try {
    openResponse(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks one supplied response for one expected q in one component (see ../response.ts).
 * Order: handles; the response size and copy; the candidate count, then each candidate copied
 * as read; identity over accepted candidates and the pinned coverage bodies; coverage agreement;
 * the typed response at the exact result type and its digest; then each row in result order.
 */
export function checkResponse(
  request: Request,
  coverage: Coverage,
  response: Uint8Array | null,
  candidates: readonly Uint8Array[],
  meter: ResponseWork = new ResponseWork(),
): ResponseResult {
  const outcome = runResponse(request, coverage, response, candidates, meter, null);
  if (outcome.kind !== "checked") return { ok: false, reason: outcome.kind };
  ResponseWork.retain(meter, outcome.state.bodies.length, outcome.retained, outcome.pointers);
  return { ok: true, response: constructResponse(outcome.state) };
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectResponse(response: IndividualResponse): ResponseFields {
  const s = openResponse(response);
  return {
    coverage: s.coverage,
    request: s.request,
    value: s.value,
    bytes: new Uint8Array(s.bytes),
    digest: new Uint8Array(s.digest),
    rows: s.rows.length,
    bodies: s.bodies.map((b) => ({ ref: new Uint8Array(b.ref), bytes: new Uint8Array(b.bytes) })),
  };
}

/**
 * The evidence for the row at a zero-based result position, by direct access. Fresh copies.
 * A position that is not an integer within the result throws RangeError.
 */
export function rowEvidence(response: IndividualResponse, position: number): RowEvidence {
  const s = openResponse(response);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= s.rows.length) {
    throw new RangeError("a row position must be an integer within the result");
  }
  const row = s.rows[position]!;
  const body = s.bodies[row.body]!;
  return {
    ref: new Uint8Array(body.ref),
    body: new Uint8Array(body.bytes),
    position: row.position,
    proof: row.proof === null ? null : new Uint8Array(row.proof),
  };
}

/**
 * The supporting bodies of an individually valid response for the Replay sender of ./export.ts
 * alone, which holds the key (TypeError otherwise): the distinct kept bodies, in order of first use
 * by a row, and for each row in result (typed) order the index of its body there. Rows of one
 * response index one shared body. Borrowed, never copied. A forged handle throws TypeError.
 */
export function responseBodies(key: unknown, response: unknown): { readonly bodies: readonly Uint8Array[]; readonly rows: readonly number[] } {
  requireExportKey(key);
  const s = openResponse(response);
  return { bodies: s.bodies.map((b) => b.bytes), rows: s.rows.map((r) => r.body) };
}

/**
 * The checked q and typed Set of an individually valid response, read without copying any bytes
 * or evidence (docs/alg2/3-23-strict.md). Both are immutable handles. A forged handle throws
 * TypeError.
 */
export function responseValue(response: IndividualResponse): { readonly request: Request; readonly value: Value } {
  const s = openResponse(response);
  return { request: s.request, value: s.value };
}

/** Internal check. Only the collision tests supply a label function. */
export function runResponse(
  request: Request,
  coverage: Coverage,
  response: Uint8Array | null,
  candidates: readonly Uint8Array[],
  meter: ResponseWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): ResponseOutcome {
  // Handles first: the private brands, before any caller field is read.
  const work = ValueWork.budget(ResponseWork.valueMeter(meter));
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
  if (!isCoverage(coverage)) throw new TypeError("the coverage must be a Coverage from decideCoverage");
  const { input, copies } = snapshotResponse(work, response, () => candidates, meter, null);
  const accepted = decodeCandidates(copies, meter);
  return check(request, coverage, inspectCoverage(coverage), input, accepted, meter, label);
}

/** The row count of a checked strict Position's response. */
export function responseRows(p: Position): number {
  if (p.response === null || !p.response.ok) throw new Error("a checked strict Position");
  return openResponse(p.response.response).rows.length;
}

// The joint comparison over a fixed sequence of demands.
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
  /** In real runs one entry per position in input order, kept on refusal as on success. */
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
export function runJoint(
  demands: readonly Demand[],
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  traversal: Traversal | null = null,
): Joint {
  DemandsWork.coverageMeter(meter); // the private brand before reading caller fields
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const totals = DemandsWork.totals(meter, bounds);
  const snaps = snapshot(demands, meter, totals);
  return runSnaps(snaps, meter, totals, label, traversal);
}

/** Only this module supplies snapshots to runSnaps. Preparation owns the inputs and the totals. */
export function runAcquisition(input: Acquisition, meter: DemandsWork) {
  const { names, snaps, totals } = prepare(input, meter);
  return { names, joint: runSnaps(snaps, meter, totals, null, null) };
}

/**
 * The joint step for the listed coverage check of ./listed.ts alone, which holds the key
 * (docs/alg2/4-19-replay-coverage.md): its own probe snapshots, already charged to these totals.
 * On a pass it returns each position's decided coverage state, borrowed; otherwise no state.
 */
export function runListedJoint(key: unknown, snaps: readonly Snap[], meter: DemandsWork, totals: Totals): {
  readonly outcome: "passed" | Failure; readonly states: readonly CoverageState[];
} {
  requireListedKey(key);
  const joint = runSnaps(snaps, meter, totals, null, null);
  if (joint.outcome !== "passed") return { outcome: joint.outcome, states: [] };
  return {
    outcome: "passed",
    states: joint.positions.map((p) => {
      if (!p.coverage.ok || p.coverage.coverage === null) throw new Error("a passed comparison lacks a coverage");
      return openCoverage(p.coverage.coverage);
    }),
  };
}

/**
 * The joint step over snapshots already taken and charged to the totals of this call: by
 * snapshot above, or by the acquisition passes of 3.24 (./acquire.ts). Each position in order.
 */
function runSnaps(
  snaps: readonly Snap[],
  meter: DemandsWork,
  totals: Totals,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  traversal: Traversal | null,
): Joint {
  const cw = DemandsWork.coverageMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const comparison = new Comparison(meter, label);
  const positions: Position[] = [];

  snaps.forEach((snap, i) => {
    const symbolic = traversal !== null && traversal.position === i ? traversal.label : null;
    // 3.18 at this position: its own call, cache and evidence; the joint totals.
    const decided = decideAt(snap.request, snap.entries, snap.lookup, cw, symbolic, totals);
    // 3.19 at a strict position, whatever happened to coverage.
    const strict = snap.mode === "strict" ? checkAt(snap.request, decided.coverage, snap.supplied!, rw) : null;
    // Encountered identity across all uses: the reached coverage bodies, then the accepted candidates.
    comparison.encounter(decided.encountered);
    if (strict !== null) comparison.encounter(strict.accepted);
    comparison.inventory(snap.request, decided.coverage);
    positions.push(Object.freeze({ mode: snap.mode, request: snap.request, coverage: decided.coverage, response: strict?.response ?? null }));
  });

  const outcome = comparison.outcome(positions);
  // Never return handles from a symbolic experiment, including real ones at other positions.
  return { outcome, positions: label === null && traversal === null ? positions : [] };
}

/**
 * The 3.18 decision at one position over an already snapshotted roster, with the bodies the
 * traversal reached. A decision under a symbolic traversal label is never sealed.
 */
function decideAt(
  request: Request,
  entries: readonly Entry[],
  lookup: Lookup,
  cw: CoverageWork,
  symbolic: ((ref: Uint8Array) => Uint8Array) | null,
  totals: Totals,
): { readonly coverage: Position["coverage"]; readonly encountered: readonly Encountered[] } {
  const decision = traverse(request, entries, lookup, cw, symbolic, totals);
  if (decision.kind !== "decided") return { coverage: { ok: false, reason: decision.kind }, encountered: decision.encountered };
  const { disposition, qualification } = decision.state;
  let handle: Coverage | null = null;
  if (symbolic === null) {
    CoverageWork.retain(cw, decision.retained);
    handle = constructCoverage(decision.state);
  }
  return { coverage: { ok: true, disposition, qualification, coverage: handle }, encountered: decision.encountered };
}

/**
 * The 3.19 check of one strict position: every supplied candidate is decoded once under chapter
 * 02, whatever happened to coverage; the response is checked only with sealed coverage, and is
 * otherwise incomplete. The accepted candidates enter the joint comparison either way.
 */
function checkAt(
  request: Request,
  coverage: Position["coverage"],
  supplied: Supplied,
  rw: ResponseWork,
): { readonly accepted: readonly Accepted[]; readonly response: NonNullable<Position["response"]> } {
  const accepted = decodeCandidates(supplied.copies, rw);
  if (!coverage.ok || coverage.coverage === null) return { accepted, response: { ok: false, reason: "incomplete" } };
  const checked = check(request, coverage.coverage, inspectCoverage(coverage.coverage), supplied.input, accepted, rw, null);
  if (checked.kind !== "checked") return { accepted, response: { ok: false, reason: checked.kind } };
  ResponseWork.retain(rw, checked.state.bodies.length, checked.retained, checked.pointers);
  return { accepted, response: { ok: true, response: constructResponse(checked.state) } };
}

/**
 * The joint comparison of 3.20 (04 §4): one identity index over every accepted body encountered
 * and one inventory table over every established decision. One comparison may continue across
 * several operations of one call; it never outlives the call.
 */
class Comparison {
  readonly #meter: DemandsWork;
  readonly #identity: Encounters;
  readonly #inventories = new Map<string, Qualification>();
  readonly #requests: RequestWork;
  #disagreement = false;

  constructor(meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null) {
    const rw = DemandsWork.responseMeter(meter);
    this.#meter = meter;
    this.#identity = new Encounters(ValueWork.budget(ResponseWork.valueMeter(rw)), label);
    this.#requests = new RequestWork(ResponseWork.valueMeter(rw));
  }

  /** Whether two unequal bodies were encountered at one address so far. */
  get conflict(): boolean { return this.#identity.conflict; }
  /** Whether two established decisions disagreed on the qualification of one inventory so far. */
  get disagreement(): boolean { return this.#disagreement; }

  /** Compare accepted bodies at their checked Refs with the representative at each address. */
  encounter(bodies: readonly { readonly ref: Uint8Array; readonly bytes: Uint8Array }[]): void {
    for (const b of bodies) {
      const seen = this.#identity.encounter(b.ref, b.bytes);
      if (seen === "new") DemandsWork.address(this.#meter);
      else if (seen === "repeat") DemandsWork.repeat(this.#meter);
    }
  }

  /** The inventory qualification of an established decision, probes and unavailable included. */
  inventory(request: Request, coverage: Position["coverage"]): void {
    if (!coverage.ok) return;
    const inventory = requestInventory(request, this.#requests);
    const first = this.#inventories.get(inventory);
    if (first === undefined) {
      this.#inventories.set(inventory, coverage.qualification);
      DemandsWork.inventory(this.#meter);
    } else if (first !== coverage.qualification) {
      this.#disagreement = true; // unknown (2) is a qualification like any other
    }
  }

  /**
   * The outcome over the given uses: identity-conflict when any conflict was reached, otherwise
   * incomplete for any failed use or inventory disagreement, otherwise passed.
   */
  outcome(uses: readonly Pick<Position, "coverage" | "response">[]): "passed" | Failure {
    let conflict = this.#identity.conflict;
    let failed = this.#disagreement;
    for (const p of uses) {
      if (!p.coverage.ok) {
        failed = true;
        if (p.coverage.reason === "identity-conflict") conflict = true;
      }
      if (p.response !== null && !p.response.ok) {
        failed = true;
        if (p.response.reason === "identity-conflict") conflict = true;
      }
    }
    return conflict ? "identity-conflict" : failed ? "incomplete" : "passed";
  }
}

// The implied-row test (3.21) over the sealed responses of a passed comparison.

/**
 * Whether every strict response among the positions holds every row implied in its scope by the
 * witnesses of all of them (see ./implied.ts). A probe position has a null response. Opens only
 * genuine IndividualResponse handles; a forgery throws TypeError before any work. Returns a bare
 * decision and produces no handle: only the public checkImplied in ../demands.ts, which opens a
 * genuine Demands, turns it into a result.
 */
export function runImplied(
  positions: readonly { readonly request: Request; readonly response: IndividualResponse | null }[],
  meter: ImpliedWork,
): boolean {
  // Keep opened states in our own array. An input array can override map or choose
  // its result constructor and thereby retain the callback results.
  const answers: Answer[] = [];
  for (const { request, response } of positions) {
    if (!isRequest(request)) throw new TypeError("expected a checked Request");
    const state = response === null ? null : openResponse(response);
    if (state !== null && state.request !== request) throw new TypeError("a response belongs to another request");
    answers.push({ request, state });
  }
  return implied(answers, meter);
}

/** The private limits of one sequence call, checked; none can be raised. */
export function sequenceBounds(limits: SequenceLimits): {
  readonly joint: Limits; readonly useOctets: number; readonly uses: number; readonly steps: number; readonly widths: number;
} {
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits.joint[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  const useOctets = limits.useOctets;
  if (!Number.isInteger(useOctets) || useOctets < 0 || useOctets > MAX_USE_OCTETS) throw new TypeError("a private limit can only be lowered");
  const uses = limits.uses ?? MAX_USES;
  if (!Number.isInteger(uses) || uses < 0 || uses > MAX_USES) throw new TypeError("a private limit can only be lowered");
  const steps = limits.steps ?? MAX_STEPS;
  if (!Number.isInteger(steps) || steps < 0 || steps > MAX_STEPS) throw new TypeError("a private limit can only be lowered");
  const widths = limits.widths ?? MAX_SLOT_ENTRIES;
  if (!Number.isInteger(widths) || widths < 0 || widths > MAX_SLOT_ENTRIES) throw new TypeError("a private limit can only be lowered");
  return { joint: bounds, useOctets, uses, steps, widths };
}

/** The outcome of one step of a stepper. A passed step carries its uses in local demand order. */
export type StepOutcome =
  | { readonly outcome: "passed"; readonly uses: readonly Use[] }
  | { readonly outcome: Failure };

/**
 * One continuing 3.25 comparison whose steps can arrive one at a time: one question index, one
 * identity and inventory comparison, one set of joint totals, one logical octet and use allowance
 * and the cumulative implied-row test, all private and alive for one call only. Each step uses
 * entries numbered by first use across the whole call. After a refusal, a local stop or a host
 * exception the stepper takes no further step.
 */
class Stepper {
  readonly #columns: SequenceColumns;
  readonly #meter: DemandsWork;
  readonly #sw: SequenceWork;
  readonly #totals: Totals;
  readonly #comparison: Comparison;
  readonly #intern: ReturnType<typeof questionIndex>;
  /** Each entry occurs once in the first table, and once in the second if it needs delivery. */
  readonly #tables = Object.freeze({ byFirstUse: [] as SequenceEntry[], byFirstStrictUse: [] as SequenceEntry[] });
  readonly #useOctets: number;
  readonly #maxUses: number;
  /** Each strict entry's one Position, to its entry number. */
  readonly #positions = new Map<Position, number>();
  /** Every logical use in the order asked: step, kind, local demand and entry. */
  readonly #log: { step: number[]; kind: UseKind[]; demand: number[]; entry: number[] } = Object.freeze({ step: [], kind: [], demand: [], entry: [] });
  #logical = 0;
  #uses: number;
  #steps = 0;
  #open = true;
  /** Inside one correction of a run of reads and corrections, between open and close. */
  #inStep = false;
  /** Whether the current correction has added an entry. */
  #added = false;

  /** Only startSequence makes one. */
  private constructor(columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number) {
    this.#columns = columns;
    this.#meter = meter;
    this.#sw = DemandsWork.sequenceMeter(meter);
    this.#totals = DemandsWork.totals(meter, bounds.joint);
    this.#comparison = new Comparison(meter, label);
    this.#intern = questionIndex(this.#sw);
    this.#useOctets = bounds.useOctets;
    this.#maxUses = bounds.uses;
    this.#uses = reserved;
  }

  static start(columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
    bounds: ReturnType<typeof sequenceBounds>, reserved: number): Stepper {
    return new Stepper(columns, meter, label, bounds, reserved);
  }

  /** The distinct (column, q) entries so far. */
  get entries(): number { return this.#tables.byFirstUse.length; }

  /**
   * Reserve the logical uses of a step whose keys only became known now, before any callback
   * for that step. A reservation that exceeds the use limit throws ExecutionLimit.
   */
  reserve(uses: number): void {
    if (!this.#open && !this.#inStep) throw new Error("a closed stepper takes no further step");
    this.#uses += uses;
    if (this.#uses > this.#maxUses) {
      this.#open = false;
      this.#inStep = false;
      throw new ExecutionLimit(`a sequence has more than ${this.#maxUses} uses`);
    }
  }

  /** Record one logical use of the current step. */
  #use(kind: UseKind, demand: number, entry: number): void {
    SequenceWork.kind(this.#sw, kind);
    this.#log.step.push(this.#steps - 1);
    this.#log.kind.push(kind);
    this.#log.demand.push(demand);
    this.#log.entry.push(entry);
  }

  /** The checked Position of one strict entry: one per entry, shared by every later use. */
  #strictPosition(e: SequenceEntry): Position {
    if (e.coverage === null || e.response === null) throw new Error("a strict entry has coverage and a response");
    const position: Position = Object.freeze({ mode: "strict", request: e.request, coverage: e.coverage, response: e.response });
    e.position = position;
    this.#positions.set(position, e.number);
    return position;
  }

  /** One step of the continuing comparison (3.25 §§3–6). */
  step(plan: Plan): StepOutcome {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false; // reopened only when this step passes
    this.#steps += 1;
    const { prefixes, routes, requests } = this.#columns;
    const sw = this.#sw;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;
    const cw = DemandsWork.coverageMeter(this.#meter);
    const rw = DemandsWork.responseMeter(this.#meter);
    const work = ValueWork.budget(ResponseWork.valueMeter(rw));
    SequenceWork.step(sw);

    // Every question of this step, sized and built before its first callback: key order, then slot order.
    const uses: SequenceEntry[] = [];
    for (let i = 0; i < plan.k; i += 1) {
      for (const column of plan.slot) {
        const octets = questionOctets(prefixes[column]!, plan.binding, i, requests);
        if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
        this.#logical += octets;
        if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
        SequenceWork.use(sw, octets);
        const q = buildQuestion(prefixes[column]!, plan.binding, i, requests);
        const question = requestSuffix(q, requests);
        const number = this.#intern(column, question, entries.length);
        this.#use(plan.mode === "probe" ? "probe" : "read", uses.length, number);
        if (number < entries.length) {
          SequenceWork.hit(sw);
          uses.push(entries[number]!);
          continue;
        }
        totals.demands(1);
        totals.octets(octets); // each distinct q once in delivered octets
        const entry: SequenceEntry = {
          number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
        };
        entries.push(entry);
        SequenceWork.entry(sw);
        uses.push(entry);
      }
    }

    // The three passes of 3.24 in demand order, skipping work already done.
    for (const e of uses) {
      if (e.roster !== null) continue;
      SequenceWork.pin(sw);
      e.roster = askPins(routes[e.column]!.pins, e.request, work, totals);
    }
    if (plan.mode === "strict") {
      // The first strict uses of this step, once each in demand order: new entries and entries only
      // probed so far (docs/alg2/3-64-ready.md, item 4). The 4.20 supply checks every one of them
      // before the step's first delivery; then one answer each, under the pins already asked.
      const firsts = firstStrict(uses);
      for (const e of firsts) routes[e.column]!.gate?.(e.request);
      for (const e of firsts) {
        const answer = routes[e.column]!.answer;
        if (answer === null) throw new Error("a column of a strict slot has an answer function");
        SequenceWork.answer(sw);
        e.supplied = askAnswer(answer, e.request, work, rw, totals);
      }
    }
    let added = false;
    for (const e of uses) {
      if (e.coverage === null) {
        // Coverage on first use only, through this column's own lookup.
        const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, cw, null, totals);
        e.coverage = decided.coverage;
        comparison.encounter(decided.encountered);
        comparison.inventory(e.request, decided.coverage);
      }
      if (plan.mode === "strict" && e.response === null) {
        // Candidates and response once, on first strict use, under the entry's original coverage.
        const checked = checkAt(e.request, e.coverage, e.supplied!, rw);
        e.response = checked.response;
        this.#strictPosition(e);
        comparison.encounter(checked.accepted);
        this.#tables.byFirstStrictUse.push(e);
        added = true;
      }
    }

    // The joint outcome of this step: a reached conflict wins, then any failed use or disagreement.
    const outcome = comparison.outcome(uses.map((e) => ({ coverage: e.coverage!, response: plan.mode === "strict" ? e.response : null })));
    if (outcome !== "passed") {
      SequenceWork.refuse(sw);
      return { outcome };
    }
    // 3.21 over every distinct strict entry so far, once per step that adds a strict answer.
    if (added) {
      SequenceWork.rowCheck(sw, this.#tables.byFirstStrictUse.length);
      const answers = this.#tables.byFirstStrictUse.map((e) => {
        if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
        return { request: e.request, response: e.response.response };
      });
      if (!runImplied(answers, SequenceWork.impliedMeter(sw))) {
        SequenceWork.refuse(sw);
        return { outcome: "incomplete" };
      }
    }
    this.#open = true;
    return {
      outcome: "passed",
      uses: Object.freeze(uses.map((e): Use => {
        if (e.coverage === null || !e.coverage.ok || e.coverage.coverage === null) throw new Error("a passed step holds sealed coverage");
        let response: IndividualResponse | null = null;
        if (plan.mode === "strict") {
          if (e.response === null || !e.response.ok) throw new Error("a passed strict step holds checked responses");
          response = e.response.response;
        }
        return Object.freeze({ entry: e.number, request: e.request, coverage: e.coverage.coverage, response });
      })),
    };
  }

  // One correction of a run of reads and corrections (docs/alg2/3-45-shared-evidence.md).

  /** Begin one correction step. Only close reopens the stepper. */
  open(): void {
    if (!this.#open) throw new Error("a closed stepper takes no further step");
    this.#open = false;
    this.#inStep = true;
    this.#added = false;
    this.#steps += 1;
    SequenceWork.step(this.#sw);
  }

  /**
   * One batch of strict questions in part order, each part's keys in key order then its slot in
   * slot order. Every question is sized, charged and built before the first pin. A new entry is
   * charged as a demand and its q as delivered octets; a hit costs only its logical use. Then all
   * pins, all answers, then coverage and the response check of each new entry in demand order. A
   * hit returns the entry's original Position, its failures included. Returns one Position per use.
   */
  ask(parts: readonly BatchPart[]): Position[] {
    if (!this.#inStep) throw new Error("a batch belongs to an open correction");
    const { prefixes, routes, requests } = this.#columns;
    const sw = this.#sw;
    const totals = this.#totals;
    const entries = this.#tables.byFirstUse;
    const comparison = this.#comparison;
    const cw = DemandsWork.coverageMeter(this.#meter);
    const rw = DemandsWork.responseMeter(this.#meter);
    const work = ValueWork.budget(ResponseWork.valueMeter(rw));

    const uses: SequenceEntry[] = [];
    const fresh: SequenceEntry[] = [];
    const meters: DiscoverWork[] = [];
    /** The first strict uses of this batch in demand order, new or only probed before, and their part meters. */
    const firsts: SequenceEntry[] = [];
    const firstMeters: DiscoverWork[] = [];
    const upgraded = new Set<SequenceEntry>();
    for (const part of parts) {
      let d = part.first;
      for (let i = 0; i < part.keys; i += 1) {
        for (const column of part.slot) {
          const octets = questionOctets(prefixes[column]!, part.binding, i, requests);
          if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
          this.#logical += octets;
          if (this.#logical > this.#useOctets) throw new ExecutionLimit(`a sequence builds more than ${this.#useOctets} octets of questions`);
          SequenceWork.use(sw, octets);
          DiscoverWork.question(part.dw, octets);
          const q = buildQuestion(prefixes[column]!, part.binding, i, requests);
          const number = this.#intern(column, requestSuffix(q, requests), entries.length);
          this.#use(part.kind, d++, number);
          if (number < entries.length) {
            SequenceWork.hit(sw);
            const e = entries[number]!;
            uses.push(e);
            // An entry only probed so far is strict for the first time here (docs/alg2/3-64-ready.md,
            // item 4): no new pin, one answer under its original coverage, once per batch.
            if (e.position === null && e.supplied === null && !upgraded.has(e)) {
              upgraded.add(e);
              firsts.push(e);
              firstMeters.push(part.dw);
            }
            continue;
          }
          totals.demands(1);
          totals.octets(octets);
          const entry: SequenceEntry = {
            number, column, request: q, roster: null, supplied: null, coverage: null, response: null, position: null,
          };
          entries.push(entry);
          SequenceWork.entry(sw);
          uses.push(entry);
          fresh.push(entry);
          meters.push(part.dw);
          upgraded.add(entry);
          firsts.push(entry);
          firstMeters.push(part.dw);
        }
      }
    }

    // Pins for the new entries only, in demand order; then the 4.20 check of every first strict use
    // of the batch; then one answer for each, in demand order.
    for (let x = 0; x < fresh.length; x += 1) {
      const e = fresh[x]!;
      SequenceWork.pin(sw);
      DiscoverWork.pin(meters[x]!);
      e.roster = askPins(routes[e.column]!.pins, e.request, work, totals);
    }
    for (const e of firsts) routes[e.column]!.gate?.(e.request);
    for (let x = 0; x < firsts.length; x += 1) {
      const e = firsts[x]!;
      const answer = routes[e.column]!.answer;
      if (answer === null) throw new Error("a column of a correction slot has an answer function");
      SequenceWork.answer(sw);
      DiscoverWork.answer(firstMeters[x]!);
      e.supplied = askAnswer(answer, e.request, work, rw, totals);
    }
    // Coverage on first use and the response check on first strict use, under the entry's own
    // original coverage, in demand order.
    const positions: Position[] = [];
    for (const e of uses) {
      if (e.position === null) {
        if (e.coverage === null) {
          const decided = decideAt(e.request, e.roster!, routes[e.column]!.lookup, cw, null, totals);
          e.coverage = decided.coverage;
          comparison.encounter(decided.encountered);
          comparison.inventory(e.request, decided.coverage);
        }
        const checked = checkAt(e.request, e.coverage, e.supplied!, rw);
        e.response = checked.response;
        comparison.encounter(checked.accepted);
        this.#tables.byFirstStrictUse.push(e);
        this.#added = true;
        this.#strictPosition(e);
      }
      positions.push(e.position!);
    }
    return positions;
  }

  /** The checked inputs of this run's columns and totals for one traversal meter. */
  traverse(dw: DiscoverWork): Traverse {
    const { prefixes, routes, requests } = this.#columns;
    const rw = DemandsWork.responseMeter(this.#meter);
    return {
      c: prefixes.length, prefixes, routes, requests, totals: this.#totals, dw, cw: DemandsWork.coverageMeter(this.#meter), rw,
      work: ValueWork.budget(ResponseWork.valueMeter(rw)), comparison: this.#comparison,
    };
  }

  /**
   * After a correction's exploration passed: when it added an entry, 3.21 over every distinct
   * strict entry so far, aliases included. No check for a correction of hits only.
   */
  rows(): boolean {
    if (!this.#inStep) throw new Error("rows are checked inside an open correction");
    if (!this.#added) return true;
    const sw = this.#sw;
    SequenceWork.rowCheck(sw, this.#tables.byFirstStrictUse.length);
    const answers = this.#tables.byFirstStrictUse.map((e) => {
      if (e.response === null || !e.response.ok) throw new Error("a passed step holds checked responses");
      return { request: e.request, response: e.response.response };
    });
    return runImplied(answers, SequenceWork.impliedMeter(sw));
  }

  /** A semantic refusal of the current correction. The stepper stays closed. */
  refuse(): void {
    this.#inStep = false;
    SequenceWork.refuse(this.#sw);
  }

  /** A passed correction; the next step may begin. */
  close(): void {
    if (!this.#inStep) throw new Error("only an open correction closes");
    this.#inStep = false;
    this.#open = true;
  }

  /** The entry of one strict Position of this run. */
  entryOf(p: Position): number {
    const n = this.#positions.get(p);
    if (n === undefined) throw new Error("a Position of this run");
    return n;
  }

  /** The entries so far, each with its column, request and checked results. Private to the run. */
  get table(): readonly SequenceEntry[] { return this.#tables.byFirstUse; }

  /** Every logical use in order. Private to the run. */
  get log(): { readonly step: readonly number[]; readonly kind: readonly UseKind[]; readonly demand: readonly number[]; readonly entry: readonly number[] } {
    return this.#log;
  }
}

/**
 * The kind of one logical use: an ordinary read, an incoming, endpoint or source demand of a
 * correction, an incoming demand of a discovery (docs/alg2/3-62-echoes.md) or a probe
 * (docs/alg2/3-64-ready.md).
 */
export type UseKind = "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe";

/** The entries of one strict step without an answer yet, once each in demand order. */
function firstStrict(uses: readonly SequenceEntry[]): SequenceEntry[] {
  const out: SequenceEntry[] = [];
  const seen = new Set<SequenceEntry>();
  for (const e of uses) {
    if (e.supplied !== null || seen.has(e)) continue;
    seen.add(e);
    out.push(e);
  }
  return out;
}

/** One part of a correction batch: its keys in key order, then its slot in slot order (3.45). */
export interface BatchPart {
  readonly kind: Exclude<UseKind, "read">;
  /** The local demand number of the part's first question. */
  readonly first: number;
  readonly binding: KeyBinding;
  readonly keys: number;
  readonly slot: readonly number[];
  readonly dw: DiscoverWork;
}

/**
 * The correction methods of a stepper (docs/alg2/3-45-shared-evidence.md). A correction is one
 * step that asks several batches. Each batch is sized, charged and built before its first pin,
 * numbered by first use with the same question index as the reads, and asks pins, answers and
 * evidence for its new entries only, in demand order. A hit reuses the entry's one Position.
 */
export interface CorrectionStepper {
  open(): void;
  ask(parts: readonly BatchPart[]): Position[];
  traverse(dw: DiscoverWork): Traverse;
  rows(): boolean;
  refuse(): void;
  close(): void;
  entryOf(p: Position): number;
}

/** The stepper of one run of supplied reads and corrections, as its runner uses it. */
export interface SharedStepper extends CorrectionStepper {
  reserve(uses: number): void;
  step(plan: Plan): StepOutcome;
  readonly entries: number;
  readonly table: readonly SequenceEntry[];
  readonly log: { readonly step: readonly number[]; readonly kind: readonly UseKind[]; readonly demand: readonly number[]; readonly entry: readonly number[] };
}

/**
 * Start the stepper of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md)
 * over columns already read and checked, with the fixed uses already reserved. Only that runner
 * holds the key; it never lets the stepper escape.
 */
export function startSharedStepper(key: unknown, columns: SequenceColumns, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null,
  bounds: ReturnType<typeof sequenceBounds>, reserved: number): SharedStepper {
  requireSharedKey(key);
  return Stepper.start(columns, meter, label, bounds, reserved);
}

/**
 * Snapshot the limits and the whole slot before the first program request. Only the program
 * runner may continue a comparison across steps. It discards all handles on symbolic runs.
 */
export function startSequence(
  key: unknown,
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
  checked: CheckedColumns | null = null,
) {
  requireProgramKey(key);
  const bounds = sequenceBounds(limits);
  const prepared = checked === null
    ? prepareStepwise(at, columns, count, widths, answering, reserved, meter, bounds)
    : prepareCheckedStepwise(checked, count, widths, answering, reserved, meter, bounds);
  return { names: prepared.names, stepper: Stepper.start(prepared, meter, label, bounds, reserved) };
}

/**
 * The run (3.25 §§3–6). Only the collision tests supply a label, which files encountered bodies
 * at a symbolic address in the continuing identity comparison only; such a run returns only its
 * outcome. Only the limit tests supply lower limits.
 */
export function runSequence(
  at: unknown,
  columns: unknown,
  steps: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
): SequenceRun | { readonly outcome: "passed" } {
  DemandsWork.sequenceMeter(meter);
  const bounds = sequenceBounds(limits);
  const prepared = prepareSequence(at, columns, steps, meter, bounds.uses);
  const stepper = Stepper.start(prepared, meter, label, bounds, 0);
  const done: { readonly plan: Plan; readonly uses: readonly Use[] }[] = [];
  for (let s = 0; s < prepared.plans.length; s += 1) {
    const plan = prepared.plans[s]!;
    const stepped = stepper.step(plan);
    if (stepped.outcome !== "passed") return { outcome: stepped.outcome, step: s };
    done.push({ plan, uses: stepped.uses });
  }

  // Never return handles from a symbolic experiment.
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed",
    entries: stepper.entries,
    steps: done.map(({ plan, uses }) => Object.freeze({
      mode: plan.mode,
      index: plan.index,
      keys: plan.keys,
      names: Object.freeze(plan.slot.map((column) => prepared.names[column]!)),
      uses,
    })),
  };
}

// Discovery (3.26 whole, 3.27 whole-and-parts): one instruction over a queue of reached Refs.

/** One visit: the reached Ref and its r × c checked positions in (role, component) order. */
export interface DiscoveryVisit {
  readonly ref: Uint8Array;
  readonly positions: readonly Position[];
}

export type DiscoveryRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly found: readonly Uint8Array[];
    readonly visits: readonly DiscoveryVisit[];
  }
  | { readonly outcome: Failure };

/** The checked inputs and shared state of one discovery call. */
interface Traverse {
  readonly c: number;
  readonly prefixes: readonly ColumnPrefix[];
  readonly routes: readonly Route[];
  readonly requests: RequestWork;
  readonly totals: Totals;
  readonly dw: DiscoverWork;
  readonly cw: CoverageWork;
  readonly rw: ResponseWork;
  readonly work: Work;
  readonly comparison: Comparison;
}

function boundsOf(limits: Limits): Limits {
  const bounds = { ...LIMITS };
  for (const k of Object.keys(LIMITS) as (keyof Limits)[]) {
    const n = limits[k];
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    bounds[k] = n;
  }
  return bounds;
}

function traverseOf(plan: ReturnType<typeof prepareDiscovery>, meter: DemandsWork, label: ((ref: Uint8Array) => Uint8Array) | null): Traverse {
  const rw = DemandsWork.responseMeter(meter);
  return {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, requests: plan.requests, totals: plan.totals,
    dw: plan.dw, cw: DemandsWork.coverageMeter(meter), rw,
    work: ValueWork.budget(ResponseWork.valueMeter(rw)), comparison: new Comparison(meter, label),
  };
}

/**
 * The questions of one batch in demand order, with the slot column of each and the meter that
 * counts its pin and answer calls: one batch of 3.36 mixes endpoint and source questions.
 */
interface Batch {
  readonly questions: Request[];
  readonly columns: number[];
  readonly meters: DiscoverWork[];
}
const newBatch = (): Batch => ({ questions: [], columns: [], meters: [] });

/**
 * Size, charge and build q for every key of the binding in key order, then every column in slot
 * order, appending to the batch. No callback runs here.
 */
function buildBatch(x: Traverse, binding: KeyBinding, keys: number, out: Batch): void {
  for (let j = 0; j < keys; j += 1) {
    for (let k = 0; k < x.c; k += 1) {
      const octets = questionOctets(x.prefixes[k]!, binding, j, x.requests);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      x.totals.octets(octets);
      out.questions.push(buildQuestion(x.prefixes[k]!, binding, j, x.requests));
      out.columns.push(k);
      out.meters.push(x.dw);
      DiscoverWork.question(x.dw, octets);
    }
  }
}

/**
 * The three passes of 3.24 over one batch of already built questions: all pins, then all
 * answers, then evidence and the 3.19 check in demand order, each use entering the comparison.
 */
function askBatch(x: Traverse, batch: Batch): Position[] {
  const { questions, columns } = batch;
  const rosters: Entry[][] = [];
  for (let d = 0; d < questions.length; d += 1) {
    DiscoverWork.pin(batch.meters[d]!);
    rosters.push(askPins(x.routes[columns[d]!]!.pins, questions[d]!, x.work, x.totals));
  }
  const supplied: Supplied[] = [];
  for (let d = 0; d < questions.length; d += 1) {
    const answer = x.routes[columns[d]!]!.answer;
    if (answer === null) throw new Error("a discovery column has an answer function");
    DiscoverWork.answer(batch.meters[d]!);
    supplied.push(askAnswer(answer, questions[d]!, x.work, x.rw, x.totals));
  }
  const positions: Position[] = [];
  for (let d = 0; d < questions.length; d += 1) {
    const decided = decideAt(questions[d]!, rosters[d]!, x.routes[columns[d]!]!.lookup, x.cw, null, x.totals);
    const strict = checkAt(questions[d]!, decided.coverage, supplied[d]!, x.rw);
    x.comparison.encounter(decided.encountered);
    x.comparison.encounter(strict.accepted);
    x.comparison.inventory(questions[d]!, decided.coverage);
    positions.push(Object.freeze({ mode: "strict", request: questions[d]!, coverage: decided.coverage, response: strict.response }));
  }
  return positions;
}

/** Feed the citing Ref of each row of each individually valid incoming response, in order. */
function explore(x: Traverse, positions: readonly Position[], frontier: Frontier): void {
  const vw = ResponseWork.valueMeter(x.rw);
  for (const p of positions) {
    if (p.response === null || !p.response.ok) continue;
    const refs = citingRefs(openResponse(p.response.response).value, vw);
    DiscoverWork.receive(x.dw, refs.length);
    for (const ref of refs) frontier.encounter(ref);
  }
}

/** 3.21 once over every strict demand of the closure, skipped for none. */
function closureRows(x: Traverse, positions: readonly Position[]): boolean {
  const strict: { request: Request; response: IndividualResponse }[] = [];
  for (const p of positions) {
    if (p.response === null || !p.response.ok) throw new Error("a passed closure holds checked responses");
    strict.push({ request: p.request, response: p.response.response });
  }
  if (strict.length === 0) return true;
  DiscoverWork.rowCheck(x.dw, strict.length);
  return runImplied(strict, DiscoverWork.impliedMeter(x.dw));
}

/**
 * The run (3.26 §§3–5). Only the collision tests supply a label, which files encountered bodies at
 * a symbolic address in the continuing identity comparison only; such a run returns only its
 * outcome. Only the limit tests supply lower limits; a limit can never be enlarged.
 */
export function runDiscover(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): DiscoveryRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds));
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, explore);
  if (label !== null && result.outcome === "passed") return { outcome: "passed" };
  return result;
}

/**
 * Whole discovery and constant corrections ask the same incoming questions at each visit.
 * Only the treatment of individually valid rows differs. Keep the comparison, reservations
 * and single implied-row check together. This private step never seals its visits.
 */
function walkWhole(
  plan: ReturnType<typeof prepareDiscovery>,
  x: Traverse,
  onRows: (x: Traverse, positions: readonly Position[], frontier: Frontier, visit: number) => void,
): DiscoveryRun {
  const { r, c, totals } = plan;
  const { dw } = x;
  const vw = ResponseWork.valueMeter(x.rw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };

  // Zero roles or zero seeds: no visits and no requests. The seeds are the reached set.
  const visits: DiscoveryVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    totals.demands(r * c);
    DiscoverWork.reserve(dw, r * c);
  }, dw);
  let failed = false;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    // Every q of this Ref, sized and built before its first callback: role order, then slot order.
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const batch = newBatch();
    buildBatch(x, binding, r, batch);
    // The three passes of 3.24 for this Ref, each in demand order.
    const positions = askBatch(x, batch);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(positions) }));

    // A known identity conflict refuses at once. Any other failure waits for the whole closure.
    const outcome = x.comparison.outcome(positions);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (outcome === "incomplete") failed = true;

    // Each individually valid response in demand order, each row in typed order.
    onRows(x, positions, frontier, visits.length - 1);
  }
  if (failed || x.comparison.disagreement) return refuse("incomplete");

  // 3.21 once over the whole closure, before any result is assembled.
  if (!closureRows(x, visits.flatMap((v) => v.positions))) return refuse("incomplete");

  return { outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * One visit in whole-and-parts mode (3.27): the reached Ref; its c pointers positions, then its
 * (1 + p) × r × c incoming positions in (target, role, component) order; the distinct exposed
 * positions in increasing numeric order; and for each the pointers contributors (demand within
 * this visit, local row) in demand then row order.
 */
export interface PartsVisit {
  readonly ref: Uint8Array;
  readonly positions: readonly Position[];
  readonly exposed: readonly number[];
  readonly contributors: readonly (readonly number[])[];
}

export type PartsRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly found: readonly Uint8Array[];
    readonly visits: readonly PartsVisit[];
  }
  | { readonly outcome: Failure };

/**
 * The distinct positions of the individually valid pointers responses of one visit, each with all
 * its (demand, local row) contributors in demand then row order (3.27 §3). Only the verified
 * position of each kept 3.19 row is read: no body is inspected, copied or decoded again.
 */
function exposedPositions(x: Traverse, pointers: readonly Position[]): { exposed: number[]; contributors: number[][] } {
  const index = new Map<number, number>();
  const found: number[] = [];
  const groups: number[][] = [];
  for (let d = 0; d < pointers.length; d += 1) {
    const p = pointers[d]!;
    if (p.response === null || !p.response.ok) continue;
    const rows = openResponse(p.response.response).rows;
    DiscoverWork.pointerRows(x.dw, rows.length);
    for (let row = 0; row < rows.length; row += 1) {
      const at = rows[row]!.position;
      if (at === null) throw new Error("a pointers row keeps its verified position");
      let g = index.get(at);
      if (g === undefined) {
        g = found.length;
        index.set(at, g);
        found.push(at);
        groups.push([]);
      }
      groups[g]!.push(d, row);
    }
  }
  const exposed = sortPositions(found, x.dw);
  DiscoverWork.positions(x.dw, exposed.length);
  return { exposed, contributors: exposed.map((at) => groups[index.get(at)!]!) };
}

/**
 * The run (3.27 §§1–6). At each reached Ref two batches: strict pointers at {ref = t} on every
 * column, then strict incoming at the whole Ref and at each exposed position, every role in Text
 * order and every column in slot order. Labels and lower limits as in runDiscover.
 */
export function runDiscoverParts(
  seeds: unknown,
  roles: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): PartsRun | { readonly outcome: "passed" } {
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole-and-parts");
  const { r, c, totals } = plan;
  const x = traverseOf(plan, meter, label);
  const { dw } = x;
  const vw = ResponseWork.valueMeter(x.rw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };

  // Zero roles or zero seeds: no visits and no requests. The seeds are the reached set.
  const perRef = demandsPerRef("whole-and-parts", r, c);
  const visits: PartsVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    totals.demands(perRef);
    DiscoverWork.reserve(dw, perRef);
  }, dw);
  let failed = false;
  const settle = (positions: readonly Position[]): boolean => {
    const outcome = x.comparison.outcome(positions);
    if (outcome === "incomplete") failed = true;
    return outcome === "identity-conflict";
  };
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);

    // Batch 1: pointers at {ref = t} in slot order, built and sized before its first callback.
    const pointersBinding = bindKeys("pointers", pointersKeys(t, vw), vw);
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointersBatch = newBatch();
    buildBatch(x, pointersBinding, 1, pointersBatch);
    const pointers = askBatch(x, pointersBatch);
    if (settle(pointers)) return refuse("identity-conflict");

    // The exposed positions. Reserve p × r × c more demands before building any incoming question.
    const { exposed, contributors } = exposedPositions(x, pointers);
    const more = exposed.length * r * c;
    totals.demands(more);
    DiscoverWork.reserve(dw, more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing
    // order; at each target every role in Text order, then every column in slot order.
    const incomingBatch = newBatch();
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!, vw);
      const binding = bindKeys("incoming", keys, vw);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      buildBatch(x, binding, r, incomingBatch);
    }
    const incoming = askBatch(x, incomingBatch);
    visits.push(Object.freeze({
      ref: t, positions: Object.freeze([...pointers, ...incoming]), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))),
    }));
    if (settle(incoming)) return refuse("identity-conflict");

    // Only incoming rows of individually valid responses emit citations.
    explore(x, incoming, frontier);
  }
  if (failed || x.comparison.disagreement) return refuse("incomplete");

  // 3.21 once over every strict demand of both indexes and all visits, before any assembly.
  if (!closureRows(x, visits.flatMap((v) => v.positions))) return refuse("incomplete");

  if (label !== null) return { outcome: "passed" };
  return { outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, found: frontier.found, visits: Object.freeze(visits) };
}

// Correction under a constant rule (3.29): the whole queue of discover, deciding each pair once.

/** The constant fallback of a rule with no tests (08 §4). */
export type Fallback = "ignore" | "dispute" | "suppress";
const FALLBACKS: readonly string[] = Object.freeze(["ignore", "dispute", "suppress"]);

/**
 * One decided pair (n, t): the visit of its target t, a private copy of its source n and its
 * distinct authored positions in increasing order, each with its (demand, local row) links in
 * demand order, numbered among all demands of the run.
 */
export interface CorrectionPair {
  readonly visit: number;
  readonly source: Uint8Array;
  readonly positions: readonly number[];
  readonly links: readonly (readonly number[])[];
}

export type CorrectionRun =
  | {
    readonly outcome: "passed";
    readonly seeds: Value;
    readonly roles: Value;
    readonly names: readonly string[];
    readonly visits: readonly DiscoveryVisit[];
    /** Pairs in order of first encounter: visit order, then demand order, then local row order. */
    readonly pairs: readonly CorrectionPair[];
    readonly fallback: Fallback;
    /** The rule and per-pair outcomes are null on a constant call. */
    readonly rule: BoundRule | null;
    readonly judgments: readonly RuleJudgment[] | null;
    readonly dispositions: readonly Fallback[] | null;
  }
  | { readonly outcome: Failure };

/** A pair under construction: its positions in order of first encounter and their links. */
interface OpenPair {
  readonly visit: number;
  readonly source: Uint8Array;
  readonly index: Map<number, number>;
  readonly found: number[];
  readonly links: number[][];
}

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/** Group each visit by source, then authored position. Keep every local row in demand order. */
function groupPairs(
  x: Traverse, cw: CorrectWork, visit: number, base: number, positions: readonly Position[],
  pairs: OpenPair[], first?: (source: Uint8Array) => void,
): void {
  const index = new Map<string, number>(); // this visit's pairs by source; t is the visit
  for (let d = 0; d < positions.length; d += 1) {
    const p = positions[d]!;
    if (p.response === null || !p.response.ok) continue;
    const state = openResponse(p.response.response);
    const rows = state.rows;
    DiscoverWork.receive(x.dw, rows.length);
    for (let row = 0; row < rows.length; row += 1) {
      const kept = rows[row]!;
      const at = kept.position;
      if (at === null) throw new Error("an incoming row keeps its verified position");
      const ref = state.bodies[kept.body]!.ref;
      const key = latin1(ref);
      let e = index.get(key);
      if (e === undefined) {
        e = pairs.length;
        index.set(key, e);
        const source = new Uint8Array(ref);
        pairs.push({ visit, source, index: new Map(), found: [], links: [] });
        first?.(source);
      }
      const pair = pairs[e]!;
      let o = pair.index.get(at);
      if (o === undefined) {
        o = pair.found.length;
        pair.index.set(at, o);
        pair.found.push(at);
        pair.links.push([]);
        CorrectWork.occurrence(cw);
      }
      pair.links[o]!.push(base + d, row);
      CorrectWork.link(cw);
    }
  }
}

/**
 * The run (3.29 §§1–5): correct with no tests and a constant fallback over one strict slot. The
 * fallback is checked before anything else, then the preflight of discover. Only the collision
 * tests supply a label, and such a run returns only its outcome. Only the limit tests supply
 * lower limits; a limit can never be enlarged. Standing is not judged here.
 */
export function runCorrect(
  seeds: unknown,
  roles: unknown,
  fallback: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  if (typeof fallback !== "string" || !FALLBACKS.includes(fallback)) {
    throw new TypeError("the fallback is exactly the Text ignore, dispute or suppress");
  }
  const rule = fallback as Fallback;
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole",
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  const pairs: OpenPair[] = [];
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, (step, positions, frontier, visit) => {
    groupPairs(step, cw, visit, visit * plan.r * plan.c, positions, pairs, (source) => {
      const follow = rule !== "ignore";
      CorrectWork.pair(cw, follow);
      if (follow) frontier.encounter(source);
    });
  });
  if (result.outcome !== "passed") {
    CorrectWork.refuse(cw);
    return result;
  }
  if (label !== null) return { outcome: "passed" };

  // The positions of each pair in increasing order, by one counted merge sort per pair.
  const done = pairs.map((p) => orderedPair(p, x.dw));
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(done),
    fallback: rule, rule: null, judgments: null, dispositions: null,
  };
}

// Correction under a bound rule (3.31): the same queue, demands, checks and passes, judging each
// pair once with the 3.30 evaluator.

function orderedPair(p: OpenPair, meter: DiscoverWork): CorrectionPair {
  const sorted = sortPositions(p.found, meter);
  return Object.freeze({
    visit: p.visit, source: p.source, positions: Object.freeze(sorted),
    links: Object.freeze(sorted.map((at) => Object.freeze(p.links[p.index.get(at)!]!))),
  });
}

interface Rules {
  readonly session: ReturnType<typeof startRule>;
  readonly judgments: RuleJudgment[];
  readonly dispositions: Fallback[];
}

/**
 * One visit under a bound rule (3.31 §§2–5). With a matching form anywhere, a single failed request
 * at this target blocks the visit: no grouping, sort, judgment or new edge. Otherwise group the rows
 * of the individually valid responses by source in first encounter order, one Pointer per distinct
 * authored position, every (demand, local row) kept. Sort and judge each group once in
 * encounter order. Dispute and suppress offer the source to the queue; ignore never does.
 */
function followPairs(
  x: Traverse, cw: CorrectWork, rules: Rules, visit: number, base: number, positions: readonly Position[], frontier: Frontier,
  pairs: CorrectionPair[],
): void {
  if (rules.session.matching) {
    for (const p of positions) {
      if (p.response === null || !p.response.ok) {
        CorrectWork.block(cw);
        return;
      }
    }
  }
  const vw = ResponseWork.valueMeter(x.rw);
  const groups: OpenPair[] = [];
  groupPairs(x, cw, visit, base, positions, groups);
  const meter = CorrectWork.ruleMeter(cw);
  for (const group of groups) {
    const pair = orderedPair(group, x.dw);
    // The first contributor supplies a checked Pointer. Equal copies keep their own links.
    const pointers = pair.links.map((links) => {
      const response = positions[links[0]! - base]!.response;
      if (!response?.ok) throw new Error("a contributor must have a valid response");
      return incomingPointer(openResponse(response.response).value, links[1]!, vw);
    });
    const judgment = rules.session.judge(pointers, meter);
    CorrectWork.judgment(cw);
    const disposition = judgmentDisposition(judgment);
    const follow = disposition !== "ignore";
    CorrectWork.pair(cw, follow);
    rules.judgments.push(judgment);
    rules.dispositions.push(disposition);
    pairs.push(pair);
    if (follow) frontier.encounter(pair.source);
  }
}

/**
 * The run (3.31 §§1–5): correct under a bound 3.30 rule over one strict slot. The rule handle is
 * checked before anything else, then the preflight of discover. Labels and lower limits as in
 * runCorrect; only private tests lower the rule allowance. Standing is not judged here.
 */
export function runFollow(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  slot: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: Limits = LIMITS,
  ruleLimits: unknown = RULE_LIMITS,
): CorrectionRun | { readonly outcome: "passed" } {
  const session = startRule(rule, ruleLimits);
  const bounds = boundsOf(limits);
  const plan = prepareDiscovery(seeds, roles, at, slot, meter, (m) => DemandsWork.totals(m, bounds), "whole",
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  CorrectWork.ruleCall(cw);
  const rules: Rules = { session, judgments: [], dispositions: [] };
  const pairs: CorrectionPair[] = [];
  const x = traverseOf(plan, meter, label);
  const result = walkWhole(plan, x, (step, positions, frontier, visit) => {
    followPairs(step, cw, rules, visit, visit * plan.r * plan.c, positions, frontier, pairs);
  });
  if (result.outcome !== "passed") {
    CorrectWork.refuse(cw);
    return result;
  }
  if (label !== null) return { outcome: "passed" };
  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: plan.names, visits: result.visits, pairs: Object.freeze(pairs),
    fallback: session.fallback, rule: session.rule, judgments: Object.freeze(rules.judgments), dispositions: Object.freeze(rules.dispositions),
  };
}

// Correction with endpoint reads (3.34): one rule, explicit S, H and P, the queue of 3.31 and one
// further batch of new endpoint reads per visit.

/** The endpoint fields in name order: 0 sourceHeader, 1 sourceSigners, 2 targetHeader, 3 targetSigners. */
const FIELD_INDEX: readonly ("body" | "proof")[] = Object.freeze(["body", "proof", "body", "proof"]);

/**
 * One distinct endpoint read: its index and Ref, its component demands first..first + width in
 * endpoint demand order, and once its batch has finished either its union and projection or a
 * failure. Two reads never share a demand, even at equal q in two columns.
 */
export interface EndpointRead {
  readonly index: "body" | "proof";
  readonly ref: Uint8Array;
  readonly first: number;
  readonly width: number;
  /** Null until the read's batch finishes, then whether every component response passed. */
  complete: boolean | null;
  union: BuiltUnion | null;
  projection: EndpointProjection | null;
}

/**
 * One distinct pointers(n) read of 3.36 in S: its Ref, its component demands first..first + width in
 * source demand order, and once its batch has finished either its one-key union and its prepared
 * input, or a failure. Indexed by the exact Ref n alone: the slot, columns, prefixes and clock are
 * fixed for the call.
 */
export interface SourceRead {
  readonly ref: Uint8Array;
  readonly first: number;
  readonly width: number;
  /** Null until the read's batch finishes, then whether every component response passed. */
  complete: boolean | null;
  union: BuiltUnion | null;
  prepared: SourcePointers | null;
}

/** The source state of a passed correction with endpoints (3.36): empty unless a pointer or correlate site requires it. */
export interface SourceRun {
  /** Every source demand in source demand order. */
  readonly positions: readonly Position[];
  readonly reads: readonly SourceRead[];
  /** By decided pair in encounter order, its source read. Empty if no site needs one. */
  readonly uses: Int32Array;
}

/** The endpoint state of a passed correction with endpoints. */
export interface EndpointRun {
  /** The global column positions of H and P, and of S, in slot order. */
  readonly slots: { readonly S: readonly number[]; readonly H: readonly number[]; readonly P: readonly number[] };
  /** Every endpoint demand in endpoint demand order. */
  readonly positions: readonly Position[];
  readonly reads: readonly EndpointRead[];
  /** By decided pair, 4 entries: the read of each endpoint field in name order, or -1. */
  readonly fields: Int32Array;
  /** Every column name in array order. */
  readonly names: readonly string[];
  /** The pointers(n) reads in S of 3.36. */
  readonly sources: SourceRun;
}

/** A witnessed pair with its open group, its four reads, -1 where unselected, and its source read or -1. */
interface WitnessedPair {
  readonly open: OpenPair;
  readonly reads: Int32Array;
  readonly source: number;
}

/** Private limits of the endpoint run, for tests that lower them. */
export interface EndpointLimits {
  readonly joint: Limits;
  readonly rule: unknown;
  /** Expanded nodes of one resolved pair, MAX_NODES at most. */
  readonly pairNodes: number;
}

/**
 * The run (3.34 §§1–6 with 3.36): correct(D, S, roles, H, P, rule) with an explicit column array
 * and three slots of column positions. The rule handle is checked first, then the preflight of
 * prepareEndpoints. At each reached t, in visit order:
 *
 * 1. the incoming batch in S (role order, then S order), three passes; a known identity
 *    conflict refuses here;
 * 2. the rows of every individually valid response grouped by source in first encounter order,
 *    even when a failed sibling blocks matching;
 * 3. for each witnessed pair, each selected field in name order finds or reserves the read of its
 *    exact (index, Ref), reserving the slot width once per new read; then, under a rule with a
 *    pointer or correlate site, the pair finds or reserves the one pointers(n) read in S of its exact source n,
 *    one use per pair whatever its sites, roles or prospects;
 * 4. one batch of the new endpoint reads' demands, in first use then slot order, followed by the
 *    new source reads' demands, in first pair encounter then S order, all built and charged before
 *    its first callback, three passes; a known identity conflict refuses here;
 * 5. each new endpoint read with every component response individually valid gets its one-key
 *    union and projection once, each such source read its one-key union and prepared input once;
 *    any failed component fails the read for good;
 * 6. each pair in encounter order is judged on its exact resolved pair, sorted group and prepared
 *    source input unless a read it uses failed or, under a rule with matching, an incoming request
 *    at t failed.
 *
 * Then any failed demand or inventory disagreement refuses incomplete, then one implied-row check
 * over all incoming, endpoint and source demands. Standing is the caller's. Labels and lower limits
 * as in runFollow.
 */
export function runEndpoints(
  seeds: unknown,
  roles: unknown,
  rule: unknown,
  at: unknown,
  columns: unknown,
  slotS: unknown,
  slotH: unknown,
  slotP: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: EndpointLimits = { joint: LIMITS, rule: RULE_LIMITS, pairNodes: MAX_NODES },
): (CorrectionRun & { readonly endpoints?: EndpointRun }) | { readonly outcome: "passed" } {
  const session = startSourceRule(rule, limits.rule);
  const bounds = boundsOf(limits.joint);
  const pairNodes = limits.pairNodes;
  if (!Number.isSafeInteger(pairNodes) || pairNodes < 0 || pairNodes > MAX_NODES) throw new TypeError("a private limit can only be lowered");
  const plan = prepareEndpoints(seeds, roles, at, columns, slotS, slotH, slotP, meter, (m) => DemandsWork.totals(m, bounds),
    (m) => CorrectWork.traversalMeter(DemandsWork.correctMeter(m)));
  const cw = DemandsWork.correctMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const vw = ResponseWork.valueMeter(rw);
  const comparison = new Comparison(meter, label);
  const xs: Traverse = {
    c: plan.c, prefixes: plan.prefixes, routes: plan.routes, requests: plan.requests, totals: plan.totals, dw: plan.dw,
    cw: DemandsWork.coverageMeter(meter), rw, work: ValueWork.budget(vw), comparison,
  };
  // The standalone acquirer: every demand is new, reserved before its questions are built.
  const acquirer: Acquirer = {
    x: xs,
    target(n) { plan.totals.demands(n); },
    read(width) { plan.totals.demands(width); },
    ask(parts) {
      const batch = newBatch();
      for (const part of parts) slotBatch(xs, part.binding, part.keys, part.slot, part.dw, batch);
      return askBatch(xs, batch);
    },
  };
  const run = traverseEndpoints({ ...plan, names: plan.names }, session, acquirer, pairNodes, meter);
  if (run.outcome !== "passed") return run;

  // 3.21 once over every distinct incoming, endpoint and source demand together, skipped for none.
  const e = run.endpoints;
  const all = [...run.visits.flatMap((v) => v.positions), ...e.positions, ...e.sources.positions];
  if (!closureRows(xs, all)) {
    DiscoverWork.refuse(plan.dw);
    CorrectWork.refuse(cw);
    return { outcome: "incomplete" };
  }
  if (label !== null) return { outcome: "passed" };
  return run;
}

/** The inputs of one correction traversal with endpoints, checked before any callback. */
export interface EndpointPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  /** Every column name in table order. */
  readonly names: readonly string[];
  /** The traversal meter of this correction. */
  readonly dw: DiscoverWork;
}

/**
 * How one correction obtains its answers: alone, every demand new and reserved as a demand; or as
 * one step of a run of reads and corrections, every question numbered by first use across the run
 * and only new entries charged (docs/alg2/3-45-shared-evidence.md).
 */
export interface Acquirer {
  /** The columns, totals, meters and the one comparison of the call or run. */
  readonly x: Traverse;
  /** A newly queued target: r × |S| more demands, or logical uses in a run. */
  target(n: number): void;
  /** A new local endpoint or source read: its slot width. */
  read(width: number): void;
  /** One batch, built and charged before its first callback; one Position per demand in order. */
  ask(parts: readonly BatchPart[]): Position[];
}

/**
 * The traversal of correct(D, S, roles, H, P, rule) (3.34 §§1–6 with 3.36), shared by the
 * standalone call and by a correction step of a run. At each reached t, in visit order:
 *
 * 1. the incoming batch in S (role order, then S order), three passes; a known identity
 *    conflict refuses here;
 * 2. the rows of every individually valid response grouped by source in first encounter order,
 *    even when a failed sibling blocks matching;
 * 3. for each witnessed pair, each selected field in name order finds or reserves the read of its
 *    exact (index, Ref), reserving the slot width once per new read; then, under a rule with a
 *    pointer or correlate site, the pair finds or reserves the one pointers(n) read in S of its exact source n,
 *    one use per pair whatever its sites, roles or prospects;
 * 4. one batch of the new endpoint reads' demands, in first use then slot order, followed by the
 *    new source reads' demands, in first pair encounter then S order, all built and charged before
 *    its first callback, three passes; a known identity conflict refuses here;
 * 5. each new endpoint read with every component response individually valid gets its one-key
 *    union and projection once, each such source read its one-key union and prepared input once;
 *    any failed component fails the read for good;
 * 6. each pair in encounter order is judged on its exact resolved pair, sorted group and prepared
 *    source input unless a read it uses failed or, under a rule with matching, an incoming request
 *    at t failed.
 *
 * Then any failed demand or inventory disagreement refuses incomplete. The implied-row check and
 * standing are the caller's.
 */
export function traverseEndpoints(
  plan: EndpointPlan,
  session: ReturnType<typeof startSourceRule>,
  acq: Acquirer,
  pairNodes: number,
  meter: DemandsWork,
): (CorrectionRun & { readonly outcome: "passed"; readonly endpoints: EndpointRun }) | { readonly outcome: Failure } {
  const cw = DemandsWork.correctMeter(meter);
  CorrectWork.call(cw);
  CorrectWork.ruleCall(cw);
  CorrectWork.endpointCall(cw);
  const { r, S, H, P } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const endpointMeter = CorrectWork.endpointMeter(cw);
  const sourceMeter = CorrectWork.sourceMeter(cw);
  const sw = CorrectWork.unionMeter(cw);
  const pw = CorrectWork.sourceUnionMeter(cw);
  const prep = CorrectWork.preparationMeter(cw);
  const ew = CorrectWork.fieldMeter(cw);
  const ruleMeter = CorrectWork.ruleMeter(cw);
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(plan.dw);
    CorrectWork.refuse(cw);
    return { outcome };
  };

  const visits: DiscoveryVisit[] = [];
  const endpointPositions: Position[] = [];
  const reads: EndpointRead[] = [];
  const readIndex = new Map<string, number>(); // fixed width: one index octet and the 32-octet Ref
  const sourcePositions: Position[] = [];
  const sources: SourceRead[] = [];
  const sourceIndex = new Map<string, number>(); // fixed width: the 32-octet Ref alone
  const decided: CorrectionPair[] = [];
  const judgments: RuleJudgment[] = [];
  const dispositions: Fallback[] = [];
  const decidedReads: number[] = [];
  const decidedSources: number[] = [];
  const perVisit = r * S.length;
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perVisit);
    DiscoverWork.reserve(plan.dw, perVisit);
  }, plan.dw);
  let failed = false;

  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(plan.dw);
    const visit = visits.length;
    const base = visit * perVisit;

    // 1. The incoming batch: every q of this Ref, role order then S order, before its first callback.
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const incoming = acq.ask([{ kind: "incoming", first: base, binding, keys: r, slot: S, dw: plan.dw }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(incoming) }));
    if (comparison.outcome(incoming) === "identity-conflict") return refuse("identity-conflict");
    // Only an individual failure blocks: an inventory disagreement so far is a later inconsistency.
    const incomingFailed = incoming.some(failedAt);
    if (incomingFailed) failed = true;

    // 2. Every individually valid row, grouped by source, even when matching will block this visit.
    const groups: OpenPair[] = [];
    groupPairs(xs, cw, visit, base, incoming, groups);

    // 3. The selected fields of every witnessed pair, in encounter then name order, then its source read.
    const witnessed: WitnessedPair[] = [];
    const fresh: number[] = [];
    const freshSources: number[] = [];
    for (const open of groups) {
      const used = new Int32Array([-1, -1, -1, -1]);
      for (let e = 0; e < 4; e += 1) {
        if ((session.mask & (1 << e)) === 0) continue;
        const index = FIELD_INDEX[e]!;
        const ref = e < 2 ? open.source : t;
        const key = (index === "body" ? "b" : "p") + latin1(ref);
        let k = readIndex.get(key);
        CorrectWork.use(cw, k !== undefined);
        if (k === undefined) {
          const width = index === "body" ? H.length : P.length;
          acq.read(width); // the slot width once per new read, before building its questions
          k = reads.length;
          const first = reads.length === 0 ? 0 : reads[k - 1]!.first + reads[k - 1]!.width;
          reads.push({ index, ref, first, width, complete: null, union: null, projection: null });
          readIndex.set(key, k);
          fresh.push(k);
          CorrectWork.read(cw, width);
        }
        used[e] = k;
      }
      // One pointers(n) use per pair under a rule with any pointer or correlate site, hidden ones included.
      let source = -1;
      if (session.pointers) {
        const key = latin1(open.source);
        let k = sourceIndex.get(key);
        CorrectWork.sourceUse(cw, k !== undefined);
        if (k === undefined) {
          acq.read(S.length); // the S width once per new read, before building its questions
          k = sources.length;
          const first = k === 0 ? 0 : sources[k - 1]!.first + sources[k - 1]!.width;
          sources.push({ ref: open.source, first, width: S.length, complete: null, union: null, prepared: null });
          sourceIndex.set(key, k);
          freshSources.push(k);
          CorrectWork.sourceRead(cw, S.length);
        }
        source = k;
      }
      witnessed.push({ open, reads: used, source });
    }

    // 4. One batch of the new reads: endpoint reads in first use then slot order, then source reads
    // in first pair encounter then S order, built and charged before its first callback.
    if (fresh.length > 0 || freshSources.length > 0) {
      const parts: BatchPart[] = [];
      for (const k of fresh) {
        const read = reads[k]!;
        const keys = bindKeys(read.index, pointersKeys(read.ref, vw), vw);
        if (keys === null) throw new Error("an endpoint key has an exact key schema");
        parts.push({ kind: "endpoint", first: read.first, binding: keys, keys: 1, slot: read.index === "body" ? H : P, dw: endpointMeter });
      }
      for (const k of freshSources) {
        const keys = bindKeys("pointers", pointersKeys(sources[k]!.ref, vw), vw);
        if (keys === null) throw new Error("a pointers key has an exact key schema");
        parts.push({ kind: "source", first: sources[k]!.first, binding: keys, keys: 1, slot: S, dw: sourceMeter });
      }
      const asked = acq.ask(parts);
      const split = asked.length - freshSources.length * S.length;
      for (let i = 0; i < asked.length; i += 1) (i < split ? endpointPositions : sourcePositions).push(asked[i]!);
      if (comparison.outcome(asked) === "identity-conflict") return refuse("identity-conflict");
      if (asked.some(failedAt)) failed = true;

      // 5. Union and projection once per complete endpoint read; a failed component fails the read for good.
      for (const k of fresh) {
        const read = reads[k]!;
        const own = endpointPositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          CorrectWork.failedRead(cw);
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = endpointUnion(read.index, read.ref, responses, read.width, vw, sw);
        read.union = union;
        read.projection = projectEndpoints(read.index, union.value, [0, union.starts.length - 1], ew);
        read.complete = true;
        CorrectWork.projected(cw);
      }
      // The same for each new source read: its one-key union and one prepared input, the empty Set included.
      for (const k of freshSources) {
        const read = sources[k]!;
        const own = sourcePositions.slice(read.first, read.first + read.width);
        if (own.some(failedAt)) {
          read.complete = false;
          CorrectWork.failedSourceRead(cw);
          continue;
        }
        const responses = own.map((p) => {
          if (p.response === null || !p.response.ok) throw new Error("a complete read holds checked responses");
          return openResponse(p.response.response).value;
        });
        const union = sourceUnion(read.ref, responses, read.width, vw, pw);
        read.union = union;
        read.prepared = prepareSourceRead(read.ref, union.value, prep);
        read.complete = true;
      }
    }

    // 6. Judge each eligible pair once in encounter order on its exact resolved pair and source input.
    const blockedVisit = session.matching && incomingFailed;
    if (blockedVisit) CorrectWork.block(cw);
    for (const w of witnessed) {
      let eligible = !blockedVisit;
      for (let e = 0; e < 4 && eligible; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0 && reads[k]!.complete !== true) eligible = false;
      }
      if (eligible && w.source >= 0 && sources[w.source]!.complete !== true) eligible = false;
      if (!eligible) {
        CorrectWork.blockedPair(cw);
        continue;
      }
      const pair = orderedPair(w.open, xs.dw);
      const pointers = pair.links.map((links) => {
        const response = incoming[links[0]! - base]!.response;
        if (!response?.ok) throw new Error("a contributor must have a valid response");
        return incomingPointer(openResponse(response.response).value, links[1]!, vw);
      });
      const fields: (Value | null)[] = [null, null, null, null];
      for (let e = 0; e < 4; e += 1) {
        const k = w.reads[e]!;
        if (k >= 0) fields[e] = reads[k]!.projection!.values[0]!;
      }
      const resolved = session.pair(pair.source, t, fields, ew, pairNodes);
      const prepared = w.source >= 0 ? sources[w.source]!.prepared! : null;
      const judgment = session.judge(resolved, pointers, prepared, ruleMeter);
      CorrectWork.judgment(cw);
      const disposition = judgmentDisposition(judgment);
      const follow = disposition !== "ignore";
      CorrectWork.pair(cw, follow);
      judgments.push(judgment);
      dispositions.push(disposition);
      decided.push(pair);
      for (let e = 0; e < 4; e += 1) decidedReads.push(w.reads[e]!);
      if (w.source >= 0) decidedSources.push(w.source);
      if (follow) frontier.encounter(pair.source);
    }
  }
  if (failed || comparison.disagreement) return refuse("incomplete");

  return {
    outcome: "passed", seeds: plan.seeds, roles: plan.roles, names: Object.freeze(S.map((j) => plan.names[j]!)), visits: Object.freeze(visits),
    pairs: Object.freeze(decided), fallback: session.fallback, rule: session.rule, judgments: Object.freeze(judgments),
    dispositions: Object.freeze(dispositions),
    endpoints: Object.freeze({
      slots: Object.freeze({ S, H, P }), positions: Object.freeze(endpointPositions), reads: Object.freeze(reads), fields: Int32Array.from(decidedReads),
      names: plan.names,
      sources: Object.freeze({ positions: Object.freeze(sourcePositions), reads: Object.freeze(sources), uses: Int32Array.from(decidedSources) }),
    }),
  };
}

/** One discovery of a program run (docs/alg2/3-62-echoes.md): its checked operands and slot S of table positions. */
export interface DiscoveryPlan {
  readonly seeds: Value;
  readonly roles: Value;
  readonly r: number;
  readonly S: readonly number[];
  /** The traversal meter of this discovery. */
  readonly dw: DiscoverWork;
}

/**
 * Whole discovery as one step of a run of reads, discoveries and corrections
 * (docs/alg2/3-62-echoes.md, "One program instruction" 3–5). The seeds are queued in typed order,
 * marked on entry; their uses are the caller's, reserved before this call. With zero roles nothing
 * is visited. At each reached t, in visit order, one batch of incoming questions in role order then
 * S order, numbered from visit × r × |S|; each newly encountered citing Ref reserves r × |S| logical
 * uses before it is queued. Each individually valid response in demand order and each of its rows
 * in typed order can reach its citing Ref; a failed component adds nothing and never stops other
 * branches. At the end of a batch a known identity conflict wins; otherwise the walk completes and
 * then any failed request or inventory disagreement refuses incomplete. The implied-row check is
 * the caller's.
 */
export function traverseDiscovery(
  plan: DiscoveryPlan, acq: Acquirer,
): { readonly outcome: "passed"; readonly found: readonly Uint8Array[]; readonly visits: readonly DiscoveryVisit[] } | { readonly outcome: Failure } {
  const { r, S, dw } = plan;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const perVisit = r * S.length;
  const visits: DiscoveryVisit[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perVisit);
    DiscoverWork.reserve(dw, perVisit);
  }, dw);
  let failed = false;
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    const binding = bindKeys("incoming", incomingRefKeys(plan.roles, t, vw), vw);
    if (binding === null) throw new Error("incoming keys of a Ref have an exact key schema");
    const positions = acq.ask([{ kind: "discovery", first: visits.length * perVisit, binding, keys: r, slot: S, dw }]);
    visits.push(Object.freeze({ ref: t, positions: Object.freeze(positions) }));
    const outcome = comparison.outcome(positions);
    if (outcome === "identity-conflict") {
      DiscoverWork.refuse(dw);
      return { outcome };
    }
    if (positions.some(failedAt)) failed = true;
    explore(xs, positions, frontier);
  }
  if (failed || comparison.disagreement) {
    DiscoverWork.refuse(dw);
    return { outcome: "incomplete" };
  }
  return { outcome: "passed", found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * One visit of a whole-and-parts discovery of a program run (docs/alg2/3-63-inside.md): the
 * reached Ref; its |S| pointers positions in slot order; the distinct exposed positions in
 * increasing numeric order, each with its (slot position, local row) contributors in slot then
 * row order; then its (1 + p) × r × |S| incoming positions in (target, role, component) order.
 */
export interface PartsVisitRun {
  readonly ref: Uint8Array;
  /** The local demand of this visit's first pointers question. */
  readonly first: number;
  readonly pointers: readonly Position[];
  readonly exposed: readonly number[];
  /** Per exposed position: slot position and local row pairs, flat. */
  readonly contributors: readonly (readonly number[])[];
  readonly incoming: readonly Position[];
}

/**
 * Whole-and-parts discovery as one step of a run of reads, discoveries and corrections
 * (docs/alg2/3-63-inside.md, "A second source of questions" 3–6, with 3.27 §§2–6). The seeds are
 * queued in typed order; their (1 + r) × |S| uses each are the caller's, reserved before this call.
 * With zero roles nothing is visited. At each reached t two batches: strict pointers at {ref = t}
 * in S order, then, after reserving p × r × |S| more uses for the p distinct exposed positions,
 * strict incoming at Ref(t) and at Occurrence(t, i) for each exposed i in increasing order, every
 * role in typed order and every component of S at each target. Local demands count both batches
 * from zero in visit order. Only incoming rows of individually valid responses reach their citing
 * Refs; each new one reserves (1 + r) × |S| uses before it is queued. A known identity conflict at
 * the end of either batch wins; otherwise the walk completes and then any failed request or
 * inventory disagreement refuses incomplete. The implied-row check is the caller's.
 */
export function traverseDiscoveryParts(
  plan: DiscoveryPlan, acq: Acquirer,
): { readonly outcome: "passed"; readonly found: readonly Uint8Array[]; readonly visits: readonly PartsVisitRun[] } | { readonly outcome: Failure } {
  const { r, S, dw } = plan;
  const w = S.length;
  const xs = acq.x;
  const comparison = xs.comparison;
  const vw = ResponseWork.valueMeter(xs.rw);
  const perRef = demandsPerRef("whole-and-parts", r, w);
  const visits: PartsVisitRun[] = [];
  const frontier = new Frontier(r === 0 ? [] : seedRefs(plan.seeds, vw), () => {
    acq.target(perRef);
    DiscoverWork.reserve(dw, perRef);
  }, dw);
  let failed = false;
  let next = 0;
  const refuse = (outcome: Failure) => {
    DiscoverWork.refuse(dw);
    return { outcome };
  };
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    DiscoverWork.visit(dw);
    const first = next;
    // Batch 1: pointers at {ref = t} in S order.
    const pointersBinding = bindKeys("pointers", pointersKeys(t, vw), vw);
    if (pointersBinding === null) throw new Error("a pointers key has an exact key schema");
    const pointers = acq.ask([{ kind: "discovery", first, binding: pointersBinding, keys: 1, slot: S, dw }]);
    let outcome = comparison.outcome(pointers);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (pointers.some(failedAt)) failed = true;

    // The exposed positions, then p × r × |S| more uses before any incoming question is built.
    const { exposed, contributors } = exposedOf(dw, pointers);
    const more = exposed.length * r * w;
    acq.target(more);
    DiscoverWork.reserve(dw, more);

    // Batch 2: incoming at Ref(t), then at Occurrence(t, i) for each exposed i in increasing order.
    const parts: BatchPart[] = [];
    for (let i = -1; i < exposed.length; i += 1) {
      const keys = incomingTargetKeys(plan.roles, t, i < 0 ? null : exposed[i]!, vw);
      const binding = bindKeys("incoming", keys, vw);
      if (binding === null) throw new Error("incoming keys of a target have an exact key schema");
      parts.push({ kind: "discovery", first: first + w + (i + 1) * r * w, binding, keys: r, slot: S, dw });
    }
    const incoming = acq.ask(parts);
    next = first + w + (1 + exposed.length) * r * w;
    visits.push(Object.freeze({
      ref: t, first, pointers: Object.freeze(pointers), exposed: Object.freeze(exposed),
      contributors: Object.freeze(contributors.map((g) => Object.freeze(g))), incoming: Object.freeze(incoming),
    }));
    outcome = comparison.outcome(incoming);
    if (outcome === "identity-conflict") return refuse(outcome);
    if (incoming.some(failedAt)) failed = true;
    // Only incoming rows of individually valid responses emit citations.
    explore(xs, incoming, frontier);
  }
  if (failed || comparison.disagreement) return refuse("incomplete");
  return { outcome: "passed", found: frontier.found, visits: Object.freeze(visits) };
}

/**
 * The distinct positions of the individually valid pointers responses of one visit, each with its
 * (slot position, local row) contributors in slot then row order (3.27 §3). Only the verified
 * position of each kept 3.19 row is read: one map probe per received row, then one merge sort of
 * the distinct positions.
 */
function exposedOf(dw: DiscoverWork, pointers: readonly Position[]): { exposed: number[]; contributors: number[][] } {
  const index = new Map<number, number>();
  const found: number[] = [];
  const groups: number[][] = [];
  for (let d = 0; d < pointers.length; d += 1) {
    const p = pointers[d]!;
    if (p.response === null || !p.response.ok) continue;
    const rows = openResponse(p.response.response).rows;
    DiscoverWork.pointerRows(dw, rows.length);
    for (let row = 0; row < rows.length; row += 1) {
      const at = rows[row]!.position;
      if (at === null) throw new Error("a pointers row keeps its verified position");
      let g = index.get(at);
      if (g === undefined) {
        g = found.length;
        index.set(at, g);
        found.push(at);
        groups.push([]);
      }
      groups[g]!.push(d, row);
    }
  }
  const exposed = sortPositions(found, dw);
  DiscoverWork.positions(dw, exposed.length);
  return { exposed, contributors: exposed.map((at) => groups[index.get(at)!]!) };
}

/** Whether one strict position failed individually: its coverage or its response. */
const failedAt = (p: Position): boolean => !p.coverage.ok || p.response === null || !p.response.ok;

/** Size, charge and build q for every key, then every slot column in slot order, with global column positions. */
function slotBatch(x: Traverse, binding: KeyBinding, keys: number, slot: readonly number[], dw: DiscoverWork, out: Batch): void {
  for (let j = 0; j < keys; j += 1) {
    for (const k of slot) {
      const octets = questionOctets(x.prefixes[k]!, binding, j, x.requests);
      if (octets > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
      x.totals.octets(octets);
      out.questions.push(buildQuestion(x.prefixes[k]!, binding, j, x.requests));
      out.columns.push(k);
      out.meters.push(dw);
      DiscoverWork.question(dw, octets);
    }
  }
}
