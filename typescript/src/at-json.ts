// One member in one AT JSON record value: spec/alg2/17-at-records.md §§1–3 and 5, slice 2.3
// (docs/alg2/2-3-at-json.md). The binary operations of at.ts stay as they are.
//
// prepareJsonRecord returns everything prepareRecord does, plus the record as UTF-8 JSON.
// checkJsonCarrier takes the raw JSON bytes of one record value where checkCarrier takes the
// binary record. At step 2 it reads the JSON, then rebuilds the exact binary record, and from
// there runs the binary checks unchanged: the layout read, the record CID, the descriptor and
// blob, and the member digest. Any fault in the JSON is `invalid-record`. The JSON is never
// hashed. inspectJsonDelivery adds 16 §2 member inspection, as inspectDelivery does.
//
// The reader is fixed to the shape of this one record. It reads each expected name and value
// in one pass, keeps every decoded name of every object to refuse a repeat, and refuses an
// unknown name before reading its value. So no generic value tree, no recursion over arbitrary
// nesting and no whole-object JSON.parse, which would keep only the last of two equal names and
// read 32769.0 as 32769.

import { ExecutionLimit, stableBytes, Work } from "./restricted.ts";
import {
  blobRecord,
  boundedView,
  checkRecord,
  checkWork,
  COLLECTION,
  dataRecord,
  inspectCarried,
  MAX_BLOB,
  MAX_INLINE,
  MIME,
  prepareOwned,
  takeDelivery,
  validLocation,
  type CarrierResult,
  type Delivery,
  type DeliveryResult,
  type PrepareResult,
  type Prepared,
} from "./at.ts";

/**
 * The local ceiling on the raw JSON octets of one record value: docs/alg2/2-3-at-json.md,
 * "Bounds". A private limit of this witness, not a wire limit. Above it the check throws
 * ExecutionLimit and has no outcome.
 */
export const MAX_JSON = 524_288;
/** The longest padded base64 of an inline member: 4 × ceil(MAX_INLINE / 3). */
const MAX_BASE64 = 43_692;

/** Preparation in both representations. A refusal is the same as prepareRecord's. */
export type JsonPrepareResult = (Prepared & { readonly json: Uint8Array }) | Extract<PrepareResult, { ok: false }>;

/** A delivery whose record is the raw UTF-8 bytes of one AT JSON record value. */
export type JsonDelivery = Delivery;

const utf8 = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
/** Character code to digit value, or -1. */
const table = (alphabet: string): Int8Array => {
  const values = new Int8Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i += 1) values[alphabet.charCodeAt(i)] = i;
  return values;
};
const BASE64_VALUES = table(BASE64);
const BASE32_VALUES = table(BASE32);

// ---------------------------------------------------------------------------------------------
// Operation 1: prepare

/**
 * The record for one exact member, as prepareRecord gives it, and the same record value as
 * UTF-8 JSON with padded standard base64. The blob, when there is one, stays separate.
 */
export function prepareJsonRecord(member: Uint8Array, work: Work = new Work()): JsonPrepareResult {
  const { result, bytes } = prepareOwned(member, work);
  if (!result.ok) return result;
  let text: string;
  if (result.blob === null) {
    const base64 = Buffer.from(bytes!.buffer, bytes!.byteOffset, bytes!.length).toString("base64");
    text = `{"$type":"${COLLECTION}","data":{"$bytes":"${base64}"}}`;
  } else {
    const size = result.blob.bytes.length;
    text =
      `{"$type":"${COLLECTION}","blob":{"$type":"blob","ref":{"$link":"${result.blob.cid}"},` +
      `"mimeType":"${MIME}","size":${size}}}`;
  }
  const json = utf8.encode(text);
  Work.copy(work, json.length);
  Work.retain(work, json.length);
  return { ...result, json };
}

// ---------------------------------------------------------------------------------------------
// Operation 2: check the carrier bytes

