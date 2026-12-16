// Slice 2.8 (docs/alg2/2-8-media.md): six further uploads and creates at a fixed length of 32,769
// octets. Every request goes through the bounded transport of http.ts. No retry, no read, no
// alternate descriptor and no metadata repair anywhere.
//
// First account: B and B-marked are upload probes only. They never reach the selection writer, no
// record is ever created for them and they are never admitted evidence. Marked goes through the one
// selection writer, whose strict check of the original upload reply decides whether its create may
// follow.
//
// Second account: Large is uploaded once as application/pdf outside the carrier, which leaves a
// pending blob without a record. Then the selection writer delivers the identical Large as
// application/octet-stream: one upload and, only after the exact descriptor, its one create.
//
// Beside each decision this module records what came back and checks it independently of the
// witness: the request's media type, the HTTP status and Content-Type, the body length and digest,
// the four descriptor fields read with JSON.parse, and the complete reply compared with the bytes
// that this pinned service sent in 2.6, rebuilt from the fixed raw CID and the predicted type.
// That comparison checks the experiment only. Chapter 17 accepts other field orders.

import { createHash } from "node:crypto";
import { OCTET_STREAM, request, STAGED_PDF, type TransportFailure } from "./http.ts";
import type { BlobMember, MediaFixture } from "./fixture.ts";
import { delivered, writeSelection, type Ack, type SelectionWrite, type Session, type Upload } from "./xrpc.ts";
import { Work } from "./witness.ts";

/** The media type that file-type 22.3.0 detects for DICM at octet 128. */
export const DICOM = "application/dicom";
/** The common length of B, B-marked, Large and Marked. */
export const MEDIA_SIZE = 32_769;

const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** The complete upload reply in the order this pinned service sent in 2.6: blob, then $type, ref, mimeType, size. */
export function expectedUploadReply(raw: string, mimeType: string, size: number): Uint8Array {
  return utf8.encode(`{"blob":{"$type":"blob","ref":{"$link":"${raw}"},"mimeType":"${mimeType}","size":${size}}}`);
}

/** The four descriptor fields of an upload reply, read without the witness. */
export interface ReplyFields {
  readonly $type: string;
  readonly link: string;
  readonly mimeType: string;
  readonly size: number;
}

const keys = (value: object): string => Object.keys(value).sort().join(",");
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The descriptor fields of a reply that is one JSON object holding only `blob`, whose value holds
 * exactly $type, ref, mimeType and size, with ref holding only $link. Null otherwise.
 */
export function replyFields(body: Uint8Array | null): ReplyFields | null {
  if (body === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(strictUtf8.decode(body));
  } catch {
    return null;
  }
  if (!isObject(value) || keys(value) !== "blob") return null;
  const blob = value["blob"];
  if (!isObject(blob) || keys(blob) !== "$type,mimeType,ref,size") return null;
  const ref = blob["ref"];
  if (!isObject(ref) || keys(ref) !== "$link") return null;
  const [type, link, mimeType, size] = [blob["$type"], ref["$link"], blob["mimeType"], blob["size"]];
  if (typeof type !== "string" || typeof link !== "string" || typeof mimeType !== "string" || typeof size !== "number") return null;
  return { $type: type, link, mimeType, size };
}

/** One of the six requests' uploads as observed: no token, no body. */
export interface UploadObservation {
  readonly account: string;
  readonly member: string;
  /** The request body's media type. */
  readonly requestType: string;
  readonly httpStatus: number | null;
  /**
   * ok, the transport failure, or `local-limit` when a complete 200 reply exceeded this reader's
   * own ceiling (slice 2.9): a local stop, never an HTTP refusal.
   */
  readonly outcome: "ok" | TransportFailure | "local-limit";
  /** The response's HTTP Content-Type fields, apart from the media type inside the JSON. */
  readonly responseType: readonly string[];
  readonly sent: number;
  readonly received: number | null;
  readonly sha256: string | null;
  readonly fields: ReplyFields | null;
  /** The predicted media type inside the JSON and whether the complete reply equals the rebuilt bytes. */
  readonly predicted: string;
  readonly exact: boolean;
}

/** True when the observation is a 200 whose four fields and complete octets are the prediction for this member. */
export function asPredicted(o: UploadObservation, raw: string): boolean {
  return (
    o.httpStatus === 200 && o.outcome === "ok" && o.exact && o.fields !== null && o.fields.$type === "blob" &&
    o.fields.link === raw && o.fields.mimeType === o.predicted && o.fields.size === MEDIA_SIZE
  );
}

