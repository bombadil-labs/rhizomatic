// The AT sender of slice 4.26 (docs/alg2/4-26-at-handoff.md, exchange step 1): a trusted local step,
// not a publisher. It receives only a copy of one chapter 16 file and the local publication choices,
// and returns record deliveries for one stipulated DID, or nothing. No network, account, PDS,
// signing or external write.
//
// In order, for one file and one DID:
// 1. The private bounds, before the file is read: at most LIMITS.octets file octets, then (after
//    readFile) at most LIMITS.members members. An excess is refused with no outcome.
// 2. readFile, then every member in file order: prepareRecord and prepareJsonRecord, each with its
//    own Work. Both encodings must agree: the same key, record CID and binary record, the key equal to
//    the member's SHA-256, and each representation checked back through checkCarrier and
//    checkJsonCarrier to the exact member. The inline decision is made per member (17 §1): data for
//    1 through 32,768 octets, a blob above. The envelope itself is never wrapped.
// 3. The separate grant for this exact selection at this DID: one Grant whose DID, file digest and
//    key list in file order all equal this file's. A grant for another DID or file gives nothing.
// 4. Only after every member check and the grant: release, in file order. A refusal at any step
//    releases nothing.
//
// Work (SenderWork): files and file octets read, members prepared, binary and JSON record octets,
// octets compared between the two encodings, grants asked and matched, records released, and the
// Work meters for the file, preparations and carrier checks (meters). Outside the counters:
// the caller's copy of the file, the key strings and this module's result arrays.

import { checkCarrier, MAX_INLINE, prepareRecord } from "../src/at.ts";
import { checkJsonCarrier, prepareJsonRecord } from "../src/at-json.ts";
import { readFile, Work } from "../src/file.ts";
import { createHash } from "node:crypto";

export const LIMITS = Object.freeze({ octets: 262_144, members: 64 });
export type SenderLimits = { readonly octets: number; readonly members: number };

/** The local publication choice for one DID: a stipulated label and a reported revision. */
export interface Publication {
  readonly did: string;
  readonly collection: string;
  readonly revision: string;
}
/** A separate approval of one exact selection at one DID. */
export interface Grant {
  readonly did: string;
  /** SHA-256 of the exact file, lowercase hex. */
  readonly file: string;
  /** The record keys in file order. */
  readonly keys: readonly string[];
}
export interface Released {
  readonly position: number;
  readonly key: string;
  readonly cid: string;
  readonly record: Uint8Array;
  readonly json: Uint8Array;
  readonly carriage: "data" | "blob";
  readonly blob: { readonly bytes: Uint8Array; readonly cid: string } | null;
}
export type Sent =
  | { readonly ok: true; readonly did: string; readonly collection: string; readonly revision: string; readonly records: readonly Released[] }
  | { readonly ok: false; readonly stage: "limits" | "file" | "member" | "encoding" | "grant"; readonly reason: string; readonly position: number | null; readonly records: readonly [] };

export class SenderWork {
  files = 0;
  fileOctets = 0;
  members = 0;
  prepared = 0;
  recordOctets = 0;
  jsonOctets = 0;
  compared = 0;
  asked = 0;
  matched = 0;
  released = 0;
  readonly meters: Work[] = [];
}

const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && Buffer.compare(a, b) === 0;

/** Sends one file's members as records for one DID (see the module comment). */
export function send(file: Uint8Array, pub: Publication, grants: readonly Grant[], work: SenderWork, limits: SenderLimits = LIMITS): Sent {
  const refuse = (stage: "limits" | "file" | "member" | "encoding" | "grant", reason: string, position: number | null = null): Sent => ({ ok: false, stage, reason, position, records: [] });
  if (file.length > limits.octets) return refuse("limits", `more than ${limits.octets} file octets`);
  const fileWork = new Work();
  work.meters.push(fileWork);
  const read = readFile(file, undefined, fileWork);
  work.files += 1;
  work.fileOctets += file.length;
  if (!read.ok) return refuse("file", read.reason);
  if (read.members.length > limits.members) return refuse("limits", `more than ${limits.members} members`);
  const digest = hex(read.digest);

  const ready: Released[] = [];
  for (let position = 0; position < read.members.length; position += 1) {
    const member = read.members[position]!;
    work.members += 1;
    const wb = new Work();
    const wj = new Work();
    work.meters.push(wb, wj);
    const b = prepareRecord(member, wb);
    const j = prepareJsonRecord(member, wj);
    if (!b.ok || !j.ok) return refuse("member", b.ok ? j.ok ? "" : j.reason : b.reason, position);
    work.prepared += 1;
    // The inline decision of 17 §1, per member, never for the file.
    const inline = member.length <= MAX_INLINE;
    if (inline !== (b.blob === null) || inline !== (j.blob === null)) return refuse("encoding", "the carriage does not follow the member length", position);
    const key = createHash("sha256").update(member).digest("hex");
    work.compared += b.record.length + j.record.length;
    if (b.key !== key || j.key !== key || b.cid !== j.cid || !same(b.record, j.record)) return refuse("encoding", "the two preparations disagree", position);
    if (b.blob !== null && (j.blob === null || b.blob.cid !== j.blob.cid || !same(b.blob.bytes, j.blob.bytes))) return refuse("encoding", "the two blobs disagree", position);
    if (b.blob !== null) work.compared += 2 * b.blob.bytes.length;
    // Each representation back to the exact member, at this DID's location.
    const blob = b.blob === null ? undefined : b.blob.bytes;
    const cb = new Work();
    const cj = new Work();
    work.meters.push(cb, cj);
    const back = checkCarrier({ did: pub.did, collection: pub.collection, key, record: b.record, cid: b.cid, blob, revision: pub.revision }, cb);
    const backJ = checkJsonCarrier({ did: pub.did, collection: pub.collection, key, record: j.json, cid: b.cid, blob, revision: pub.revision }, cj);
    if (!back.ok || !backJ.ok) return refuse("encoding", `a representation does not return (${back.ok ? "" : back.reason}${backJ.ok ? "" : backJ.reason})`, position);
    work.compared += 2 * member.length;
    if (!same(back.candidate, member) || !same(backJ.candidate, member)) return refuse("encoding", "a representation returns other bytes", position);
    work.recordOctets += b.record.length;
    work.jsonOctets += j.json.length;
    ready.push({ position, key, cid: b.cid, record: b.record, json: j.json, carriage: b.blob === null ? "data" : "blob", blob: b.blob });
  }

  // The separate grant for exactly this selection at this DID.
  work.asked += 1;
  const keys = ready.map((r) => r.key);
  const grant = grants.find((g) => g.did === pub.did && g.file === digest && g.keys.length === keys.length && keys.every((k, i) => k === g.keys[i]));
  if (grant === undefined) return refuse("grant", `no grant for this exact selection at ${pub.did}`);
  work.matched += 1;
  work.released += ready.length;
  return { ok: true, did: pub.did, collection: pub.collection, revision: pub.revision, records: ready };
}

/** The keys of a file in file order, for writing a grant. */
export function keysIn(file: Uint8Array): string[] {
  const r = readFile(file);
  if (!r.ok) throw new Error("not a file");
  return r.members.map((m) => createHash("sha256").update(m).digest("hex"));
}
export const fileDigest = (file: Uint8Array): string => createHash("sha256").update(file).digest("hex");
export { hex as hexOf };
