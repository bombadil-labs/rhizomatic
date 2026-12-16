// The trial's XRPC calls and its explicit recovery: docs/alg2/2-5-local-pds.md, "One signed
// selection". Every call goes through the bounded transport of http.ts. No retry anywhere.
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
  readRecordReply,
  receiveClaim,
  Work,
  type Delivery,
} from "./witness.ts";

const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** A disposable account: its DID and an access token that is never printed. */
export interface Session {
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

const post = (port: number, nsid: string, body: unknown, bearer?: string): Promise<Transport> =>
  request({
    port,
    method: "POST",
    path: `/xrpc/${nsid}`,
    body: utf8.encode(JSON.stringify(body)),
    ...(bearer === undefined ? {} : { bearer }),
  });

type Transfer = { sent: number; received: number };

/**
 * Creates one disposable account with a fresh random password. The handle is under the service's
 * own handle domain. Throws with the status and error code only: the response is never printed.
 */
export async function createAccount(port: number, name: string): Promise<Session & Transfer> {
  const handle = `${name}.pds.test`;
  const password = randomBytes(24).toString("base64url");
  const result = await post(port, "com.atproto.server.createAccount", {
    handle,
    email: `${name}@example.com`,
    password,
  });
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
  return { handle, did, token, sent: result.sent, received: result.body.length };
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
    }
  | {
      readonly status: "unresolved";
      readonly reason: "transport" | "malformed" | "wrong-uri" | "wrong-cid";
      readonly failure: TransportFailure | null;
      readonly httpStatus: number | null;
      readonly error: string | null;
      readonly sent: number;
      readonly received: number | null;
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
  const result = await request({
    port,
    method: "POST",
    path: "/xrpc/com.atproto.repo.createRecord",
    body,
    bearer: session.token,
  });
  if (!result.ok) {
    return {
      status: "unresolved",
      reason: "transport",
      failure: result.failure,
      httpStatus: result.status,
      error: xrpcError(result.body).error,
      sent: result.sent,
      received: result.received,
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
    sent: result.sent,
    received: result.body.length,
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
      readonly kind: "body" | "proof";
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
      readonly stage: "transport" | "reply" | "record" | "member" | "selection" | "download" | "blob";
      readonly reason: string;
      readonly replyOctets: number | null;
      /** True when a getBlob request was sent for this read. */
      readonly downloaded?: boolean;
    };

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
export async function readRecord(port: number, did: string, key: string, work: Work = new Work()): Promise<Read> {
  const query = `repo=${encodeURIComponent(did)}&collection=${COLLECTION}&rkey=${key}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.repo.getRecord?${query}` });
  const log = (read: Read): Read => {
    readLog.push(read);
    return read;
  };
  if (!result.ok) {
    return log({ ok: false, did, key, stage: "transport", reason: result.failure, replyOctets: result.received });
  }
  const body = result.body;
  const reply = readRecordReply(did, key, body, work);
  if (!reply.ok) return log({ ok: false, did, key, stage: "reply", reason: reply.reason, replyOctets: body.length });
  const delivered = inspectJsonDelivery(reply.delivery, work);
  if (!delivered.ok) {
    return log({ ok: false, did, key, stage: delivered.stage === "carrier" ? "record" : "member", reason: delivered.reason, replyOctets: body.length });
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

export interface Recovery {
  /** Each admitted delivery used: its source DID, key and record CID, and the download for a blob. */
  readonly sources: readonly { did: string; key: string; cid: string; blob: { did: string; cid: string } | null }[];
  /** Reads of the selection that supplied nothing. */
  readonly gaps: number;
  readonly body: boolean;
  readonly signers: readonly string[];
  readonly author: boolean | null;
  readonly pending: number;
  /** The exported file, only when every read of the selection was admitted and K verified. */
  readonly file: Uint8Array | null;
}

/**
 * Recovers the claim at `ref` from the admitted members of exactly these reads. A failed read
 * supplies nothing. No other bytes enter: not the fixture, not an acknowledgment and not any
 * earlier read.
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
  const received = receiveClaim([encodeFile(members, work).bytes], Buffer.from(ref, "hex"), work);
  if (!received.ok) throw new Error(`recovery refused: ${received.reason}`);
  let file: Uint8Array | null = null;
  if (gaps === 0 && received.body !== null && received.author === true) {
    const exported = exportClaim(received.body, received.verified, work);
    if (exported.ok) file = exported.bytes;
  }
  return {
    sources,
    gaps,
    body: received.body !== null,
    signers: received.signers.map(hex),
    author: received.author,
    pending: received.pending.length,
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
    }
  | {
      /** A complete reply whose descriptor is not the prepared one. No create. */
      readonly status: "refused";
      readonly reason: string;
      readonly sent: number;
      readonly received: number;
      readonly replySha256: string;
      readonly meta: Meta;
    }
  | {
      /** No complete reply (transport), or the reply exceeded a local ceiling (host-limit). No create. */
      readonly status: "unresolved";
      readonly reason: "transport" | "host-limit";
      readonly failure: TransportFailure | null;
      readonly httpStatus: number | null;
      readonly error: string | null;
      readonly sent: number;
      readonly received: number | null;
    };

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
  });
  const log = (upload: Upload): Upload => {
    uploadLog.push(upload);
    return upload;
  };
  if (!result.ok) {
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
  const counts = { sent: result.sent, received: result.body.length, replySha256: sha256(result.body), meta: result.meta };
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

/** One unauthenticated getBlob by DID and raw CID. Bounded to MAX_BLOB_BODY octets. */
export async function getBlob(port: number, did: string, cid: string): Promise<Download> {
  const query = `did=${encodeURIComponent(did)}&cid=${cid}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.sync.getBlob?${query}`, expect: "blob" });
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
      readonly replyOctets: number;
      readonly replySha256: string;
    }
  | { readonly ok: false; readonly read: Read };

/**
 * Step 3 of the brief: one unauthenticated getRecord of a blob member at `key` in the repository
 * `did`, through the 2.4 reply check and the 2.3 record check without blob bytes. Only a record
 * that checks to `blob-unavailable` (17 §3 through step 4, the link against the key included) and
 * advertises the selected record CID is described. Anything else is a failed read.
 */
export async function describeBlob(port: number, did: string, key: string, selected: string, work: Work = new Work()): Promise<Described> {
  const query = `repo=${encodeURIComponent(did)}&collection=${COLLECTION}&rkey=${key}`;
  const result = await request({ port, method: "GET", path: `/xrpc/com.atproto.repo.getRecord?${query}` });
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
  if (reply.delivery.cid !== selected) return failed("selection", "not-selected", body.length); // MUTATION:fetch-before-cid
  const read: Read = { ok: false, did, key, stage: "record", reason: "blob-unavailable", replyOctets: body.length, downloaded: false };
  readLog.push(read);
  return { ok: true, read, delivery: reply.delivery, replyOctets: body.length, replySha256: sha256(body) };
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
  const download = await getBlob(port, did, rawCid(key));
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
export async function readBlobRecord(port: number, did: string, key: string, selected: string, work: Work = new Work()): Promise<Read> {
  const described = await describeBlob(port, did, key, selected, work);
  return described.ok ? fetchBlob(port, described, work) : described.read;
}
