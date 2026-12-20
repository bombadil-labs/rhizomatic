// The trial's XRPC calls and its explicit recovery: docs/alg2/2-5-local-pds.md, "One signed
// selection". Every call goes through the bounded transport of http.ts. No retry anywhere.
//
// Slice 2.7 (docs/alg2/2-7-server-size.md) adds: the exact-export guard in recover, the one
// selection writer (prepare every member, then write), the classification of a failed upload, the
// effective upload limit from describeServer, and a getBlob ceiling equal to the selected
// member's exact length.
//
// Slice 2.8 (docs/alg2/2-8-media.md) adds: a safe account label on each session and request, the
// service message of a refused create, the exact upload reply kept beside its decision for an
// independent check, and `delivered`, which counts only acknowledged creates.
//
// Tokens and passwords live only in memory. Nothing here prints a token, a password, a raw
// account response or a private key. Reports carry DIDs, keys, CIDs, octet counts and digests.

import { createHash, randomBytes } from "node:crypto";
import { OCTET_STREAM, request, type Meta, type Transport, type TransportFailure } from "./http.ts";
import { rawCid, type BlobMember, type Member } from "./fixture.ts";
import {
  checkJsonCarrier,
  COLLECTION,
  encodeFile,
  ExecutionLimit,
  exportClaim,
  inspectJsonDelivery,
  prepareJsonRecord,
  readFile,
  readRecordReply,
  receiveClaim,
  Work,
  type Delivery,
  type DeliveryResult,
} from "./witness.ts";

const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** A disposable account: its DID and an access token that is never printed. */
export interface Session {
  /** A safe label for the request log and the report, such as first or second. Never a credential. */
  readonly account: string;
  readonly handle: string;
  readonly did: string;
  readonly token: string;
}

