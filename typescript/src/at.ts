// One member in one binary AT record: spec/alg2/17-at-records.md §§1–3 and 5, slice 2.2
// (docs/alg2/2-2-at-binary.md). The AT map and link layouts here are outside chapter 02.
//
// prepareRecord writes the record for one exact member. checkCarrier checks one supplied record
// in the order of 17 §3 and stops just after the member digest check. inspectDelivery runs that
// check, then the standalone member inspection of 16 §2 for all twelve domains
// (docs/alg2/4-21-file-members.md). Each call has its own fraction budget unless the caller
// passes a meter; a shared meter shares one budget with file intake. A semantic refusal is a
// returned reason, and an invalid-program member refusal also gives its site. A misuse of the
// API, a forged meter, a host limit or a local stop on a deferred program form throws and has no
// result. No I/O, no signing.
//
// The binary record has one spelling per member. It is read by its fixed layout, never by a
// general map decoder. The AT JSON form (slice 2.3, at-json.ts) rebuilds this binary record from
// its JSON value and then runs the same checks from the layout read onward.

import { isUint8Array } from "node:util/types";
import { sha256 } from "./assertion.ts";
import type { MemberOutcome, MemberRefusal } from "./file.ts";
import { inspectOwned, type MemberRefused } from "./internal/member.ts";
import type { Site } from "./internal/program.ts";
import { stableBytes, Work, Writer } from "./restricted.ts";

export { Unimplemented } from "./file.ts";

export const COLLECTION = "pub.rhizomatic.object2p1";
/** 17 §1: the largest member carried inline as data. */
export const MAX_INLINE = 32_768;
/** 17 §1: the largest member carried as a blob. */
export const MAX_BLOB = 8_388_608;
/** The largest binary record: an inline member of MAX_INLINE octets. */
export const MAX_RECORD = 32_809;
export const MIME = "application/octet-stream";

export type CarrierRefusal =
  | "invalid-location"
  | "invalid-record"
  | "record-mismatch"
  | "member-mismatch"
  | "blob-unavailable"
  | "blob-mismatch";

export type PrepareResult =
  | {
      readonly ok: true;
      readonly collection: string;
      /** 64 lowercase hex digits of SHA-256 of the member. */
      readonly key: string;
      /** The canonical binary record. */
      readonly record: Uint8Array;
      /** The record CID in Text. */
      readonly cid: string;
      /** For a member above MAX_INLINE: its exact bytes and raw CID in Text. Otherwise null. */
      readonly blob: { readonly bytes: Uint8Array; readonly cid: string } | null;
      /** The standalone outcome of the member: any accepted kind of 16 §2. */
      readonly outcome: Exclude<MemberOutcome, { kind: "refused" }>;
    }
  | { readonly ok: false; readonly reason: "unavailable" | Exclude<MemberRefusal, "invalid-program"> }
  | { readonly ok: false; readonly reason: "invalid-program"; readonly site: Site };

/** The inputs of one delivery. Every string and byte value is as the caller received it. */
export interface Delivery {
  /** The repository DID the caller established. Carried, never checked here. */
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  /** The binary record value. */
  readonly record: Uint8Array;
  /** The advertised record CID in Text. */
  readonly cid: string;
  /** Blob bytes supplied for the record, if any. An empty array is supplied bytes. */
  readonly blob?: Uint8Array | undefined;
  /** A revision the source reported, if any. Carried, never checked here. */
  readonly revision?: string | undefined;
}

/**
 * Carrier facts of a delivery that passed 17 §3 steps 1–5 up to the member digest. The DID,
 * collection, key and revision are supplied metadata: nothing here proves repository inclusion.
 */
export interface CarrierFacts {
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly revision: string | null;
  readonly cid: string;
  readonly carriage: "data" | "blob";
  /** The raw CID in Text for a blob, else null. */
  readonly blobCid: string | null;
  readonly inclusion: "unproven";
}

export type CarrierResult =
  | {
      readonly ok: true;
      /** The exact member bytes, owned by this result. Admitted to nothing. */
      readonly candidate: Uint8Array;
      readonly carrier: CarrierFacts;
    }
  | { readonly ok: false; readonly reason: CarrierRefusal };

