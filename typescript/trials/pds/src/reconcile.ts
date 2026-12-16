// Slice 2.9 (docs/alg2/2-9-inline-retry.md): did the inline write reach the repository?
//
// A publisher fixes the intended member before dispatch: DID, collection, key, record CID and an
// owned copy of the exact bytes. The writer's acknowledgment, the result of reconciliation and the
// reader's evidence are separate facts.
//
// After an uncertain create or an occupied key, the publisher makes one fresh unauthenticated
// getRecord at the selected DID, collection and key, without a CID query, through the service that
// an independent binding names for that DID. No binding means no request and an unresolved
// attempt. The read goes through the existing bounded reply, JSON carrier and member checks
// (chapter 17 §3), and one decision (decide) turns what it observed into one of three outcomes:
//
// - satisfied: the selected location, the exact canonical record CID and an admitted member
//   byte-equal to the intended one. Bytes are compared even after digest equality. Only this read
//   goes to recovery.
// - conflict: the record passed steps 1–3 and its CID differs from the intended CID, whatever a
//   later step reports (kept as `later`); or unequal member bytes at a shared digest. No blob
//   request is ever sent here.
// - unresolved: anything else, including transport and wrapper failures, invalid records,
//   unverified CIDs, a local limit and a missing binding. It admits nothing, proves no vacancy and
//   authorizes no write. The HTTP status and bounded XRPC error name are kept when available;
//   neither decides vacancy.
//
// The read never writes. A caller may separately authorize one create-only retry of the identical
// bytes (gate, retry): an unresolved attempt, continuing permission, no known removal, and a
// vacancy at that same path established after the attempt's last dispatch. The premises are
// explicit inputs. Nothing here derives one from a server reply. A retry sends the attempt's own
// snapshot, and when it does not receive a matching acknowledgment it reads once and stops: no
// overwrite, delete or retry loop.

import { createHash } from "node:crypto";
import { request, type TransportFailure } from "./http.ts";
import type { Member } from "./fixture.ts";
import { createRecord, readLog, xrpcError, type Ack, type Read, type Session } from "./xrpc.ts";
import {
  checkJsonCarrier,
  COLLECTION,
  ExecutionLimit,
  inspectCarried,
  prepareJsonRecord,
  readRecordReply,
  Work,
  type CarrierResult,
  type DeliveryResult,
} from "./witness.ts";

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** A logical clock. Each dispatch and each established premise takes the next tick. */
export class Clock {
  #now = 0;
  tick(): number {
    this.#now += 1;
    return this.#now;
  }
}

/** The member a publisher intends at one location, fixed before dispatch. */
export interface Intended extends Member {
  readonly did: string;
  readonly collection: string;
  readonly octets: number;
}

/**
 * Snapshots the member before dispatch: an owned copy of the exact bytes, prepared again, whose key
 * and record CID must be the member's. A caller that later reuses its buffer changes nothing here.
 */
export function intend(did: string, member: Member, work: Work = new Work()): Intended {
  const bytes = new Uint8Array(member.bytes);
  Work.copy(work, bytes.length);
  const prepared = prepareJsonRecord(bytes, work);
  if (!prepared.ok || prepared.blob !== null) throw new Error(`${member.name} is not an inline member`);
  if (prepared.key !== member.key || prepared.cid !== member.cid) throw new Error(`${member.name} is not the member it names`);
  // Readonly fields alone still expose writable typed arrays during a delayed retry.
  const copy = (data: Uint8Array) => {
    Work.copy(work, data.length);
    return new Uint8Array(data);
  };
  return Object.freeze({
    name: member.name, did, collection: COLLECTION, key: prepared.key, cid: prepared.cid, octets: bytes.length,
    get bytes() { return copy(bytes); },
    get record() { return copy(prepared.record); },
    get json() { return copy(prepared.json); },
  });
}

// ---------------------------------------------------------------------------------------------
// One dispatch and the publisher's view of it