function observe(
  session: Session,
  member: string,
  requestType: string,
  raw: string,
  predicted: string,
  result: { httpStatus: number | null; outcome: UploadObservation["outcome"]; responseType: readonly string[]; sent: number; received: number | null; reply: Uint8Array | null },
): UploadObservation {
  const { reply, ...rest } = result;
  return {
    account: session.account,
    member,
    requestType,
    ...rest,
    sha256: reply === null ? null : sha256(reply),
    fields: replyFields(reply),
    predicted,
    exact: reply !== null && Buffer.from(reply).equals(expectedUploadReply(raw, predicted, MEDIA_SIZE)),
  };
}

/**
 * One authenticated upload outside the carrier: the exact octets with the given request type, and
 * no descriptor check, no create and no read. Its reply is a JSON reply under the 1 MiB limit.
 */
export async function probeUpload(
  port: number,
  session: Session,
  member: { readonly name: string; readonly bytes: Uint8Array; readonly rawCid: string },
  requestType: typeof OCTET_STREAM | typeof STAGED_PDF,
  predicted: string,
): Promise<UploadObservation> {
  const result = await request({
    port,
    method: "POST",
    path: "/xrpc/com.atproto.repo.uploadBlob",
    body: member.bytes,
    bodyType: requestType,
    bearer: session.token,
    member: member.name,
    account: session.account,
  });
  return observe(session, member.name, requestType, member.rawCid, predicted, {
    httpStatus: result.status,
    outcome: result.ok ? "ok" : result.failure,
    responseType: result.meta?.contentType ?? [],
    sent: result.sent,
    received: result.ok ? result.body.length : result.received,
    reply: result.body,
  });
}

/** The outcome of a writer's upload as observed: never `status` unless an HTTP status refused it. */
function uploadOutcome(upload: Upload): UploadObservation["outcome"] {
  switch (upload.status) {
    case "matched":
    case "refused":
      return "ok";
    case "size-refused":
      return "status";
    case "interrupted":
      return upload.failure;
    case "unresolved":
      // A host limit is this reader's own stop after a complete 200, not a refusal by the server.
      return upload.reason === "host-limit" ? "local-limit" : (upload.failure ?? "connection");
  }
}

/** The writer's upload as observed, beside its own decision. */
export function observeWriter(session: Session, member: BlobMember, upload: Upload, predicted: string): UploadObservation {
  const withReply = upload.status === "matched" || upload.status === "refused";
  return observe(session, member.name, OCTET_STREAM, member.rawCid, predicted, {
    httpStatus: withReply ? 200 : upload.httpStatus,
    outcome: uploadOutcome(upload),
    responseType: withReply ? upload.meta.contentType : [],
    sent: upload.sent,
    received: upload.received,
    reply: withReply ? upload.reply : null,
  });
}

/** The pinned service's message for a create whose blob reference differs from the stored type. */
export const mimeMessage = (stored: string, supplied: string): string =>
  `Referenced Mimetype does not match stored blob. Expected: ${stored}, Got: ${supplied}`;

/**
 * True only for the observed conflict: a complete HTTP 400 with the error InvalidMimeType and a
 * message naming exactly this stored type and this supplied type. A generic 400 or another pair of
 * types is not this observation.
 */
export function mimeConflict(ack: Ack | null, stored: string, supplied: string): boolean {
  if (ack === null || ack.status !== "unresolved" || ack.reason !== "transport" || ack.failure !== "status" || ack.httpStatus !== 400) return false;
  return ack.error === "InvalidMimeType" && ack.message === mimeMessage(stored, supplied); // MUTATION:generic-400
}

/**
 * The report row of the second account's create (slice 2.9 fixes the 2.8 summary). An unsent
 * create has no request type, HTTP status or outcome. An acknowledged create is never called
 * unresolved. A refused create keeps its status, error, message and the two named types.
 */