/** Parses a small JSON response that is not a getRecord reply. Null on any fault. */
function parseObject(body: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(strictUtf8.decode(body));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The error code and message of an XRPC error body, both bounded, for the report. */
export function xrpcError(body: Uint8Array | null): { error: string | null; message: string | null } {
  const parsed = body === null ? null : parseObject(body);
  const field = (name: string): string | null => {
    const value = parsed?.[name];
    return typeof value === "string" ? value.slice(0, 200) : null;
  };
  return { error: field("error"), message: field("message") };
}

const post = (port: number, nsid: string, body: unknown, account: string): Promise<Transport> =>
  request({
    port,
    method: "POST",
    path: `/xrpc/${nsid}`,
    body: utf8.encode(JSON.stringify(body)),
    account,
  });

type Transfer = { sent: number; received: number };

/**
 * Creates one disposable account with a fresh random password. The handle is under the service's
 * own handle domain. Throws with the status and error code only: the response is never printed.
 */
export async function createAccount(port: number, name: string, account: string): Promise<Session & Transfer> {
  const handle = `${name}.pds.test`;
  const password = randomBytes(24).toString("base64url");
  const result = await post(port, "com.atproto.server.createAccount", {
    handle,
    email: `${name}@example.com`,
    password,
  }, account);
  if (!result.ok) {
    const { error } = xrpcError(result.body);
    throw new Error(`createAccount ${name}: ${result.failure} ${result.status ?? "-"} ${error ?? "-"}`);
  }
  const parsed = parseObject(result.body);
  const did = parsed?.["did"];
  const token = parsed?.["accessJwt"];
  if (typeof did !== "string" || !did.startsWith("did:") || typeof token !== "string" || token === "") {
    throw new Error(`createAccount ${name}: the response lacks a DID or a session`);
  }
  return { account, handle, did, token, sent: result.sent, received: result.body.length };
}

// ---------------------------------------------------------------------------------------------
// createRecord

export type Ack =
  | {
      readonly status: "acknowledged";
      readonly uri: string;
      readonly cid: string;
      /** The reported repository revision, kept apart. Not evidence of inclusion. */
      readonly rev: string | null;
      readonly validationStatus: string | null;
      readonly sent: number;
      readonly received: number;
      /** SHA-256 of the exact request body octets, so two attempts can be compared without keeping bodies. */
      readonly requestSha256: string;
    }
  | {
      readonly status: "unresolved";
      readonly reason: "transport" | "malformed" | "wrong-uri" | "wrong-cid";
      readonly failure: TransportFailure | null;
      readonly httpStatus: number | null;
      readonly error: string | null;
      /** The bounded service message of a refused write, kept for the report and the 2.8 check. */
      readonly message: string | null;
      readonly sent: number;
      readonly received: number | null;
      /** SHA-256 of the exact request body octets. */
      readonly requestSha256: string;
    };

/** The request body of createRecord: the prepared JSON record value is inserted verbatim. */
function createBody(did: string, member: Member, validate: boolean | undefined): Uint8Array {
  const head = `{"repo":${JSON.stringify(did)},"collection":"${COLLECTION}","rkey":"${member.key}",`;
  const flag = validate === undefined ? "" : `"validate":${validate},`;
  return utf8.encode(`${head}${flag}"record":${strictUtf8.decode(member.json)}}`);
}

/**
 * One create-only write at the explicit key with validation omitted. The acknowledgment counts
 * only when the returned URI and CID are exactly the expected ones. Never retried.
 */
export async function createRecord(port: number, session: Session, member: Member): Promise<Ack> {
  const body = createBody(session.did, member, undefined);
  const requestSha256 = sha256(body);
  const result = await request({
    port,
    method: "POST",
    path: "/xrpc/com.atproto.repo.createRecord",
    body,
    bearer: session.token,
    member: member.name,
    account: session.account,
  });
  if (!result.ok) {
    return {
      status: "unresolved",
      reason: "transport",
      failure: result.failure,
      httpStatus: result.status,
      ...xrpcError(result.body),
      sent: result.sent,
      received: result.received,
      requestSha256,
    };
  }
  const parsed = parseObject(result.body);
  const uri = parsed?.["uri"];
  const cid = parsed?.["cid"];
  const unresolved = (reason: "malformed" | "wrong-uri" | "wrong-cid"): Ack => ({
    status: "unresolved",
    reason,
    failure: null,
    httpStatus: 200,
    error: null,
    message: null,
    sent: result.sent,
    received: result.body.length,
    requestSha256,
  });
  if (typeof uri !== "string" || typeof cid !== "string") return unresolved("malformed");
  if (uri !== `at://${session.did}/${COLLECTION}/${member.key}`) return unresolved("wrong-uri");
  if (cid !== member.cid) return unresolved("wrong-cid"); // MUTATION:ignore-ack-cid
  const commit = parsed?.["commit"];
  const rev = typeof commit === "object" && commit !== null ? (commit as Record<string, unknown>)["rev"] : undefined;
  const validationStatus = parsed?.["validationStatus"];
  return {
    status: "acknowledged",
    uri,
    cid,
    rev: typeof rev === "string" ? rev : null,
    validationStatus: typeof validationStatus === "string" ? validationStatus : null,
    sent: body.length,
    received: result.body.length,
    requestSha256,
  };
}

/** The strict control: the same write with validate set to true. Reports what came back. */
export async function strictCreate(
  port: number,
  session: Session,
  member: Member,
): Promise<{ sent: number; received: number | null; httpStatus: number | null; failure: TransportFailure | null; error: string | null; message: string | null }> {
  const result = await request({
    port,
    method: "POST",
    path: "/xrpc/com.atproto.repo.createRecord",
    body: createBody(session.did, member, true),
    bearer: session.token,
    member: member.name,
    account: session.account,
  });
  const counts = { sent: result.sent, received: result.ok ? result.body.length : result.received };
  if (result.ok) return { ...counts, httpStatus: 200, failure: null, error: null, message: null };
  return { ...counts, httpStatus: result.status, failure: result.failure, ...xrpcError(result.body) };
}

// ---------------------------------------------------------------------------------------------
// getRecord

export type Read =
  | {
      readonly ok: true;
      readonly did: string;
      readonly key: string;
      readonly cid: string;
      readonly kind: Extract<DeliveryResult, { ok: true }>["outcome"]["kind"];
      /** Repository inclusion: never proven by a getRecord reply. */
      readonly inclusion: "unproven";
      /** The admitted member: owned bytes from this read alone. */
      readonly member: Uint8Array;
      readonly replyOctets: number;
      readonly replySha256: string;
      /** Observed: the reply's $bytes kept the final base64 padding. */
      readonly padded: boolean;
      /** For a blob member: the download that supplied it, by the queried DID and raw CID. */
      readonly blob: BlobSource | null;
    }
  | {
      readonly ok: false;
      readonly did: string;
      readonly key: string;
      /**
       * transport, reply, record and member as in 2.5. For a blob member also: `selection` (the
       * record is not the selected record CID, so no download), `download` (the getBlob transport
       * failed) and `blob` (a completed body failed the recheck).
       */
      readonly stage: "transport" | "reply" | "record" | "member" | "selection" | "download" | "blob" | ReconcileStage;
      readonly reason: string;
      readonly replyOctets: number | null;
      /** True when a getBlob request was sent for this read. */
      readonly downloaded?: boolean;
      /** Slice 2.9: the HTTP status and bounded XRPC error name of a failed read, when available. Neither decides vacancy. */
      readonly httpStatus?: number | null;
      readonly error?: string | null;
    };

/**
 * Slice 2.9 stages of a reconciliation read that supplies nothing: no service binding (no request),
 * a local limit (the read is unfinished), another occupant, or a stipulated attempt (no request).
 */
export type ReconcileStage = "service" | "limit" | "conflict" | "stipulated";

/** Where an admitted blob came from: the getBlob query and the octets it returned. */
export interface BlobSource {
  readonly did: string;
  readonly cid: string;
  readonly octets: number;
  readonly sha256: string;
}

/** Every read of this process, in order, for the report. Recovery never consults it. */
export const readLog: Read[] = [];

/**
 * One unauthenticated getRecord by DID, collection and key, without a version. The original
 * body goes to the 2.4 reply check, its delivery to the 2.3 record check and 16 §2 inspection.
 */
export async function readRecord(port: number, did: string, key: string, work: Work = new Work(), name?: string): Promise<Read> {
  const query = `repo=${encodeURIComponent(did)}&collection=${COLLECTION}&rkey=${key}`;
  const result = await request({
    port,
    method: "GET",
    path: `/xrpc/com.atproto.repo.getRecord?${query}`,
    ...(name === undefined ? {} : { member: name }),
  });
  const log = (read: Read): Read => {
    readLog.push(read);
    return read;
  };
  if (!result.ok) {
    return log({
      ok: false,
      did,
      key,
      stage: "transport",
      reason: result.failure,
      replyOctets: result.received,
      httpStatus: result.status,
      error: xrpcError(result.body).error,
    });
  }
  const body = result.body;
  const reply = readRecordReply(did, key, body, work);
  if (!reply.ok) return log({ ok: false, did, key, stage: "reply", reason: reply.reason, replyOctets: body.length, httpStatus: 200, error: null });
  const delivered = inspectJsonDelivery(reply.delivery, work);
  if (!delivered.ok) {
    return log({ ok: false, did, key, stage: delivered.stage === "carrier" ? "record" : "member", reason: delivered.reason, replyOctets: body.length, httpStatus: 200, error: null });
  }
  return log({
    ok: true,
    did: delivered.carrier.did,
    key: delivered.carrier.key,
    cid: delivered.carrier.cid,
    kind: delivered.outcome.kind,
    inclusion: delivered.carrier.inclusion,
    member: delivered.member,
    replyOctets: body.length,
    replySha256: sha256(body),
    padded: Buffer.from(body).includes('="'),
    blob: null,
  });
}

// ---------------------------------------------------------------------------------------------
// Recovery from one explicit selection

/** Why an exact signed export of the selection is or is not available. */
export type ExportStatus =
  /** The export holds exactly the distinct admitted members, every read succeeded and K verified. */
  | "exact"
  /** A read of the selection supplied nothing. */
  | "gaps"
  /** No body at the requested Ref. */
  | "no-body"
  /** The claimed author is not a verified signer. */
  | "no-author"
  /** 16 §3 refused the export (a selected proof failed against the body). */
  | "unavailable"
  /** The export exists but is not exactly the admitted members: something selected would be left out. */
  | "not-the-selection";

export interface Recovery {
  /** Each admitted delivery used, repeats included: its source DID, key and record CID, and the download for a blob. */
  readonly sources: readonly { did: string; key: string; cid: string; blob: { did: string; cid: string } | null }[];
  /** Reads of the selection that supplied nothing. */
  readonly gaps: number;
  readonly body: boolean;
  readonly signers: readonly string[];
  readonly author: boolean | null;
  /** Distinct proofs naming the Ref that verified against the body. */
  readonly verified: number;
  /** Distinct proofs naming the Ref that failed against the body. */
  readonly failed: number;
  readonly pending: number;
  /** Distinct admitted members: identical members count once. */
  readonly members: number;
  readonly exportStatus: ExportStatus;
  /** The exported file, only when exportStatus is exact. */
  readonly file: Uint8Array | null;
}

/**
 * Recovers the claim at `ref` from the admitted members of exactly these reads. A failed read
 * supplies nothing. No other bytes enter: not the fixture, not an acknowledgment and not any
 * earlier read. The verified signers, the author flag and the sources are reported whether or not
 * an exact export is available. An exact export needs every read admitted (no gap), the author's
 * verified proof, and an export under 16 §3 that is exactly the file of the distinct admitted
 * members: a member that the export would drop (a failed proof, a proof or body for another Ref)
 * leaves the selection without a signed export.
 */
export function recover(selection: readonly Read[], ref: string, work: Work = new Work()): Recovery {
  const members: Uint8Array[] = [];
  const sources: { did: string; key: string; cid: string; blob: { did: string; cid: string } | null }[] = [];
  let gaps = 0;
  for (const read of selection) {
    if (!read.ok) {
      gaps += 1;
      continue; // MUTATION:fill-gap
    }
    members.push(read.member);
    sources.push({ did: read.did, key: read.key, cid: read.cid, blob: read.blob && { did: read.blob.did, cid: read.blob.cid } });
  }
  const admitted = encodeFile(members, work);
  const written = readFile(admitted.bytes, undefined, work);
  const distinct = written.ok ? written.members.length : 0;
  const received = receiveClaim([admitted.bytes], Buffer.from(ref, "hex"), work);
  if (!received.ok) throw new Error(`recovery refused: ${received.reason}`);
  let file: Uint8Array | null = null;
  let exportStatus: ExportStatus;
  if (gaps !== 0) exportStatus = "gaps"; // MUTATION:ignore-gap
  else if (received.body === null) exportStatus = "no-body";
  else if (received.author !== true) exportStatus = "no-author";
  else {
    const exported = exportClaim(received.body, received.verified, work);
    if (!exported.ok) exportStatus = "unavailable";
    // 16 §3 exports the body and the verified proofs. The selection is exact only when that is
    // every distinct admitted member: compare the two files octet for octet.
    else if (!Buffer.from(exported.bytes).equals(admitted.bytes)) exportStatus = "not-the-selection"; // MUTATION:partial-export
    else {
      exportStatus = "exact";
      file = exported.bytes;
    }
  }
  return {
    sources,
    gaps,
    body: received.body !== null,
    signers: received.signers.map(hex),
    author: received.author,
    verified: received.verified.length,
    failed: received.failed.length,
    pending: received.pending.length,
    members: distinct,
    exportStatus,
    file,
  };
}

// ---------------------------------------------------------------------------------------------
// Slice 2.6: one member carried as a blob (docs/alg2/2-6-signed-blob.md)

export type Upload =
  | {
      /** The reply's descriptor matched the prepared record exactly: one create may follow. */
      readonly status: "matched";
      readonly sent: number;
      readonly received: number;
      readonly replySha256: string;
      readonly meta: Meta;
      /** The exact reply octets, for an independent check only. The decision above never reads them again. */
      readonly reply: Uint8Array;
    }
  | {
      /** A complete reply whose descriptor is not the prepared one. No create. */
      readonly status: "refused";
      readonly reason: string;
      readonly sent: number;
      readonly received: number;
      readonly replySha256: string;
      readonly meta: Meta;
      /** The exact reply octets, for an independent check only. */
      readonly reply: Uint8Array;
    }
  | {
      /**
       * A complete HTTP 413 response: the server refused the upload. Only this outcome is a server
       * size refusal. No create. `sent` is the request body length offered, not what the server read.
       */
      readonly status: "size-refused";
      readonly httpStatus: 413;
      readonly error: string | null;
      readonly message: string | null;
      readonly sent: number;
      readonly received: number;
    }
  | {
      /**
       * No complete response arrived: the connection failed before a head, or the response was
       * cut off or ran out of time. Never a size refusal, even if a refusal was on its way. No create.
       */
      readonly status: "interrupted";
      readonly failure: TransportFailure;
      readonly httpStatus: number | null;
      readonly code: string | null;
      readonly sent: number;
      readonly received: number | null;
    }
  | {
      /** Any other failed transport, or the reply exceeded a local ceiling (host-limit). No create. */
      readonly status: "unresolved";
      readonly reason: "transport" | "host-limit";
      readonly failure: TransportFailure | null;
      readonly httpStatus: number | null;
      readonly error: string | null;
      readonly sent: number;
      readonly received: number | null;
    };

/** Transport failures that mean no complete response arrived. */
const INTERRUPTED: readonly TransportFailure[] = ["connection", "incomplete", "deadline"];

/** Every upload of this process, in order, for the report. */
export const uploadLog: Upload[] = [];

const RECORD_TYPE = utf8.encode(`"$type":"${COLLECTION}",`);

/**
 * The reply body with the collection $type inserted just inside its outer object, so the 2.3
 * reader can judge `{"blob": descriptor}` as the record it describes. Duplicate names, number
 * spelling and every other octet stay as received. Null when the body does not open an object.
 */
function asRecord(body: Uint8Array): Uint8Array | null {
  let at = 0;
  while (at < body.length && (body[at] === 0x20 || body[at] === 0x09 || body[at] === 0x0a || body[at] === 0x0d)) at += 1;
  if (body[at] !== 0x7b) return null;
  return new Uint8Array(Buffer.concat([body.subarray(0, at + 1), RECORD_TYPE, body.subarray(at + 1)]));
}

/**
 * Uploads the exact member octets as application/octet-stream in the account's session, then
 * checks the reply. The reply must be one JSON object holding just blob, whose descriptor, read
 * as the record for this key, has exactly the prepared record CID and describes the uploaded
 * octets. The candidate from that check is discarded. Never retried.
 */
export async function uploadBlob(port: number, session: Session, member: BlobMember, work: Work = new Work()): Promise<Upload> {
  const result = await request({
    port,
    method: "POST",
    path: "/xrpc/com.atproto.repo.uploadBlob",
    body: member.bytes,
    bodyType: OCTET_STREAM,
    bearer: session.token,
    member: member.name,
    account: session.account,
  });
  const log = (upload: Upload): Upload => {
    uploadLog.push(upload);
    return upload;
  };
  if (!result.ok) {
    // A size refusal is only a complete 413 response, its bounded body read to the end.
    if (result.failure === "status" && result.status === 413 && result.body !== null) { // MUTATION:any-failure-is-size
      return log({ status: "size-refused", httpStatus: 413, ...xrpcError(result.body), sent: result.sent, received: result.body.length });
    }
    if (INTERRUPTED.includes(result.failure)) {
      return log({ status: "interrupted", failure: result.failure, httpStatus: result.status, code: result.code, sent: result.sent, received: result.received });
    }
    return log({
      status: "unresolved",
      reason: "transport",
      failure: result.failure,
      httpStatus: result.status,
      error: xrpcError(result.body).error,
      sent: result.sent,
      received: result.received,
    });
  }
  const counts = { sent: result.sent, received: result.body.length, replySha256: sha256(result.body), meta: result.meta, reply: result.body };
  const candidate = asRecord(result.body); // MUTATION:upload-mime
  if (candidate === null) return log({ status: "refused", reason: "invalid-record", ...counts });
  let checked;
  try {
    checked = checkJsonCarrier(
      { did: session.did, collection: COLLECTION, key: member.key, record: candidate, cid: member.cid, blob: member.bytes },
      work,
    );
  } catch (error) {
    if (!(error instanceof ExecutionLimit)) throw error;
    // A host stop: no judgment of the descriptor, so no record refusal and no create.
    return log({ status: "unresolved", reason: "host-limit", failure: null, httpStatus: 200, error: null, sent: result.sent, received: result.body.length });
  }
  if (!checked.ok) return log({ status: "refused", reason: checked.reason, ...counts });
  return log({ status: "matched", ...counts });
}

export interface BlobDelivery {
  readonly upload: Upload;
  /** The one createRecord, only after a matched upload. */
  readonly ack: Ack | null;
}

/** Upload, check, then at most one create-only write of the prepared record. */
export async function deliverBlob(port: number, session: Session, member: BlobMember, work: Work = new Work()): Promise<BlobDelivery> {
  const upload = await uploadBlob(port, session, member, work);
  if (upload.status !== "matched") return { upload, ack: null };
  return { upload, ack: await createRecord(port, session, member) };
}

export type Download =
  | { readonly ok: true; readonly did: string; readonly cid: string; readonly bytes: Uint8Array; readonly meta: Meta }
  | {
      readonly ok: false;
      readonly did: string;
      readonly cid: string;
      readonly failure: TransportFailure;
      readonly httpStatus: number | null;
      readonly error: string | null;
      readonly received: number | null;
      readonly meta: Meta | null;
    };

/** Every getBlob of this process, in order, for the report. Recovery never consults it. */
export const downloadLog: Download[] = [];

/**
 * One unauthenticated getBlob by DID and raw CID. The inclusive body ceiling is the selected
 * member's exact length, which the caller takes from its own selection, never from a reply.
 */
export async function getBlob(port: number, did: string, cid: string, ceiling: number, name?: string): Promise<Download> {
  const query = `did=${encodeURIComponent(did)}&cid=${cid}`;
  const result = await request({
    port,
    method: "GET",
    path: `/xrpc/com.atproto.sync.getBlob?${query}`,
    expect: "blob",
    maxBody: ceiling,
    ...(name === undefined ? {} : { member: name }),
  });
  const download: Download = result.ok
    ? { ok: true, did, cid, bytes: result.body, meta: result.meta }
    : {
        ok: false,
        did,
        cid,
        failure: result.failure,
        httpStatus: result.status,
        error: xrpcError(result.body).error,
        received: result.received,
        meta: result.meta,
      };
  downloadLog.push(download);
  return download;
}

/** A blob record that passed every check it can pass without bytes, at the selected record CID. */
export type Described =
  | {
      readonly ok: true;
      /** The read as it stands: `blob-unavailable`, no member. */
      readonly read: Read;
      /** The original extracted record, for the recheck with the download. */
      readonly delivery: Delivery;
      /** The selected member: its exact length bounds the download. */
      readonly selected: Selected;
      readonly replyOctets: number;
      readonly replySha256: string;
    }
  | { readonly ok: false; readonly read: Read };

/** A blob member the reader selected: its name for the log, record CID and exact length. */
export interface Selected {
  readonly name: string;
  readonly cid: string;
  readonly size: number;
}

/** The selection for a prepared blob member. */
export const selectBlob = (member: BlobMember): Selected => ({ name: member.name, cid: member.cid, size: member.bytes.length });

/**
 * Step 3 of the brief: one unauthenticated getRecord of a blob member at `key` in the repository
 * `did`, through the 2.4 reply check and the 2.3 record check without blob bytes. Only a record
 * that checks to `blob-unavailable` (17 §3 through step 4, the link against the key included) and
 * advertises the selected record CID is described. Anything else is a failed read.
 */
export async function describeBlob(port: number, did: string, key: string, selected: Selected, work: Work = new Work()): Promise<Described> {
  const query = `repo=${encodeURIComponent(did)}&collection=${COLLECTION}&rkey=${key}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.repo.getRecord?${query}`, member: selected.name });
  const failed = (stage: "transport" | "reply" | "record" | "selection", reason: string, replyOctets: number | null): Described => {
    const read: Read = { ok: false, did, key, stage, reason, replyOctets, downloaded: false };
    readLog.push(read);
    return { ok: false, read };
  };
  if (!result.ok) return failed("transport", result.failure, result.received);
  const body = result.body;
  const reply = readRecordReply(did, key, body, work);
  if (!reply.ok) return failed("reply", reply.reason, body.length);
  let checked;
  try {
    checked = checkJsonCarrier(reply.delivery, work);
  } catch (error) {
    if (!(error instanceof ExecutionLimit)) throw error;
    return failed("record", "host-limit", body.length);
  }
  // Only the descriptor of this key, checked through 17 §3 step 4, may lead to a download.
  if (checked.ok) return failed("record", "not-a-blob", body.length);
  if (checked.reason !== "blob-unavailable") return failed("record", checked.reason, body.length);
  // Another descriptor at this key can be self-consistent: only the selected record CID permits the download.
  if (reply.delivery.cid !== selected.cid) return failed("selection", "not-selected", body.length); // MUTATION:fetch-before-cid
  const read: Read = { ok: false, did, key, stage: "record", reason: "blob-unavailable", replyOctets: body.length, downloaded: false };
  readLog.push(read);
  return { ok: true, read, delivery: reply.delivery, selected, replyOctets: body.length, replySha256: sha256(body) };
}