/** What the publisher saw of its create. A withheld reply reaches only the experiment's log. */
export type View =
  | { readonly status: "acknowledged" }
  | {
      readonly status: "uncertain";
      /** withheld at the client boundary, stipulated as a fixture premise, or the writer's own reason. */
      readonly reason: "withheld" | "stipulated" | Extract<Ack, { status: "unresolved" }>["reason"];
      readonly failure: TransportFailure | null;
      readonly httpStatus: number | null;
      readonly error: string | null;
    };

export interface Attempt {
  readonly intended: Intended;
  /** The tick of this attempt's last dispatch. */
  readonly lastDispatch: number;
  /** The service's reply as the transport returned it, for the experiment's log. Null when nothing was sent. */
  readonly ack: Ack | null;
  readonly view: View;
}

/**
 * One create-only write of the intended snapshot with the existing writer. With `withhold`, the
 * reply is kept in the experiment's log and the publisher sees an uncertain write: the simulated
 * loss of a create response.
 */
async function dispatch(port: number, session: Session, intended: Intended, clock: Clock, options: { withhold?: boolean } = {}): Promise<Attempt> {
  if (session.did !== intended.did) throw new TypeError("a publisher writes only to its own repository");
  const lastDispatch = clock.tick();
  const ack = await createRecord(port, session, intended);
  if (options.withhold === true) {
    return { intended, lastDispatch, ack, view: { status: "uncertain", reason: "withheld", failure: null, httpStatus: null, error: null } };
  }
  if (ack.status === "acknowledged") return { intended, lastDispatch, ack, view: { status: "acknowledged" } };
  return { intended, lastDispatch, ack, view: { status: "uncertain", reason: ack.reason, failure: ack.failure, httpStatus: ack.httpStatus, error: ack.error } };
}

/** A fixture premise: an earlier dispatch of this attempt whose outcome is unresolved. No request. */
export function stipulate(intended: Intended, clock: Clock): { attempt: Attempt; settlement: Settlement } {
  const attempt: Attempt = {
    intended,
    lastDispatch: clock.tick(),
    ack: null,
    view: { status: "uncertain", reason: "stipulated", failure: null, httpStatus: null, error: null },
  };
  const read: Read = { ok: false, did: intended.did, key: intended.key, stage: "stipulated", reason: "earlier unresolved dispatch", replyOctets: null };
  const settlement: Settlement = {
    outcome: "unresolved",
    did: intended.did,
    collection: intended.collection,
    key: intended.key,
    requested: false,
    stage: "stipulated",
    reason: "earlier unresolved dispatch",
    httpStatus: null,
    error: null,
    cid: null,
    later: null,
    replyOctets: null,
    replySha256: null,
    read,
  };
  pending.set(attempt, { settlement, clock });
  return { attempt, settlement };
}

// ---------------------------------------------------------------------------------------------
// Reconciliation: one fresh read, one decision

/** The independent binding of a DID to a service. Null: no binding, so no request. */
export type Binding = (did: string) => number | null;

/** What one reconciliation read observed, before any decision. */
export type Observation =
  | { readonly kind: "no-service" }
  | {
      readonly kind: "transport";
      readonly failure: TransportFailure;
      readonly httpStatus: number | null;
      readonly error: string | null;
      readonly replyOctets: number | null;
    }
  | { readonly kind: "reply"; readonly replyOctets: number; readonly replySha256: string }
  | { readonly kind: "limit"; readonly replyOctets: number; readonly replySha256: string }
  | {
      readonly kind: "record";
      /** The record CID the reply advertised. */
      readonly cid: string;
      /** 17 §3 steps 1–4 and the member digest of step 5. */
      readonly carried: CarrierResult;
      /** Member inspection after a carrier pass, else null. */
      readonly inspected: DeliveryResult | null;
      readonly replyOctets: number;
      readonly replySha256: string;
      readonly padded: boolean;
    };

