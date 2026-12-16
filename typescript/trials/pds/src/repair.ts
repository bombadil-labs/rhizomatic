// Slice 2.10 (docs/alg2/2-10-blob-repair.md): can a reader fetch the blob again?
//
// A record still names Large, but the download fails. One authorized publisher may upload the
// identical bytes once, with the record in place. No create, update, delete, listing, inline retry
// gate or vacancy premise.
//
// The publisher fixes the intended delivery before anything else: DID, collection, key, record
// CID, raw CID, size and an owned copy of the exact bytes (intendBlob). One fresh read
// (readBlobOnce) is one unauthenticated getRecord at the intended path without a CID query, then at
// most one unauthenticated getBlob, only when the record passes 17 §3 through step 4 as
// `blob-unavailable` at the intended record CID. The getBlob body, an error body included, is
// bounded by the intended size. One decision turns what the read observed into:
//
// - satisfied: the intended record CID and a download whose recheck admits a member byte-equal to
//   the intended bytes. Only this read goes to recovery.
// - conflict: the record passed 17 §3 steps 1–3 and its CID differs from the intended CID,
//   whatever a later step reports (kept as `later`). No getBlob at that read.
// - unresolved: anything else. `missing` names one of the two exact missing-blob responses that
//   offer a repair in this trial: a complete HTTP 400 with JSON error `InvalidRequest` and message
//   exactly `Blob not found`, or a complete HTTP 400 with error `BlobNotFound`. No response proves
//   deletion or grants permission.
//
// repairBlob runs one sequence: a read, and only on an offered missing blob the dispatch check
// (continuing permission for this exact delivery, the bound service and the account's session,
// read at dispatch), one uploadBlob of the exact snapshot with the strict descriptor check of 2.6,
// and after a matching upload one more fresh read that alone decides. No second repair, no record
// write, no saved failure that can authorize a later send. The attempt that comes back is deeply
// frozen. This module never touches the filesystem.

import { createHash } from "node:crypto";
import { jsonMedia, request, type Meta, type TransportFailure } from "./http.ts";
import { rawCid, type BlobMember } from "./fixture.ts";
import type { Binding } from "./reconcile.ts";
import { uploadBlob, type Read, type Session, type Upload } from "./xrpc.ts";
import {
  checkJsonCarrier,
  COLLECTION,
  ExecutionLimit,
  inspectJsonDelivery,
  prepareJsonRecord,
  readRecordReply,
  Work,
  type CarrierResult,
  type Delivery,
} from "./witness.ts";

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
/** Bound on any service text kept as evidence. */
export const EVIDENCE_CHARS = 200;
/** The message of the disk store's missing-file response in the locked service. */
export const BLOB_NOT_FOUND = "Blob not found";

/** Deep freeze. Typed arrays stay as they are: they are owned copies that no caller shares. */
export function freeze<T>(value: T): T {
  if (typeof value !== "object" || value === null || ArrayBuffer.isView(value) || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) freeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
}

// ---------------------------------------------------------------------------------------------
// The intended delivery, fixed before anything else

export interface IntendedBlob {
  readonly name: string;
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  /** The record CID. */
  readonly cid: string;
  readonly rawCid: string;
  readonly size: number;
  readonly sha256: string;
  /** Each read returns a fresh copy. */
  readonly bytes: Uint8Array;
  readonly record: Uint8Array;
  readonly json: Uint8Array;
}

/**
 * Snapshots a blob member: an owned copy of the bytes, prepared again, whose key, record CID and
 * raw CID must be the member's. A caller that later reuses its buffer changes nothing here.
 */
export function intendBlob(did: string, member: BlobMember, work: Work = new Work()): IntendedBlob {
  const bytes = new Uint8Array(member.bytes);
  Work.copy(work, bytes.length);
  const prepared = prepareJsonRecord(bytes, work);
  if (!prepared.ok || prepared.blob === null) throw new Error(`${member.name} is not a blob member`);
  if (prepared.key !== member.key || prepared.cid !== member.cid) throw new Error(`${member.name} is not the member it names`);
  if (prepared.blob.cid !== member.rawCid || rawCid(prepared.key) !== member.rawCid) throw new Error(`${member.name} has another raw CID`);
  const copy = (data: Uint8Array): Uint8Array => {
    Work.copy(work, data.length);
    return new Uint8Array(data);
  };
  return Object.freeze({
    name: member.name, did, collection: COLLECTION, key: prepared.key, cid: prepared.cid, rawCid: prepared.blob.cid,
    size: bytes.length, sha256: sha256(bytes),
    get bytes() { return copy(bytes); },
    get record() { return copy(prepared.record); },
    get json() { return copy(prepared.json); },
  });
}