/**
 * Step 4 of the brief: one unauthenticated getBlob with the described DID and the raw CID that
 * the key fixes, then the original extracted record rechecked with only the returned octets
 * through 17 §3 and member inspection. No retry and no other source of bytes.
 */
export async function fetchBlob(port: number, described: Extract<Described, { ok: true }>, work: Work = new Work()): Promise<Read> {
  const { did, key } = described.delivery;
  const replyOctets = described.replyOctets;
  const log = (read: Read): Read => {
    readLog.push(read);
    return read;
  };
  // The selected member's exact length, never a length from the reply.
  const ceiling = described.selected.size; // MUTATION:full-allowance
  const download = await getBlob(port, did, rawCid(key), ceiling, described.selected.name); // MUTATION:second-getblob
  // Only this download's octets. A failed transfer supplies nothing, not even an earlier download.
  const bytes = download.ok ? download.bytes : null; // MUTATION:reuse-download
  if (bytes === null) return log({ ok: false, did, key, stage: "download", reason: download.ok ? "" : download.failure, replyOctets, downloaded: true });
  const delivered = inspectJsonDelivery({ ...described.delivery, blob: bytes }, work);
  if (!delivered.ok) {
    return log({ ok: false, did, key, stage: delivered.stage === "carrier" ? "blob" : "member", reason: delivered.reason, replyOctets, downloaded: true });
  }
  return log({
    ok: true,
    did: delivered.carrier.did,
    key: delivered.carrier.key,
    cid: delivered.carrier.cid,
    kind: delivered.outcome.kind,
    inclusion: delivered.carrier.inclusion,
    member: delivered.member,
    replyOctets,
    replySha256: described.replySha256,
    padded: false,
    blob: { did: download.did, cid: download.cid, octets: bytes.length, sha256: sha256(bytes) },
  });
}