export interface Settlement {
  readonly outcome: "satisfied" | "conflict" | "unresolved";
  /** The location read: always the intended DID, collection and key. */
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  /** True when a getRecord was sent. */
  readonly requested: boolean;
  readonly stage: "service" | "transport" | "reply" | "limit" | "record" | "member" | "bytes" | "exact" | "stipulated";
  readonly reason: string;
  /** The HTTP status and bounded XRPC error name of a failed read, when available. Neither decides vacancy. */
  readonly httpStatus: number | null;
  readonly error: string | null;
  /** The advertised record CID, when the record passed steps 1–3. */
  readonly cid: string | null;
  /** For a conflict: the result of a later step of 17 §3 or of member inspection, or null when every step passed. */
  readonly later: string | null;
  readonly replyOctets: number | null;
  readonly replySha256: string | null;
  /**
   * What recovery receives. The admitted read only when satisfied. Otherwise a failed read that
   * supplies nothing: a conflict or an unresolved attempt admits no evidence.
   */
  readonly read: Read;
}

/** The refusals of 17 §3 steps 1–3. Any other carrier result means the record passed them. */
const STEPS_1_TO_3: readonly string[] = ["invalid-location", "invalid-record", "record-mismatch"];

const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(b);

/**
 * The one decision for an observation at the intended location. The real read and the symbolic
 * controls both come through here.
 */
export function decide(intended: Intended, observation: Observation, work: Work = new Work()): Settlement {
  const base = { did: intended.did, collection: intended.collection, key: intended.key, cid: null, later: null };
  const unresolved = (
    stage: Settlement["stage"],
    reason: string,
    more: { requested?: boolean; httpStatus?: number | null; error?: string | null; replyOctets?: number | null; replySha256?: string | null; cid?: string | null } = {},
  ): Settlement => {
    const { requested = true, httpStatus = null, error = null, replyOctets = null, replySha256 = null, cid = null } = more;
    const readStage = stage === "service" || stage === "limit" || stage === "transport" || stage === "reply" || stage === "record" || stage === "member" || stage === "stipulated" ? stage : "record";
    return {
      ...base,
      outcome: "unresolved",
      requested,
      stage,
      reason,
      httpStatus,
      error,
      cid,
      replyOctets,
      replySha256,
      read: { ok: false, did: intended.did, key: intended.key, stage: readStage, reason, replyOctets, httpStatus, error },
    };
  };

  switch (observation.kind) {
    case "no-service":
      return unresolved("service", "no-binding", { requested: false });
    case "transport":
      return unresolved("transport", observation.failure, observation);
    case "reply":
      return unresolved("reply", "unavailable", { httpStatus: 200, ...observation });
    case "limit":
      // The read is unfinished: a local ceiling is never evidence about the repository.
      return unresolved("limit", "local-limit", { httpStatus: 200, ...observation });
  }

  const { carried, inspected, replyOctets, replySha256 } = observation;
  const seen = { httpStatus: 200, replyOctets, replySha256 };
  if (!carried.ok && STEPS_1_TO_3.includes(carried.reason)) return unresolved("record", carried.reason, seen);
  // Steps 1–3 passed: the advertised CID is the checked CID of the record at this location.
  const later = !carried.ok ? carried.reason : inspected !== null && !inspected.ok ? inspected.reason : null;
  const conflict = (stage: Settlement["stage"], reason: string, laterResult: string | null): Settlement => ({
    ...base,
    outcome: "conflict",
    requested: true,
    stage,
    reason,
    ...seen,
    error: null,
    cid: observation.cid,
    later: laterResult,
    read: { ok: false, did: intended.did, key: intended.key, stage: "conflict", reason, replyOctets, httpStatus: 200, error: null },
  });
  if (observation.cid !== intended.cid) return conflict("record", "another-occupant", later);
  // The intended record CID with a later failure: no admitted member. Unreachable without a collision.
  if (later !== null || inspected === null || !inspected.ok) return unresolved("member", later ?? "not-inspected", { ...seen, cid: observation.cid });
  if (inspected.carrier.did !== intended.did || inspected.carrier.key !== intended.key || inspected.carrier.collection !== intended.collection) {
    return unresolved("reply", "wrong-location", { ...seen, cid: observation.cid });
  }
  // Compare the bytes even after digest equality.
  Work.compare(work, intended.octets);
  if (!same(inspected.member, intended.bytes)) return conflict("bytes", "unequal-bytes", null); // MUTATION:skip-byte-compare
  return {
    ...base,
    outcome: "satisfied",
    requested: true,
    stage: "exact",
    reason: "exact",
    ...seen,
    error: null,
    cid: observation.cid,
    read: {
      ok: true,
      did: inspected.carrier.did,
      key: inspected.carrier.key,
      cid: inspected.carrier.cid,
      kind: inspected.outcome.kind,
      inclusion: inspected.carrier.inclusion,
      member: inspected.member,
      replyOctets,
      replySha256,
      padded: observation.padded,
      blob: null,
    },
  };
}

