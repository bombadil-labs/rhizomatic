// The trial's XRPC calls and its explicit recovery: docs/alg2/2-5-local-pds.md, "One signed
// selection". Every call goes through the bounded transport of http.ts. No retry anywhere.
//
// Tokens and passwords live only in memory. Nothing here prints a token, a password, a raw
// account response or a private key. Reports carry DIDs, keys, CIDs, octet counts and digests.

import { createHash, randomBytes } from "node:crypto";
import { request, type Transport, type TransportFailure } from "./http.ts";
import type { Member } from "./fixture.ts";
import {
  COLLECTION,
  encodeFile,
  exportClaim,
  inspectJsonDelivery,
  readRecordReply,
  receiveClaim,
  Work,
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
      sent: body.length,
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
    sent: body.length,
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
  const counts = { sent: result.sent, received: result.body?.length ?? null };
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
    }
  | {
      readonly ok: false;
      readonly did: string;
      readonly key: string;
      readonly stage: "transport" | "reply" | "record" | "member";
      readonly reason: string;
      readonly replyOctets: number | null;
    };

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
    return log({ ok: false, did, key, stage: "transport", reason: result.failure, replyOctets: null });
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
  });
}

// ---------------------------------------------------------------------------------------------
// Recovery from one explicit selection

export interface Recovery {
  /** Each admitted delivery used: its source DID, key and record CID. */
  readonly sources: readonly { did: string; key: string; cid: string }[];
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
  const sources: { did: string; key: string; cid: string }[] = [];
  let gaps = 0;
  for (const read of selection) {
    if (!read.ok) {
      gaps += 1;
      continue; // MUTATION:fill-gap
    }
    members.push(read.member);
    sources.push({ did: read.did, key: read.key, cid: read.cid });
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