/** describeBlob, then fetchBlob only when the record was described. */
export async function readBlobRecord(port: number, did: string, key: string, selected: Selected, work: Work = new Work()): Promise<Read> {
  const described = await describeBlob(port, did, key, selected, work);
  return described.ok ? fetchBlob(port, described, work) : described.read;
}

// ---------------------------------------------------------------------------------------------
// Slice 2.7: one selection writer and the effective upload limit (docs/alg2/2-7-server-size.md)

/** A member the writer prepared: inline, or a blob with its raw CID. */
export type Planned = Member | BlobMember;

export type Written =
  | { readonly member: string; readonly kind: "inline"; readonly ack: Ack }
  | { readonly member: string; readonly kind: "blob"; readonly delivery: BlobDelivery };

export type SelectionWrite =
  | {
      /** A member cannot be prepared: nothing of the selection was written. */
      readonly status: "unavailable";
      readonly member: string;
      readonly reason: string;
      readonly writes: readonly Written[];
    }
  | {
      /** Every member prepared. Writes ran in order and stopped at the first that did not succeed. */
      readonly status: "written" | "stopped";
      readonly planned: readonly Planned[];
      readonly writes: readonly Written[];
    };

/**
 * The one selection writer. It prepares every member of the selection before any request: one
 * member that the carrier cannot prepare (for example above 8,388,608 octets) makes the whole
 * selection unavailable with zero writes. Then it writes the members in order: an inline member
 * with one create, a blob member with one upload, its descriptor check and then one create. It
 * stops at the first write that does not succeed. Never retried.
 */