/** Every settlement of this process, in order, for the report. Nothing here consults it. */
export const settlementLog: Settlement[] = [];

function settle(settlement: Settlement): Settlement {
  settlementLog.push(settlement);
  if (settlement.requested) readLog.push(settlement.read);
  return settlement;
}

/**
 * One fresh unauthenticated getRecord at the intended DID, collection and key, with no CID query,
 * through the service that the binding names for that DID. Never writes, lists, follows a redirect
 * or reads another repository. The result is decided by `decide` alone.
 */
export async function reconcile(resolve: Binding, intended: Intended, work: Work = new Work()): Promise<Settlement> {
  const port = resolve(intended.did);
  if (port === null) return settle(decide(intended, { kind: "no-service" }, work));
  const query = `repo=${encodeURIComponent(intended.did)}&collection=${intended.collection}&rkey=${intended.key}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.repo.getRecord?${query}`, member: intended.name });
  let observation: Observation;
  if (!result.ok) {
    observation = { kind: "transport", failure: result.failure, httpStatus: result.status, error: xrpcError(result.body).error, replyOctets: result.received };
  } else {
    const body = result.body;
    const replySha256 = sha256(body);
    try {
      const reply = readRecordReply(intended.did, intended.key, body, work);
      if (!reply.ok) observation = { kind: "reply", replyOctets: body.length, replySha256 };
      else {
        const carried = checkJsonCarrier(reply.delivery, work);
        const inspected = carried.ok ? inspectCarried(carried, work) : null;
        const padded = Buffer.from(body).includes('="');
        observation = { kind: "record", cid: reply.delivery.cid, carried, inspected, replyOctets: body.length, replySha256, padded };
      }
    } catch (error) {
      if (!(error instanceof ExecutionLimit)) throw error;
      observation = { kind: "limit", replyOctets: body.length, replySha256 };
    }
  }
  return settle(decide(intended, observation, work)); // MUTATION:reuse-earlier-a
}

// ---------------------------------------------------------------------------------------------
// Publication: one create, then one read unless a matching acknowledgment reached the publisher

// Only an unresolved original dispatch can authorize a retry. Keep its own observation
// and clock together, even when two publishers use exactly the same path.
const pending = new WeakMap<Attempt, { settlement: Settlement; clock: Clock }>();

export interface Published {
  readonly attempt: Attempt;
  /** Null when the publisher saw a matching acknowledgment: nothing to reconcile. */
  readonly settlement: Settlement | null;
}

/**
 * One create-only write of the intended snapshot. Unless the publisher sees a matching
 * acknowledgment, one fresh read settles it. A failed create stays visible beside its settlement.
 */
export async function publish(
  port: number,
  resolve: Binding,
  session: Session,
  intended: Intended,
  clock: Clock,
  work: Work = new Work(),
  options: { withhold?: boolean } = {},
): Promise<Published> {
  const initial = await sendOnce(port, resolve, session, intended, clock, work, options);
  if (initial.settlement?.outcome === "unresolved") {
    pending.set(initial.attempt, { settlement: initial.settlement, clock });
  }
  return initial;
}

