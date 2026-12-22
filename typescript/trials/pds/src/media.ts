// Fixed-length (32,769-octet) media upload and record-creation checks over http.ts.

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

export function mimeConflict(ack: Ack | null, stored: string, supplied: string): boolean {
  if (ack === null || ack.status !== "unresolved" || ack.reason !== "transport" || ack.failure !== "status" || ack.httpStatus !== 400) return false;
  return ack.error === "InvalidMimeType" && ack.message === mimeMessage(stored, supplied); // MUTATION:generic-400
}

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