/** The snapshot as the uploader takes it, built at dispatch. */
function asMember(intended: IntendedBlob): BlobMember {
  return { name: intended.name, bytes: intended.bytes, key: intended.key, cid: intended.cid, record: intended.record, json: intended.json, rawCid: intended.rawCid };
}

// ---------------------------------------------------------------------------------------------
// One fresh read: what it observed, and one decision

export type MissingKind = "InvalidRequest" | "BlobNotFound";

/** What the getRecord of one read observed. */
export type RecordObservation =
  | { readonly kind: "no-service" }
  | { readonly kind: "transport"; readonly failure: TransportFailure; readonly httpStatus: number | null; readonly error: string | null; readonly octets: number | null }
  | { readonly kind: "reply"; readonly reason: string; readonly octets: number; readonly sha256: string }
  | { readonly kind: "limit"; readonly octets: number; readonly sha256: string }
  | {
      readonly kind: "record";
      readonly cid: string;
      readonly carried: CarrierResult;
      readonly delivery: Delivery;
      readonly octets: number;
      readonly sha256: string;
    };

/** What the one getBlob of a read observed. */
export type DownloadObservation =
  | {
      readonly kind: "transport";
      readonly failure: TransportFailure;
      readonly httpStatus: number | null;
      /** The complete bounded body of a non-200 response, else null. */
      readonly body: Uint8Array | null;
      readonly meta: Meta | null;
      readonly received: number | null;
    }
  | { readonly kind: "bytes"; readonly bytes: Uint8Array; readonly meta: Meta };

/** Bounded evidence of the getRecord. No body. */
export interface RecordEvidence {
  readonly requested: boolean;
  readonly httpStatus: number | null;
  readonly outcome: "ok" | TransportFailure | null;
  readonly error: string | null;
  readonly octets: number | null;
  readonly sha256: string | null;
}

/** Bounded evidence of the getBlob. No body beyond its length, digest and a bounded error text. */
export interface DownloadEvidence {
  readonly httpStatus: number | null;
  readonly outcome: "ok" | TransportFailure;
  readonly contentType: readonly string[];
  readonly ceiling: number;
  readonly octets: number | null;
  readonly sha256: string | null;
  /** The JSON error name and message, each cut to EVIDENCE_CHARS, with the message's full length. */
  readonly error: string | null;
  readonly message: string | null;
  readonly messageChars: number | null;
}

export interface BlobRead {
  readonly outcome: "satisfied" | "conflict" | "unresolved";
  /** The location read: always the intended DID, collection and key. */
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly stage: "service" | "transport" | "reply" | "limit" | "record" | "download" | "blob" | "member" | "bytes" | "exact";
  readonly reason: string;
  /** One of the two exact missing-blob responses, else null. Only this offers a repair. */
  readonly missing: MissingKind | null;
  /** The advertised record CID once the record passed 17 §3 steps 1–3, else null. */
  readonly cid: string | null;
  /** For a conflict, the result of a later step of 17 §3, else null. */
  readonly later: string | null;
  readonly record: RecordEvidence;
  /** Null when no getBlob was sent at this read. */
  readonly download: DownloadEvidence | null;
  /** What recovery receives: an admitted member only when satisfied, else a failed read. */
  readonly read: Read;
}

/** The refusals of 17 §3 steps 1–3. */
const STEPS_1_TO_3: readonly string[] = ["invalid-location", "invalid-record", "record-mismatch"];

// JSON.parse keeps only the last occurrence of a name. In a valid JSON
// object each top-level colon outside strings marks one original field.
// Count them before relying on the decoded names for an upload decision.
function fieldCount(json: string): number {
  let depth = 0, count = 0;
  let quoted = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (depth === 1 && c === ":") count++;
  }
  return count;
}