async function sendOnce(
  port: number, resolve: Binding, session: Session, intended: Intended, clock: Clock,
  work: Work, options: { withhold?: boolean } = {},
): Promise<Published> {
  const attempt = await dispatch(port, session, intended, clock, options);
  if (attempt.view.status === "acknowledged") return { attempt, settlement: null };
  // An error at an occupied key is not success, and RecordNotFound is not vacancy: read once.
  const settlement = await reconcile(resolve, intended, work); // MUTATION:occupied-is-success
  return { attempt, settlement };
}

// ---------------------------------------------------------------------------------------------
// The retry gate

/** A vacancy at one path, established independently at a tick. Never derived from a server reply here. */
export interface Vacancy {
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly at: number;
}

/** The caller's explicit premises for one retry. */
export interface Premises {
  /** Continuing permission to publish this exact delivery. */
  readonly permission: "continuing" | "ended";
  /** A known deliberate removal at this path ends the old permission. */
  readonly removal: "none" | "known";
  readonly vacancy: Vacancy | null;
}

export type GateRefusal =
  | "satisfied"
  | "conflict"
  | "removed"
  | "no-permission"
  | "changed-bytes"
  | "not-pending"
  | "no-vacancy"
  | "other-path"
  | "stale-vacancy";

export type Gate = { readonly allowed: true } | { readonly allowed: false; readonly reason: GateRefusal };

/**
 * Whether one create-only retry of `bytes` may follow this attempt. Requires an unresolved
 * settlement of this attempt, continuing permission, no known removal, the identical bytes, and a
 * vacancy at this same path established after the attempt's last dispatch. Sends nothing.
 */
export function gate(attempt: Attempt, settlement: Settlement, premises: Premises, bytes: Uint8Array, work: Work = new Work()): Gate {
  const path = attempt.intended;
  if (settlement.did !== path.did || settlement.collection !== path.collection || settlement.key !== path.key) {
    throw new TypeError("the settlement belongs to another path");
  }
  // A satisfied or conflicting read ends the retry, whatever premises are supplied.
  if (settlement.outcome !== "unresolved") return { allowed: false, reason: settlement.outcome };
  if (pending.get(attempt)?.settlement !== settlement) return { allowed: false, reason: "not-pending" };
  if (premises.removal !== "none") return { allowed: false, reason: "removed" };
  if (premises.permission !== "continuing") return { allowed: false, reason: "no-permission" };
  const original = path.bytes;
  Work.compare(work, Math.min(bytes.length, original.length));
  if (!same(bytes, original)) return { allowed: false, reason: "changed-bytes" };
  const vacancy = premises.vacancy; // MUTATION:notfound-vacancy
  if (vacancy === null) return { allowed: false, reason: "no-vacancy" };
  if (vacancy.did !== path.did || vacancy.collection !== path.collection || vacancy.key !== path.key) return { allowed: false, reason: "other-path" };
  if (!(vacancy.at > attempt.lastDispatch)) return { allowed: false, reason: "stale-vacancy" };
  return { allowed: true };
}

export interface Retry {
  readonly gate: Gate;
  /** The one retry, only when the gate allowed it. Null: zero writes. */
  readonly result: Promise<Published> | null;
}

/** Check the premises at dispatch, even when a caller checked them earlier to plan a retry. */
export function retry(
  port: number,
  resolve: Binding,
  session: Session,
  attempt: Attempt,
  settlement: Settlement,
  premises: Premises,
  bytes: Uint8Array,
  clock: Clock,
  work: Work = new Work(),
): Retry {
  const decision = gate(attempt, settlement, premises, bytes, work);
  if (!decision.allowed) {
    if (decision.reason === "removed" || decision.reason === "no-permission") pending.delete(attempt);
    return { gate: decision, result: null };
  }
  if (pending.get(attempt)?.clock !== clock) throw new TypeError("retry requires the original clock");
  // Consume before yielding. A second caller cannot race this create or retry it again.
  pending.delete(attempt);
  return { gate: decision, result: sendOnce(port, resolve, session, attempt.intended, clock, work) };
}