export async function writeSelection(
  port: number,
  session: Session,
  selection: readonly { name: string; bytes: Uint8Array }[],
  work: Work = new Work(),
): Promise<SelectionWrite> {
  const planned: Planned[] = [];
  let refused: { member: string; reason: string } | null = null;
  for (const { name, bytes } of selection) {
    const prepared = prepareJsonRecord(bytes, work);
    if (!prepared.ok) {
      refused = { member: name, reason: prepared.reason };
      break;
    }
    const member: Member = { name, bytes, key: prepared.key, cid: prepared.cid, record: prepared.record, json: prepared.json };
    // The caller can change its buffer while a previous create is in flight.
    // Inline uses the owned JSON. For a blob send the exact snapshot we checked.
    planned.push(prepared.blob === null ? member : { ...member, bytes: prepared.blob.bytes, rawCid: prepared.blob.cid });
  }
  if (refused !== null) return { status: "unavailable", ...refused, writes: [] }; // MUTATION:write-before-check
  const writes: Written[] = [];
  for (const member of planned) {
    if ("rawCid" in member) {
      const delivery = await deliverBlob(port, session, member, work);
      writes.push({ member: member.name, kind: "blob", delivery });
      if (delivery.ack?.status !== "acknowledged") return { status: "stopped", planned, writes };
    } else {
      const ack = await createRecord(port, session, member);
      writes.push({ member: member.name, kind: "inline", ack });
      if (ack.status !== "acknowledged") return { status: "stopped", planned, writes };
    }
  }
  return { status: "written", planned, writes };
}

/**
 * The members a selection write delivered, in order: only those with an acknowledged create at the
 * expected URI and CID. A matched upload whose create was refused delivers nothing.
 */
export function delivered(writes: readonly Written[]): string[] {
  return writes
    .filter((w) => (w.kind === "inline" ? w.ack : w.delivery.ack)?.status === "acknowledged") // MUTATION:upload-is-write
    .map((w) => w.member);
}

/** The service's own report of its upload limit: describeServer's blobUploadLimit, or null. */
export async function describeServer(port: number): Promise<{ blobUploadLimit: number | null; httpStatus: number | null; sent: number; received: number | null }> {
  const result = await request({ port, method: "GET", path: "/xrpc/com.atproto.server.describeServer" });
  if (!result.ok) return { blobUploadLimit: null, httpStatus: result.status, sent: result.sent, received: result.received };
  const limit = parseObject(result.body)?.["blobUploadLimit"];
  return {
    blobUploadLimit: typeof limit === "number" && Number.isSafeInteger(limit) ? limit : null,
    httpStatus: 200,
    sent: result.sent,
    received: result.body.length,
  };
}