export function createRow(large: SecondMedia["large"]): Record<string, unknown> {
  const ack = large?.ack ?? null;
  const refused = ack?.status === "unresolved" ? ack : null;
  const types = refused === null ? null : messageTypes(refused.message);
  return {
    row: "second: the writer's one create for Large",
    account: "second",
    member: "Large",
    requestType: ack === null ? null : "application/json",
    status: ack === null ? "not sent" : ack.status,
    httpStatus: ack === null ? null : refused === null ? 200 : refused.httpStatus,
    outcome: ack === null ? null : refused === null ? "ok" : (refused.failure ?? refused.reason),
    error: refused?.error ?? null,
    message: refused?.message ?? null,
    storedType: types?.stored ?? null,
    suppliedType: types?.supplied ?? null,
    sent: ack?.sent ?? null,
    received: ack?.received ?? null,
    delivered: large?.delivered ?? [],
    resolution:
      ack === null
        ? "not sent: the writer stopped before its create"
        : refused === null
          ? "acknowledged at the expected URI and CID: a report of a write, not a read"
          : "unresolved: no read, alternate descriptor, retry or metadata repair follows",
  };
}

/** The two media types named in a refused create's message, for the report. */
export function messageTypes(message: string | null): { stored: string; supplied: string } | null {
  const match = /^Referenced Mimetype does not match stored blob\. Expected: (\S+), Got: (\S+)$/.exec(message ?? "");
  return match === null ? null : { stored: match[1]!, supplied: match[2]! };
}

// Fix the entire sequence before the first await. A caller can reuse its buffers as soon as
// the call returns a promise, even while the transport is still sending the first body.
function snapshot<T extends { readonly bytes: Uint8Array }>(member: T, work: Work) {
  const bytes = new Uint8Array(member.bytes);
  Work.copy(work, bytes.length);
  return { ...member, bytes };
}

export interface FirstMedia {
  readonly b: UploadObservation;
  /** Null when the run stopped before this request. */
  readonly bMarked: UploadObservation | null;
  readonly marked: { readonly observation: UploadObservation | null; readonly write: SelectionWrite; readonly delivered: readonly string[] } | null;
  /** The first request whose observation differed from the prediction, or null. */
  readonly stopped: string | null;
}

/**
 * The first account's three requests in order: the B probe, the B-marked probe, then Marked through
 * the selection writer. Stops at the first probe that is not the predicted reply.
 */
export async function mediaFirst(port: number, first: Session, mx: MediaFixture, marked: BlobMember, work: Work): Promise<FirstMedia> {
  const plain = snapshot(mx.B, work);
  const changed = snapshot(mx.BMarked, work);
  const assertion = snapshot(marked, work);
  const b = await probeUpload(port, first, plain, OCTET_STREAM, OCTET_STREAM);
  if (!asPredicted(b, plain.rawCid)) return { b, bMarked: null, marked: null, stopped: "B" };
  const bMarked = await probeUpload(port, first, changed, OCTET_STREAM, DICOM);
  if (!asPredicted(bMarked, changed.rawCid)) return { b, bMarked, marked: null, stopped: "B-marked" };
  const write = await writeSelection(port, first, [assertion], work);
  const w = write.writes[0];
  const observation = w?.kind === "blob" ? observeWriter(first, assertion, w.delivery.upload, DICOM) : null;
  return { b, bMarked, marked: { observation, write, delivered: delivered(write.writes) }, stopped: null };
}

export interface SecondMedia {
  readonly staged: UploadObservation;
  readonly large: {
    readonly observation: UploadObservation | null;
    readonly write: SelectionWrite;
    /** The writer's one create, after a matched upload only. */
    readonly ack: Ack | null;
    readonly delivered: readonly string[];
  } | null;
  readonly stopped: string | null;
}

/**
 * The second account's three requests in order, all in its own session: Large staged once as
 * application/pdf, then the identical Large through the selection writer. Stops if the staged
 * upload is not the predicted reply.
 */
export async function mediaSecond(port: number, second: Session, large: BlobMember, work: Work): Promise<SecondMedia> {
  const body = snapshot(large, work);
  const staged = await probeUpload(port, second, body, STAGED_PDF, STAGED_PDF);
  if (!asPredicted(staged, body.rawCid)) return { staged, large: null, stopped: "staged Large" };
  const write = await writeSelection(port, second, [body], work);
  const w = write.writes[0];
  return {
    staged,
    large: {
      observation: w?.kind === "blob" ? observeWriter(second, body, w.delivery.upload, OCTET_STREAM) : null,
      write,
      ack: w?.kind === "blob" ? w.delivery.ack : null,
      delivered: delivered(write.writes),
    },
    stopped: null,
  };
}