/**
 * 17 §3 for an AT JSON record value, in the order and with the results of checkCarrier.
 * Step 1 checks the location. Then a record above MAX_JSON octets throws ExecutionLimit, before
 * any snapshot or parse. Step 2 reads the JSON and rebuilds the binary record; any fault is
 * `invalid-record`. Steps 3–5 are the binary checks on that record.
 */
export function checkJsonCarrier(delivery: JsonDelivery, work: Work = new Work()): CarrierResult {
  checkWork(work);
  const input = takeDelivery(delivery);
  if (!validLocation(input)) return { ok: false, reason: "invalid-location" };
  const view = boundedView(input.record, 0, MAX_JSON);
  if (!view) {
    throw new ExecutionLimit(`an AT JSON record above the local ceiling of ${MAX_JSON} octets`);
  }
  const json = stableBytes(view);
  if (json !== view) Work.copy(work, json.length);
  const record = recordFromJson(json, work);
  if (record === null) return { ok: false, reason: "invalid-record" };
  return checkRecord(input, record, work);
}

// ---------------------------------------------------------------------------------------------
// Operation 3: inspect a delivery

/** checkJsonCarrier once, then 16 §2 inspection, exactly as inspectDelivery. */
export function inspectJsonDelivery(delivery: JsonDelivery, work: Work = new Work()): DeliveryResult {
  checkWork(work);
  return inspectCarried(checkJsonCarrier(delivery, work), work);
}

// ---------------------------------------------------------------------------------------------
// 17 §2: the JSON record value

/** Any fault in the JSON value. Caught once, at the top. */
class Invalid {}
const INVALID = new Invalid();

/** The fields of the record value once read. */
interface Fields {
  data: Uint8Array | null;
  blob: { digest: Uint8Array; size: number } | null;
}

/**
 * The binary record for one JSON record value, or null. The bytes are stable for the call.
 * Passes: one strict UTF-8 decode, one scan of the text, one base64 or base32 decode of the
 * payload string, and the rebuilt record.
 */
function recordFromJson(json: Uint8Array, work: Work): Uint8Array | null {
  // The supplied octets are charged once, before decoding, so malformed UTF-8 is charged too
  // (docs/alg2/2-4-at-reply.md, "Work and expansion"). Items are added after the scan.
  Work.frame(work, json.length, 0);
  let text: string;
  try {
    text = strictUtf8.decode(json);
  } catch (error) {
    if (error instanceof TypeError && "code" in error && error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") {
      return null;
    }
    throw error;
  }
  Work.copy(work, json.length);
  const reader = new JsonReader(text);
  let fields: Fields;
  try {
    fields = reader.record();
  } catch (error) {
    if (error === INVALID) return null;
    throw error;
  } finally {
    Work.frame(work, 0, reader.items);
  }
  const record = fields.data !== null ? dataRecord(fields.data) : blobRecord(fields.blob!.digest, fields.blob!.size);
  Work.copy(work, record.length);
  return record;
}

/** A forward-only reader of the one record shape. Every method consumes or throws INVALID. */
class JsonReader {
  #at = 0;
  items = 0;
  readonly #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  /** The whole input: optional whitespace, the record object, optional whitespace, the end. */
  record(): Fields {
    const fields: Fields = { data: null, blob: null };
    let type = false;
    this.#space();
    this.#object((name) => {
      if (name === "$type") {
        if (this.#string() !== COLLECTION) throw INVALID;
        type = true;
      } else if (name === "data") {
        fields.data = this.#data();
      } else if (name === "blob") {
        fields.blob = this.#descriptor();
      } else {
        throw INVALID;
      }
    });
    this.#space();
    if (this.#at !== this.#text.length) throw INVALID;
    // Exactly the two fields: $type and one payload.
    if (!type || (fields.data === null) === (fields.blob === null)) throw INVALID;
    return fields;
  }