/** A JSON error object with unique top-level names, or null. */
function errorFields(body: Uint8Array | null): { error: string | null; message: string | null } | null {
  if (body === null) return null;
  try {
    const json = strictUtf8.decode(body);
    const value: unknown = JSON.parse(json);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    if (Object.keys(value).length !== fieldCount(json)) return null;
    const record = value as Record<string, unknown>;
    const text = (name: string): string | null => (Object.hasOwn(record, name) && typeof record[name] === "string" ? record[name] : null);
    return { error: text("error"), message: text("message") };
  } catch {
    return null;
  }
}

/**
 * The two exact missing-blob responses of this trial: a complete HTTP 400 with one JSON media type
 * whose error is BlobNotFound, or whose error is InvalidRequest with message exactly
 * `Blob not found`. Anything else, a redirect, reset, truncated or unrelated 400 included, is null.
 */
export function missingKind(observation: DownloadObservation): MissingKind | null {
  if (observation.kind !== "transport" || observation.failure !== "status" || observation.httpStatus !== 400 || observation.body === null) return null;
  const types = observation.meta?.contentType ?? [];
  if (types.length !== 1 || !jsonMedia(types[0])) return null;
  const fields = errorFields(observation.body);
  if (fields === null) return null;
  if (fields.error === "BlobNotFound") return "BlobNotFound";
  if (fields.error === "InvalidRequest" && fields.message === BLOB_NOT_FOUND) return "InvalidRequest";
  return null;
}

const bounded = (text: string | null): string | null => (text === null ? null : text.slice(0, EVIDENCE_CHARS));

function recordEvidence(observation: RecordObservation): RecordEvidence {
  switch (observation.kind) {
    case "no-service":
      return { requested: false, httpStatus: null, outcome: null, error: null, octets: null, sha256: null };
    case "transport":
      return { requested: true, httpStatus: observation.httpStatus, outcome: observation.failure, error: bounded(observation.error), octets: observation.octets, sha256: null };
    default:
      return { requested: true, httpStatus: 200, outcome: "ok", error: null, octets: observation.octets, sha256: observation.sha256 };
  }
}

function downloadEvidence(observation: DownloadObservation, ceiling: number): DownloadEvidence {
  if (observation.kind === "bytes") {
    return {
      httpStatus: 200, outcome: "ok", contentType: observation.meta.contentType, ceiling, octets: observation.bytes.length,
      sha256: sha256(observation.bytes), error: null, message: null, messageChars: null,
    };
  }
  const fields = errorFields(observation.body);
  return {
    httpStatus: observation.httpStatus,
    outcome: observation.failure,
    contentType: observation.meta?.contentType ?? [],
    ceiling,
    octets: observation.body === null ? observation.received : observation.body.length,
    sha256: observation.body === null ? null : sha256(observation.body),
    error: bounded(fields?.error ?? null),
    message: bounded(fields?.message ?? null),
    messageChars: fields?.message?.length ?? null,
  };
}

/** Either a settled read, or the checked record whose blob one getBlob may fetch. */
export type RecordJudgment = { readonly settled: BlobRead } | { readonly fetch: Delivery; readonly evidence: RecordEvidence };

type FailedStage = Extract<Read, { ok: false }>["stage"];

function failed(intended: IntendedBlob, stage: FailedStage, reason: string, record: RecordEvidence, download: DownloadEvidence | null): Read {
  return { ok: false, did: intended.did, key: intended.key, stage, reason, replyOctets: record.octets, downloaded: download !== null, httpStatus: download?.httpStatus ?? record.httpStatus, error: download?.error ?? record.error };
}

/** The decision for the getRecord of one read. Sends nothing. */
export function judgeRecord(intended: IntendedBlob, observation: RecordObservation): RecordJudgment {
  const evidence = recordEvidence(observation);
  const base = { did: intended.did, collection: intended.collection, key: intended.key, missing: null, later: null, record: evidence, download: null };
  const unresolved = (stage: BlobRead["stage"], reason: string, cid: string | null = null): RecordJudgment => {
    const readStage: FailedStage = stage === "service" || stage === "transport" || stage === "reply" || stage === "limit" ? stage : "record";
    return { settled: { ...base, outcome: "unresolved", stage, reason, cid, read: failed(intended, readStage, reason, evidence, null) } };
  };
  switch (observation.kind) {
    case "no-service":
      return unresolved("service", "no-binding");
    case "transport":
      return unresolved("transport", observation.failure);
    case "reply":
      return unresolved("reply", observation.reason);
    case "limit":
      // The read is unfinished: a local ceiling is never evidence about the repository.
      return unresolved("limit", "local-limit");
  }
  const { carried, cid } = observation;
  if (!carried.ok && STEPS_1_TO_3.includes(carried.reason)) return unresolved("record", carried.reason);
  // Steps 1–3 passed: the advertised CID is the checked CID of the record at this location.
  if (cid !== intended.cid) {
    const later = carried.ok ? null : carried.reason;
    return {
      settled: {
        ...base, outcome: "conflict", stage: "record", reason: "another-occupant", cid, later,
        read: failed(intended, "conflict", "another-occupant", evidence, null),
      },
    };
  }
  // The intended record CID: only its descriptor, checked through step 4 without bytes, may lead to a download.
  if (carried.ok || carried.reason !== "blob-unavailable") return unresolved("record", carried.ok ? "not-a-blob" : carried.reason, cid);
  return { fetch: observation.delivery, evidence };
}