export type DeliveryResult =
  | {
      readonly ok: true;
      readonly member: Uint8Array;
      readonly outcome: Exclude<MemberOutcome, { kind: "refused" }>;
      readonly carrier: CarrierFacts;
    }
  | { readonly ok: false; readonly stage: "carrier"; readonly reason: CarrierRefusal }
  | {
      readonly ok: false;
      readonly stage: "member";
      readonly reason: Exclude<MemberRefusal, "invalid-program">;
      /** Kept for pin resolution under 16 §2. Not admitted. */
      readonly candidate: Uint8Array;
      readonly carrier: CarrierFacts;
    }
  | {
      readonly ok: false;
      readonly stage: "member";
      readonly reason: "invalid-program";
      /** The declaration where the program's standalone check failed. */
      readonly site: Site;
      readonly candidate: Uint8Array;
      readonly carrier: CarrierFacts;
    };

// ---------------------------------------------------------------------------------------------
// 17 §2: the fixed layouts

const ascii = (text: string): number[] => [...Buffer.from(text, "ascii")];
const textHead = (text: string): number[] =>
  text.length < 24 ? [0x60 + text.length, ...ascii(text)] : [0x78, text.length, ...ascii(text)];
/** `$type` then the collection: the last entry of every record. */
const TYPE_ENTRY = Uint8Array.from([...textHead("$type"), ...textHead(COLLECTION)]);
/** A two-entry map and the key `data`. A byte string head follows. */
const DATA_PREFIX = Uint8Array.from([0xa2, ...textHead("data")]);
const RAW_LINK = [0x00, 0x01, 0x55, 0x12, 0x20];
/** A two-entry map, `blob`, the four-entry descriptor, `ref` and tag 42 on 37 octets: 00 and the raw CID. */
const BLOB_PREFIX = Uint8Array.from([
  0xa2,
  ...textHead("blob"),
  0xa4,
  ...textHead("ref"),
  0xd8,
  0x2a,
  0x58,
  0x25,
  ...RAW_LINK,
]);
const SIZE_KEY = Uint8Array.from(textHead("size"));
/** After the size: the descriptor's `$type` and `mimeType`, then the record's `$type`. */
const BLOB_SUFFIX = Uint8Array.from([
  ...textHead("$type"),
  ...textHead("blob"),
  ...textHead("mimeType"),
  ...textHead(MIME),
  ...TYPE_ENTRY,
]);
const RECORD_CID_PREFIX = Uint8Array.of(0x01, 0x71, 0x12, 0x20);
const RAW_CID_PREFIX = Uint8Array.of(0x01, 0x55, 0x12, 0x20);

/** Lowercase RFC 4648 base32 without padding, zero unused bits. */
function base32(bytes: Uint8Array): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const octet of bytes) {
    buffer = (buffer << 8) | octet;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += alphabet[(buffer << (5 - bits)) & 31];
  return out;
}

/** A CID in Text from its four-octet prefix and a SHA-256 digest. */
function cidText(prefix: Uint8Array, digest: Uint8Array): string {
  const cid = new Uint8Array(36);
  cid.set(prefix);
  cid.set(digest, 4);
  return `b${base32(cid)}`;
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("hex");
}

/** 17 §1: exactly 64 lowercase hex digits. */
export function validKey(key: string): boolean {
  if (key.length !== 64) return false;
  for (let i = 0; i < 64; i += 1) {
    const c = key.charCodeAt(i);
    if (!((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66))) return false;
  }
  return true;
}

function matches(bytes: Uint8Array, at: number, constant: Uint8Array): boolean {
  if (bytes.length - at < constant.length) return false;
  for (let i = 0; i < constant.length; i += 1) if (bytes[at + i] !== constant[i]) return false;
  return true;
}

// Fix the extent before any copy, even on a growable shared buffer. Use a plain
// view so no caller-supplied subarray method can substitute bytes after hashing.
export function boundedView(bytes: Uint8Array, min: number, max: number): Uint8Array | null {
  // Read the typed array's own extent through the built-in getters. Shadowed
  // properties could otherwise bypass the ceiling or redirect the view.
  const length = Reflect.get(Uint8Array.prototype, "length", bytes);
  if (length < min || length > max) return null;
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", bytes);
  const offset = Reflect.get(Uint8Array.prototype, "byteOffset", bytes);
  return new Uint8Array(buffer, offset, length);
}