  /** `{"$bytes": standard base64 of 1 through MAX_INLINE octets}`. */
  #data(): Uint8Array {
    let bytes: Uint8Array | null = null;
    this.#object((name) => {
      if (name !== "$bytes") throw INVALID;
      bytes = base64(this.#string());
    });
    if (bytes === null) throw INVALID;
    return bytes;
  }

  /** The four descriptor fields in any order, each exactly once. */
  #descriptor(): { digest: Uint8Array; size: number } {
    let type = false;
    let mime = false;
    let digest: Uint8Array | null = null;
    let size = 0;
    this.#object((name) => {
      if (name === "$type") {
        if (this.#string() !== "blob") throw INVALID;
        type = true;
      } else if (name === "mimeType") {
        if (this.#string() !== MIME) throw INVALID;
        mime = true;
      } else if (name === "ref") {
        this.#object((inner) => {
          if (inner !== "$link") throw INVALID;
          digest = rawLink(this.#string());
        });
        if (digest === null) throw INVALID;
      } else if (name === "size") {
        size = this.#size();
      } else {
        throw INVALID;
      }
    });
    if (!type || !mime || digest === null || size === 0) throw INVALID;
    return { digest, size };
  }

  /**
   * One object. `field` reads the value of each name and throws on a name it does not expect.
   * A repeated decoded name, a trailing comma or a missing separator is invalid.
   */
  #object(field: (name: string) => void): void {
    this.#expect(0x7b);
    this.items += 1;
    const seen = new Set<string>();
    this.#space();
    if (this.#peek() === 0x7d) {
      this.#at += 1;
      return;
    }
    for (;;) {
      this.#space();
      const name = this.#string();
      if (seen.has(name)) throw INVALID;
      seen.add(name);
      this.#space();
      this.#expect(0x3a);
      this.#space();
      this.items += 1;
      field(name);
      this.#space();
      const next = this.#peek();
      this.#at += 1;
      if (next === 0x7d) return;
      if (next !== 0x2c) throw INVALID;
    }
  }

  /** A JSON string, its escapes decoded. Only Unicode scalar values: no lone surrogate. */
  #string(): string {
    this.#expect(0x22);
    const text = this.#text;
    const parts: string[] = [];
    let start = this.#at;
    for (;;) {
      const c = text.charCodeAt(this.#at);
      if (Number.isNaN(c)) throw INVALID;
      if (c === 0x22) {
        parts.push(text.slice(start, this.#at));
        this.#at += 1;
        return parts.join("");
      }
      if (c < 0x20) throw INVALID;
      if (c !== 0x5c) {
        this.#at += 1;
        continue;
      }
      parts.push(text.slice(start, this.#at));
      this.#at += 1;
      const e = text.charCodeAt(this.#at);
      this.#at += 1;
      switch (e) {
        case 0x22: parts.push('"'); break;
        case 0x5c: parts.push("\\"); break;
        case 0x2f: parts.push("/"); break;
        case 0x62: parts.push("\b"); break;
        case 0x66: parts.push("\f"); break;
        case 0x6e: parts.push("\n"); break;
        case 0x72: parts.push("\r"); break;
        case 0x74: parts.push("\t"); break;
        case 0x75: {
          const unit = this.#hex4();
          if (unit >= 0xdc00 && unit <= 0xdfff) throw INVALID;
          if (unit >= 0xd800 && unit <= 0xdbff) {
            // A high surrogate must be followed at once by an escaped low surrogate.
            if (text.charCodeAt(this.#at) !== 0x5c || text.charCodeAt(this.#at + 1) !== 0x75) throw INVALID;
            this.#at += 2;
            const low = this.#hex4();
            if (low < 0xdc00 || low > 0xdfff) throw INVALID;
            parts.push(String.fromCharCode(unit, low));
          } else {
            parts.push(String.fromCharCode(unit));
          }
          break;
        }
        default:
          throw INVALID;
      }
      start = this.#at;
    }
  }

  #hex4(): number {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const c = this.#text.charCodeAt(this.#at + i);
      const digit =
        c >= 0x30 && c <= 0x39 ? c - 0x30 : c >= 0x41 && c <= 0x46 ? c - 0x37 : c >= 0x61 && c <= 0x66 ? c - 0x57 : -1;
      if (digit < 0) throw INVALID;
      value = value * 16 + digit;
    }
    this.#at += 4;
    return value;
  }

  /**
   * The size: a JSON number token in ordinary decimal with no sign, fraction, exponent or
   * leading zero, from MAX_INLINE + 1 through MAX_BLOB. Bounded to seven digits before use.
   */
  #size(): number {
    const text = this.#text;
    const first = text.charCodeAt(this.#at);
    if (!(first >= 0x31 && first <= 0x39)) throw INVALID;
    let value = 0;
    let digits = 0;
    for (;;) {
      const c = text.charCodeAt(this.#at);
      if (!(c >= 0x30 && c <= 0x39)) break;
      digits += 1;
      if (digits > 7) throw INVALID;
      value = value * 10 + (c - 0x30);
      this.#at += 1;
    }
    // A fraction or exponent fails here: the next token must end the value.
    const next = text.charCodeAt(this.#at);
    if (next === 0x2e || next === 0x65 || next === 0x45) throw INVALID;
    if (value <= MAX_INLINE || value > MAX_BLOB) throw INVALID;
    return value;
  }

  /** 17 §2: only tab, line feed, carriage return and space. */
  #space(): void {
    const text = this.#text;
    for (;;) {
      const c = text.charCodeAt(this.#at);
      if (c !== 0x09 && c !== 0x0a && c !== 0x0d && c !== 0x20) return;
      this.#at += 1;
    }
  }

  #peek(): number {
    return this.#text.charCodeAt(this.#at);
  }

  #expect(c: number): void {
    if (this.#text.charCodeAt(this.#at) !== c) throw INVALID;
    this.#at += 1;
  }
}

/**
 * Standard RFC 4648 §4 base64 of 1 through MAX_INLINE octets, padded or with the final padding
 * omitted entirely. Unused bits are zero. The length is bounded before allocation.
 */
function base64(text: string): Uint8Array {
  if (text.length > MAX_BASE64) throw INVALID;
  let n = text.length;
  if (n % 4 === 0) {
    if (n > 0 && text.charCodeAt(n - 1) === 0x3d) n -= 1;
    if (n > 0 && n % 4 === 3 && text.charCodeAt(n - 1) === 0x3d) n -= 1;
  }
  // Without padding a group has 2, 3 or 4 characters.
  if (n % 4 === 1) throw INVALID;
  const octets = Math.floor((n * 6) / 8);
  if (octets < 1 || octets > MAX_INLINE) throw INVALID;
  const out = new Uint8Array(octets);
  let buffer = 0;
  let bits = 0;
  let at = 0;
  for (let i = 0; i < n; i += 1) {
    const c = text.charCodeAt(i);
    const value = c < 128 ? BASE64_VALUES[c]! : -1;
    if (value < 0) throw INVALID;
    buffer = ((buffer << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (buffer >> bits) & 0xff;
    }
  }
  if ((buffer & ((1 << bits) - 1)) !== 0) throw INVALID;
  return out;
}

/**
 * The raw CID link of 17 §2: lowercase b, then 58 lowercase base32 digits of 36 octets with zero
 * unused bits, the octets 01 55 12 20 and a SHA-256 digest. Returns the digest.
 */
function rawLink(text: string): Uint8Array {
  if (text.length !== 59 || text.charCodeAt(0) !== 0x62) throw INVALID;
  const out = new Uint8Array(36);
  let buffer = 0;
  let bits = 0;
  let at = 0;
  for (let i = 1; i < 59; i += 1) {
    const c = text.charCodeAt(i);
    const value = c < 128 ? BASE32_VALUES[c]! : -1;
    if (value < 0) throw INVALID;
    buffer = ((buffer << 5) | value) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (buffer >> bits) & 0xff;
    }
  }
  if ((buffer & ((1 << bits) - 1)) !== 0) throw INVALID;
  if (out[0] !== 0x01 || out[1] !== 0x55 || out[2] !== 0x12 || out[3] !== 0x20) throw INVALID;
  return out.subarray(4);
}