/** The decision for the one getBlob of a read: the recheck with only these octets. Sends nothing. */
export function judgeDownload(
  intended: IntendedBlob,
  delivery: Delivery,
  evidence: RecordEvidence,
  observation: DownloadObservation,
  work: Work = new Work(),
): BlobRead {
  const download = downloadEvidence(observation, intended.size);
  const base = { did: intended.did, collection: intended.collection, key: intended.key, cid: delivery.cid, later: null, record: evidence, download };
  if (observation.kind === "transport") {
    const missing = missingKind(observation);
    return { ...base, outcome: "unresolved", stage: "download", reason: observation.failure, missing, read: failed(intended, "download", observation.failure, evidence, download) };
  }
  let delivered;
  try {
    delivered = inspectJsonDelivery({ ...delivery, blob: observation.bytes }, work);
  } catch (error) {
    if (!(error instanceof ExecutionLimit)) throw error;
    return { ...base, outcome: "unresolved", stage: "limit", reason: "local-limit", missing: null, read: failed(intended, "limit", "local-limit", evidence, download) };
  }
  if (!delivered.ok) {
    const stage = delivered.stage === "carrier" ? "blob" : "member";
    return { ...base, outcome: "unresolved", stage, reason: delivered.reason, missing: null, read: failed(intended, stage, delivered.reason, evidence, download) };
  }
  if (delivered.carrier.did !== intended.did || delivered.carrier.key !== intended.key || delivered.carrier.collection !== intended.collection) {
    return { ...base, outcome: "unresolved", stage: "reply", reason: "wrong-location", missing: null, read: failed(intended, "reply", "wrong-location", evidence, download) };
  }
  // Compare the bytes even after digest equality.
  Work.compare(work, intended.size);
  if (!Buffer.from(delivered.member).equals(intended.bytes)) {
    return { ...base, outcome: "conflict", stage: "bytes", reason: "unequal-bytes", missing: null, read: failed(intended, "conflict", "unequal-bytes", evidence, download) };
  }
  return {
    ...base,
    outcome: "satisfied",
    stage: "exact",
    reason: "exact",
    missing: null,
    read: {
      ok: true,
      did: delivered.carrier.did,
      key: delivered.carrier.key,
      cid: delivered.carrier.cid,
      kind: delivered.outcome.kind,
      inclusion: delivered.carrier.inclusion,
      member: delivered.member,
      replyOctets: evidence.octets ?? 0,
      replySha256: evidence.sha256 ?? "",
      padded: false,
      blob: { did: intended.did, cid: intended.rawCid, octets: observation.bytes.length, sha256: download.sha256 ?? "" },
    },
  };
}

/** Every fresh read of this process, in order, for the report. Nothing here consults it. */
export const blobReadLog: BlobRead[] = [];

/** One unauthenticated getRecord at the intended path, without a CID query. Never writes. */
async function observeRecord(port: number, intended: IntendedBlob, work: Work): Promise<RecordObservation> {
  const query = `repo=${encodeURIComponent(intended.did)}&collection=${intended.collection}&rkey=${intended.key}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.repo.getRecord?${query}`, member: intended.name });
  if (!result.ok) {
    return { kind: "transport", failure: result.failure, httpStatus: result.status, error: errorFields(result.body)?.error ?? null, octets: result.received };
  }
  const body = result.body;
  const digest = sha256(body);
  try {
    const reply = readRecordReply(intended.did, intended.key, body, work);
    if (!reply.ok) return { kind: "reply", reason: reply.reason, octets: body.length, sha256: digest };
    const carried = checkJsonCarrier(reply.delivery, work);
    return { kind: "record", cid: reply.delivery.cid, carried, delivery: reply.delivery, octets: body.length, sha256: digest };
  } catch (error) {
    if (!(error instanceof ExecutionLimit)) throw error;
    return { kind: "limit", octets: body.length, sha256: digest };
  }
}