/** A layout read of the record: where M lies, or the blob digest and size. Null is invalid-record. */
type Layout =
  | { readonly carriage: "data"; readonly start: number; readonly length: number }
  | { readonly carriage: "blob"; readonly digest: Uint8Array; readonly size: number };

/**
 * The exact canonical record of 17 §§1–2, read by its fixed layout. Every length is checked
 * against the input before any payload is touched. The payload itself is not read here.
 */
function readLayout(record: Uint8Array, work: Work): Layout | null {
  if (matches(record, 0, DATA_PREFIX)) {
    let at = DATA_PREFIX.length;
    const initial = record[at];
    let length: number;
    if (initial === undefined) return null;
    if (initial >= 0x41 && initial <= 0x57) {
      length = initial - 0x40;
      at += 1;
    } else if (initial === 0x58 && at + 1 < record.length) {
      length = record[at + 1]!;
      if (length < 24) return null;
      at += 2;
    } else if (initial === 0x59 && at + 2 < record.length) {
      length = (record[at + 1]! << 8) | record[at + 2]!;
      if (length < 0x100 || length > MAX_INLINE) return null;
      at += 3;
    } else {
      return null;
    }
    if (record.length !== at + length + TYPE_ENTRY.length) return null;
    if (!matches(record, at + length, TYPE_ENTRY)) return null;
    Work.frame(work, record.length - length, 5);
    return { carriage: "data", start: at, length };
  }
  if (matches(record, 0, BLOB_PREFIX)) {
    let at = BLOB_PREFIX.length;
    if (record.length - at < 32) return null;
    const digest = record.subarray(at, at + 32);
    at += 32;
    if (!matches(record, at, SIZE_KEY)) return null;
    at += SIZE_KEY.length;
    let size: number;
    if (record[at] === 0x19 && record.length - at >= 3) {
      size = (record[at + 1]! << 8) | record[at + 2]!;
      if (size < 0x100) return null; // nonminimal
      at += 3;
    } else if (record[at] === 0x1a && record.length - at >= 5) {
      size = record[at + 1]! * 0x1000000 + ((record[at + 2]! << 16) | (record[at + 3]! << 8) | record[at + 4]!);
      if (size < 0x10000) return null; // nonminimal
      at += 5;
    } else {
      return null;
    }
    if (size <= MAX_INLINE || size > MAX_BLOB) return null;
    if (record.length !== at + BLOB_SUFFIX.length || !matches(record, at, BLOB_SUFFIX)) return null;
    Work.frame(work, record.length, 13);
    return { carriage: "blob", digest: new Uint8Array(digest), size };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Operation 1: prepare

/** The canonical inline record of 17 §2 for owned member bytes of 1 through MAX_INLINE octets. */
export function dataRecord(member: Uint8Array): Uint8Array {
  return new Writer().head(5, 2).text("data").stableBstr(member).text("$type").text(COLLECTION).finish();
}

/** The canonical blob record of 17 §2 from the member digest and an octet count above MAX_INLINE. */
export function blobRecord(digest: Uint8Array, size: number): Uint8Array {
  const link = new Uint8Array(37);
  link.set(RAW_LINK);
  link.set(digest, 5);
  const writer = new Writer().head(5, 2).text("blob").head(5, 4);
  writer.text("ref").head(6, 42).stableBstr(link);
  writer.text("size").head(0, size);
  writer.text("$type").text("blob");
  writer.text("mimeType").text(MIME);
  return writer.text("$type").text(COLLECTION).finish();
}

/** A member refusal as a preparation refusal, its site kept. */
function refusedResult(outcome: MemberRefused): Extract<PrepareResult, { ok: false }> {
  return outcome.reason === "invalid-program" ? { ok: false, reason: outcome.reason, site: outcome.site } : { ok: false, reason: outcome.reason };
}

/** Every operation here charges one genuine Work. A forged meter is a TypeError before any check. */
export function checkWork(work: unknown): asserts work is Work {
  Work.checkIntake(work);
}

/** A successful preparation and the owned member bytes it describes. */
export type Prepared = Extract<PrepareResult, { ok: true }>;

/** Operation 1 with the owned member bytes, for a second representation of the same record. */
export function prepareOwned(
  member: Uint8Array,
  work: Work,
): { readonly result: PrepareResult; readonly bytes: Uint8Array | null } {
  if (!(member instanceof Uint8Array)) throw new TypeError("the member must be a Uint8Array");
  checkWork(work);
  const view = boundedView(member, 1, MAX_BLOB);
  if (!view) return { result: { ok: false, reason: "unavailable" }, bytes: null };
  // One owned copy: inspection, hashing and the outputs all see these octets.
  const bytes = new Uint8Array(view);
  Work.copy(work, bytes.length);
  const outcome = inspectOwned(bytes, work).outcome;
  if (outcome.kind === "refused") return { result: refusedResult(outcome), bytes: null };
  Work.hash(work, bytes.length);
  const digest = sha256(bytes);
  let blob: { bytes: Uint8Array; cid: string } | null = null;
  let record: Uint8Array;
  if (bytes.length <= MAX_INLINE) {
    record = dataRecord(bytes);
  } else {
    record = blobRecord(digest, bytes.length);
    blob = { bytes, cid: cidText(RAW_CID_PREFIX, digest) };
    Work.retain(work, bytes.length);
  }
  Work.copy(work, record.length);
  Work.hash(work, record.length);
  Work.retain(work, record.length);
  const result: Prepared = {
    ok: true,
    collection: COLLECTION,
    key: hex(digest),
    record,
    cid: cidText(RECORD_CID_PREFIX, sha256(record)),
    blob,
    outcome,
  };
  return { result, bytes };
}

/**
 * The record for one exact member. A member of length zero or above MAX_BLOB is `unavailable`
 * with no output, before inspection. Otherwise 16 §2 inspection runs first and its refusal or
 * thrown error is preserved. Signs nothing and performs no I/O.
 */
export function prepareRecord(member: Uint8Array, work: Work = new Work()): PrepareResult {
  return prepareOwned(member, work).result;
}

// ---------------------------------------------------------------------------------------------
// Operation 2: check the carrier bytes

/** Reads each field once, then checks its kind. A caller getter runs before any check. */
export function takeDelivery(delivery: Delivery): Required<Delivery> {
  if (typeof delivery !== "object" || delivery === null) throw new TypeError("the delivery must be an object");
  const { did, collection, key, record, cid, blob, revision } = delivery;
  if (typeof did !== "string") throw new TypeError("the DID must be a string");
  if (typeof collection !== "string") throw new TypeError("the collection must be a string");
  if (typeof key !== "string") throw new TypeError("the record key must be a string");
  if (!(record instanceof Uint8Array)) throw new TypeError("the record must be a Uint8Array");
  if (typeof cid !== "string") throw new TypeError("the advertised CID must be a string");
  if (blob !== undefined && !(blob instanceof Uint8Array)) throw new TypeError("a blob must be a Uint8Array");
  if (revision !== undefined && typeof revision !== "string") throw new TypeError("a revision must be a string");
  return { did, collection, key, record, cid, blob, revision };
}

/** 17 §3 step 1: the exact collection and key syntax, before the record is parsed. */
export function validLocation(input: Required<Delivery>): boolean {
  return input.collection === COLLECTION && validKey(input.key);
}

/**
 * 17 §3 steps 1–4 and the member digest check of step 5, in order. The first failure is the
 * result and supplies no candidate. On success the candidate is an owned copy of the exact
 * member bytes that were hashed, with the carrier facts kept apart. Member inspection is not
 * run: use inspectDelivery for that, or keep this candidate when inspection is unavailable.
 */
export function checkCarrier(delivery: Delivery, work: Work = new Work()): CarrierResult {
  checkWork(work);
  const input = takeDelivery(delivery);
  // Step 1: the location, before the record is parsed.
  if (!validLocation(input)) return { ok: false, reason: "invalid-location" };
  // Step 2: the exact layout. Lengths first; no payload is copied.
  const view = boundedView(input.record, 1, MAX_RECORD);
  if (!view) return { ok: false, reason: "invalid-record" };
  const record = stableBytes(view);
  if (record !== view) Work.copy(work, record.length);
  return checkRecord(input, record, work);
}

/**
 * 17 §3 from the layout read of step 2 through the member digest of step 5, on record bytes
 * that cannot change during the check. Shared by both representations.
 */
export function checkRecord(input: Required<Delivery>, record: Uint8Array, work: Work): CarrierResult {
  const layout = readLayout(record, work);
  if (layout === null) return { ok: false, reason: "invalid-record" };
  // Step 3: the advertised CID, compared in its exact spelling.
  Work.hash(work, record.length);
  if (input.cid !== cidText(RECORD_CID_PREFIX, sha256(record))) return { ok: false, reason: "record-mismatch" };
  const keyDigest = Buffer.from(input.key, "hex");
  let candidate: Uint8Array;
  let digest: Uint8Array;
  let blobCid: string | null = null;
  if (layout.carriage === "blob") {
    // Step 4: the descriptor names this key, then the supplied blob matches the descriptor.
    if (!keyDigest.equals(layout.digest)) return { ok: false, reason: "member-mismatch" };
    if (input.blob === undefined) return { ok: false, reason: "blob-unavailable" };
    const blob = boundedView(input.blob, layout.size, layout.size);
    if (!blob) return { ok: false, reason: "blob-mismatch" };
    candidate = new Uint8Array(blob);
    Work.copy(work, candidate.length);
    Work.hash(work, candidate.length);
    digest = sha256(candidate);
    if (!Buffer.from(digest).equals(layout.digest)) return { ok: false, reason: "blob-mismatch" };
    blobCid = cidText(RAW_CID_PREFIX, layout.digest);
  } else {
    // Inline data: any supplied blob is ignored, unread.
    candidate = new Uint8Array(record.subarray(layout.start, layout.start + layout.length));
    Work.copy(work, candidate.length);
    Work.hash(work, candidate.length);
    digest = sha256(candidate);
  }
  // Step 5, the member digest: SHA-256(M) gives the exact key.
  if (!keyDigest.equals(digest)) return { ok: false, reason: "member-mismatch" };
  Work.retain(work, candidate.length);
  return {
    ok: true,
    candidate,
    carrier: {
      did: input.did,
      collection: input.collection,
      key: input.key,
      revision: input.revision ?? null,
      cid: input.cid,
      carriage: layout.carriage,
      blobCid,
      inclusion: "unproven",
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Operation 3: inspect a delivery

/**
 * checkCarrier once, then 16 §2 inspection of the candidate under the same meter. A carrier
 * failure has no candidate. A member refusal keeps the candidate, admitted to nothing. A shaped
 * proof still needs its body and verification. ExecutionLimit and Unimplemented propagate.
 */
export function inspectDelivery(delivery: Delivery, work: Work = new Work()): DeliveryResult {
  checkWork(work);
  return inspectCarried(checkCarrier(delivery, work), work);
}

/**
 * Continue 16 §2 inspection on the unchanged result of checkCarrier or checkJsonCarrier.
 * The caller supplies the carrier facts and transfers the candidate. This step does not
 * repeat the carrier checks or authenticate those facts.
 */
export function inspectCarried(carried: CarrierResult, work: Work): DeliveryResult {
  checkWork(work);
  if (!carried.ok) return { ok: false, stage: "carrier", reason: carried.reason };
  const { candidate: input, carrier } = carried;
  if (!isUint8Array(input)) throw new TypeError("the candidate must be a Uint8Array");
  const view = boundedView(input, 1, MAX_BLOB);
  if (!view) throw new TypeError("the candidate is outside the carrier size range");
  // A carrier check already owns its copy. A direct caller may have used shared storage.
  const candidate = stableBytes(view);
  if (candidate !== view) {
    Work.copy(work, candidate.length);
    Work.retain(work, candidate.length);
  }
  const outcome = inspectOwned(candidate, work).outcome;
  if (outcome.kind === "refused") {
    return outcome.reason === "invalid-program"
      ? { ok: false, stage: "member", reason: outcome.reason, site: outcome.site, candidate, carrier }
      : { ok: false, stage: "member", reason: outcome.reason, candidate, carrier };
  }
  return { ok: true, member: candidate, outcome, carrier };
}