/** One unauthenticated getBlob for the intended raw CID, its body bounded by the intended size. */
async function observeDownload(port: number, intended: IntendedBlob): Promise<DownloadObservation> {
  const query = `did=${encodeURIComponent(intended.did)}&cid=${intended.rawCid}`;
  const result = await request({
    port, method: "GET", path: `/xrpc/com.atproto.sync.getBlob?${query}`, expect: "blob", maxBody: intended.size, member: intended.name,
  });
  if (result.ok) return { kind: "bytes", bytes: result.body, meta: result.meta };
  return { kind: "transport", failure: result.failure, httpStatus: result.status, body: result.body, meta: result.meta, received: result.received };
}

/** A read and, when it fetched, the descriptor it fetched for. Internal: no caller may reuse it. */
interface Observed {
  readonly settled: BlobRead;
  readonly fetched: { readonly delivery: Delivery; readonly evidence: RecordEvidence } | null;
}

async function observe(resolve: Binding, intended: IntendedBlob, work: Work): Promise<Observed> {
  const port = resolve(intended.did);
  const judged = judgeRecord(intended, port === null ? { kind: "no-service" } : await observeRecord(port, intended, work));
  if ("settled" in judged) return { settled: judged.settled, fetched: null };
  const settled = judgeDownload(intended, judged.fetch, judged.evidence, await observeDownload(port!, intended), work);
  return { settled, fetched: { delivery: judged.fetch, evidence: judged.evidence } };
}

/**
 * One fresh read through the service that the binding names for the DID: one getRecord, then at
 * most one getBlob. No permission, no write. The result is frozen.
 */
export async function readBlobOnce(resolve: Binding, intended: IntendedBlob, work: Work = new Work()): Promise<BlobRead> {
  const { settled } = await observe(resolve, intended, work);
  blobReadLog.push(freeze(settled));
  return settled;
}

// ---------------------------------------------------------------------------------------------
// The repair: one sequence

/** The state of the publisher's intent, read at dispatch and never earlier. */
export interface IntentState {
  readonly permission: "continuing" | "ended";
  /** A known deliberate removal ends the old permission. */
  readonly removal: "none" | "known";
}

/** Explicit permission for one exact delivery, one bound service and one account's session. */
export interface RepairPermission {
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly cid: string;
  readonly rawCid: string;
  readonly sha256: string;
  /** The service the binding must name for the DID at dispatch. */
  readonly service: number;
  /** The safe label of the account whose session may upload. */
  readonly account: string;
  readonly state: () => IntentState;
}

export type DispatchRefusal =
  | "removed"
  | "no-permission"
  | "other-delivery"
  | "no-binding"
  | "other-service"
  | "wrong-session";

export type Dispatch = { readonly allowed: true; readonly port: number } | { readonly allowed: false; readonly reason: DispatchRefusal };

/** Whether one upload may go now. Reads the intent's state at this moment. Sends nothing. */
export function admit(intended: IntendedBlob, permission: RepairPermission, session: Session, resolve: Binding): Dispatch {
  const state = permission.state();
  if (state.removal !== "none") return { allowed: false, reason: "removed" }; // MUTATION:upload-after-removal
  if (state.permission !== "continuing") return { allowed: false, reason: "no-permission" };
  if (
    permission.did !== intended.did || permission.collection !== intended.collection || permission.key !== intended.key ||
    permission.cid !== intended.cid || permission.rawCid !== intended.rawCid || permission.sha256 !== intended.sha256
  ) {
    return { allowed: false, reason: "other-delivery" };
  }
  const port = resolve(intended.did);
  if (port === null) return { allowed: false, reason: "no-binding" };
  if (port !== permission.service) return { allowed: false, reason: "other-service" };
  if (session.did !== intended.did || session.account !== permission.account) return { allowed: false, reason: "wrong-session" };
  return { allowed: true, port };
}

/** The upload as the report keeps it: no reply octets, their length and digest instead. */
export type UploadSummary = Upload extends infer U ? (U extends unknown ? Omit<U, "reply"> : never) : never;

export interface RepairAttempt {
  readonly intended: {
    readonly name: string;
    readonly did: string;
    readonly collection: string;
    readonly key: string;
    readonly cid: string;
    readonly rawCid: string;
    readonly size: number;
    readonly sha256: string;
  };
  readonly first: BlobRead;
  /** The missing-blob response that offered the repair, or null. */
  readonly offer: MissingKind | null;
  /** The dispatch check, made only on an offer. */
  readonly dispatch: Dispatch | null;
  readonly upload: UploadSummary | null;
  /** The one read after a matching upload. Null otherwise. */
  readonly second: BlobRead | null;
  readonly outcome: "satisfied" | "conflict" | "unresolved";
  readonly stage: "first-read" | "dispatch" | "upload" | "second-read";
  readonly reason: string;
  /** Inclusion is never proven by these reads. */
  readonly inclusion: "unproven";
  /** What recovery receives: the deciding read. */
  readonly read: Read;
}

/** The exact reply octets of the one upload, kept outside the frozen attempt for an independent check. */
export const uploadReplies = new WeakMap<RepairAttempt, Uint8Array>();

/**
 * One repair sequence. A fresh read decides. Only an offered missing blob leads to the dispatch
 * check, and only an admitted dispatch to one upload of the exact snapshot. After a matching
 * upload, one more fresh read decides alone. Satisfied there says that read recovered the
 * delivery, not that the upload restored it.
 */
export async function repairBlob(
  resolve: Binding,
  session: Session,
  intended: IntendedBlob,
  permission: RepairPermission,
  work: Work = new Work(),
): Promise<RepairAttempt> {
  const summary = {
    name: intended.name, did: intended.did, collection: intended.collection, key: intended.key, cid: intended.cid,
    rawCid: intended.rawCid, size: intended.size, sha256: intended.sha256,
  };
  const first = await observe(resolve, intended, work);
  blobReadLog.push(freeze(first.settled));
  const finish = (
    outcome: RepairAttempt["outcome"],
    stage: RepairAttempt["stage"],
    reason: string,
    more: { dispatch?: Dispatch | null; upload?: Upload | null; second?: BlobRead | null; read?: Read } = {},
  ): RepairAttempt => {
    const { dispatch = null, upload = null, second = null, read = first.settled.read } = more;
    const reply = upload !== null && "reply" in upload ? upload.reply : null;
    const kept = upload === null ? null : ((({ reply: _reply, ...rest }) => rest)(upload as Upload & { reply?: Uint8Array }) as UploadSummary);
    const attempt = freeze<RepairAttempt>({
      intended: summary, first: first.settled, offer: first.settled.missing, dispatch, upload: kept, second, outcome, stage, reason,
      inclusion: "unproven", read,
    });
    if (reply !== null) uploadReplies.set(attempt, new Uint8Array(reply));
    return attempt;
  };
  // A healthy download is used as it stands. A conflict or any other failure ends the attempt.
  if (first.settled.outcome !== "unresolved") return finish(first.settled.outcome, "first-read", first.settled.reason);
  if (first.settled.missing === null) return finish("unresolved", "first-read", `no repair offered: ${first.settled.reason}`);

  // Dispatch: continuing permission for this exact delivery, the bound service and this session, read now.
  const dispatch = admit(intended, permission, session, resolve);
  if (!dispatch.allowed) return finish("unresolved", "dispatch", dispatch.reason, { dispatch });
  const upload = await uploadBlob(dispatch.port, session, asMember(intended), work);
  if (upload.status !== "matched") {
    // A failed, stopped or mismatched upload ends the attempt. Never a record write.
    return finish("unresolved", "upload", `upload ${upload.status}${"reason" in upload ? ` ${upload.reason}` : ""}`, { dispatch, upload });
  }

  // MUTATION:upload-is-success
  // One more fresh read decides alone: the old descriptor is not reused.
  const second = await observe(resolve, intended, work); // MUTATION:old-descriptor
  blobReadLog.push(freeze(second.settled));
  const decided = finish(second.settled.outcome, "second-read", second.settled.reason, { dispatch, upload, second: second.settled, read: second.settled.read });
  return decided; // MUTATION:repair-again
}
