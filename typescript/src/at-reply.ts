// One complete getRecord success body, offline: slice 2.4 (docs/alg2/2-4-at-reply.md), before the
// AT JSON checks of slice 2.3 (at-json.ts) and spec/alg2/17-at-records.md §3.
//
// readRecordReply takes a repository DID the caller established, the requested record key and the
// raw reply bytes. It requires one JSON object with exactly uri, cid and value, a uri naming that
// exact location, and returns a Delivery for checkJsonCarrier or inspectJsonDelivery: the caller's
// location, the decoded cid unchanged and an owned copy of the exact value token. It never parses
// value into a tree, never reserializes it and never computes a CID. Any fault of the reply is the
// local result `unavailable`, which supplies no delivery and establishes neither absence nor vacancy.
//
// The scan runs over the bytes, forward only, with an explicit stack of open containers inside
// value. So no recursion over caller-controlled nesting. Inside value only the JSON grammar is
// checked: duplicate names, unpaired surrogate escapes and numeric spellings stay for the record
// reader to judge.

import { isUtf8 } from "node:buffer";
import { boundedView, COLLECTION, validKey, type Delivery } from "./at.ts";
import { ExecutionLimit, stableBytes, Work } from "./restricted.ts";

/**
 * The local ceiling on the raw octets of one reply, inclusive: docs/alg2/2-4-at-reply.md step 1.
 * It leaves room for a record value of MAX_JSON octets and its wrapper. A private limit of this
 * witness, not a wire limit. Above it the read throws ExecutionLimit before any copy or parse.
 */
export const MAX_REPLY = 1_048_576;

/** A reply that passed: an unchecked delivery for the AT JSON carrier check. */
export type ReplyResult =
  | { readonly ok: true; readonly delivery: Delivery }
  | { readonly ok: false; readonly reason: "unavailable" };

const UNAVAILABLE: ReplyResult = Object.freeze({ ok: false, reason: "unavailable" });
const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/**
 * Reads one getRecord reply for the record `key` of the fixed collection in the repository `did`.
 *
 * A wrong argument kind, an empty DID or a key outside 17 §1 is a caller error (TypeError). The
 * DID's syntax and authority are the caller's. A reply above MAX_REPLY octets throws
 * ExecutionLimit. Otherwise the result is `unavailable` or a Delivery with no revision or blob.
 * The supplied octets are charged once to Work.framed before the UTF-8 check.
 */
export function readRecordReply(did: string, key: string, reply: Uint8Array, work: Work = new Work()): ReplyResult {
  if (typeof did !== "string" || did === "") throw new TypeError("the DID must be a nonempty string");
  if (typeof key !== "string" || !validKey(key)) throw new TypeError("the record key must be 64 lowercase hex digits");
  if (!(reply instanceof Uint8Array)) throw new TypeError("the reply must be a Uint8Array");
  // Step 1: fix the extent once and bound it before any copy or parse.
  const view = boundedView(reply, 0, MAX_REPLY);
  if (!view) throw new ExecutionLimit(`a getRecord reply above the local ceiling of ${MAX_REPLY} octets`);
  const bytes = stableBytes(view);
  if (bytes !== view) Work.copy(work, bytes.length);
  Work.frame(work, bytes.length, 0);
  // Step 2: one complete UTF-8 JSON object with exactly uri, cid and value.
  if (!isUtf8(bytes)) return UNAVAILABLE;
  const reader = new ReplyReader(bytes, work);
  let fields: Fields;
  try {
    fields = reader.reply();
  } catch (error) {
    if (error === INVALID) return UNAVAILABLE;
    throw error;
  } finally {
    Work.frame(work, 0, reader.items);
  }
  // Step 3: the exact requested location. No rewriting and no fallback to the returned path.
  if (fields.uri !== `at://${did}/${COLLECTION}/${key}`) return UNAVAILABLE;
  // Step 4: the caller's location, the decoded cid and an owned copy of the exact value token.
  const record = bytes.slice(fields.start, fields.end);
  Work.copy(work, record.length);
  Work.retain(work, record.length);
  return { ok: true, delivery: { did, collection: COLLECTION, key, record, cid: fields.cid } };
}

/** Any fault of the reply. Caught once, at the top. */
class Invalid {}
const INVALID = new Invalid();

interface Fields {
  readonly uri: string;
  readonly cid: string;
  /** The value token: its first octet and one past its last. */
  readonly start: number;
  readonly end: number;
}

const OBJECT = 1;
const ARRAY = 2;

/** A forward-only reader of the reply bytes, already known to be valid UTF-8. */
class ReplyReader {
  #at = 0;
  items = 0;
  readonly #bytes: Uint8Array;
  readonly #work: Work;

  constructor(bytes: Uint8Array, work: Work) {
    this.#bytes = bytes;
    this.#work = work;
  }

  /** Whitespace, one object with uri, cid and value each once in any order, whitespace, the end. */
  reply(): Fields {
    let uri: string | null = null;
    let cid: string | null = null;
    let start = -1;
    let end = -1;
    this.#space();
    this.#expect(0x7b);
    this.items += 1;
    this.#space();
    if (this.#peek() === 0x7d) throw INVALID; // no fields
    for (;;) {
      this.#space();
      const name = this.#string();
      this.#space();
      this.#expect(0x3a);
      this.#space();
      this.items += 1;
      if (name === "uri") {
        if (uri !== null) throw INVALID;
        uri = this.#string();
      } else if (name === "cid") {
        if (cid !== null) throw INVALID;
        cid = this.#string();
      } else if (name === "value") {
        if (start >= 0) throw INVALID;
        start = this.#at;
        this.#value();
        end = this.#at;
      } else {
        throw INVALID;
      }
      this.#space();
      const next = this.#bytes[this.#at];
      this.#at += 1;
      if (next === 0x7d) break;
      if (next !== 0x2c) throw INVALID;
    }
    this.#space();
    if (this.#at !== this.#bytes.length) throw INVALID;
    if (uri === null || cid === null || start < 0) throw INVALID;
    return { uri, cid, start, end };
  }

  /**
   * A wrapper string, its escapes decoded. Only Unicode scalar values: raw text is valid UTF-8,
   * and an escaped surrogate must be one half of an escaped pair.
   */
  #string(): string {
    this.#expect(0x22);
    const bytes = this.#bytes;
    const first = this.#at;
    const parts: string[] = [];
    let start = this.#at;
    for (;;) {
      const c = bytes[this.#at];
      if (c === undefined) throw INVALID;
      if (c === 0x22) {
        parts.push(this.#decode(start, this.#at));
        Work.copy(this.#work, this.#at - first);
        this.#at += 1;
        return parts.join("");
      }
      if (c < 0x20) throw INVALID;
      if (c !== 0x5c) {
        this.#at += 1;
        continue;
      }
      parts.push(this.#decode(start, this.#at));
      this.#at += 1;
      const e = bytes[this.#at];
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
            if (bytes[this.#at] !== 0x5c || bytes[this.#at + 1] !== 0x75) throw INVALID;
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

  /** Unescaped octets between two ASCII delimiters: whole UTF-8 sequences of valid input. */
  #decode(start: number, end: number): string {
    return start === end ? "" : strictUtf8.decode(this.#bytes.subarray(start, end));
  }

  #hex4(): number {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const digit = hexDigit(this.#bytes[this.#at + i]);
      if (digit < 0) throw INVALID;
      value = value * 16 + digit;
    }
    this.#at += 4;
    return value;
  }

  /**
   * One JSON value by the grammar of RFC 8259 §§2–7, checked and skipped. Open containers are kept
   * on an explicit stack of one octet each, so storage grows with nesting, never the call stack.
   * Duplicate names, unpaired surrogate escapes and numeric spellings are left as they are.
   */
  #value(): void {
    const bytes = this.#bytes;
    let stack = new Uint8Array(64);
    let depth = 0;
    for (;;) {
      // A value is expected here.
      this.#space();
      this.items += 1;
      const c = bytes[this.#at];
      if (c === 0x7b || c === 0x5b) {
        this.#at += 1;
        this.#space();
        const close = c === 0x7b ? 0x7d : 0x5d;
        if (bytes[this.#at] === close) {
          this.#at += 1;
        } else {
          if (depth === stack.length) {
            const grown = new Uint8Array(stack.length * 2);
            grown.set(stack);
            stack = grown;
          }
          stack[depth] = c === 0x7b ? OBJECT : ARRAY;
          depth += 1;
          if (c === 0x7b) this.#name();
          continue;
        }
      } else if (c === 0x22) {
        this.#skipString();
      } else if (c === 0x2d || (c !== undefined && c >= 0x30 && c <= 0x39)) {
        this.#number();
      } else if (c === 0x74) {
        this.#literal("true");
      } else if (c === 0x66) {
        this.#literal("false");
      } else if (c === 0x6e) {
        this.#literal("null");
      } else {
        throw INVALID;
      }
      // A value ended: close containers until another value is expected or the token ends.
      for (;;) {
        if (depth === 0) return;
        this.#space();
        const next = bytes[this.#at];
        this.#at += 1;
        const top = stack[depth - 1];
        if (next === 0x2c) {
          if (top === OBJECT) {
            this.#space();
            this.#name();
          }
          break;
        }
        if ((top === OBJECT && next === 0x7d) || (top === ARRAY && next === 0x5d)) {
          depth -= 1;
          continue;
        }
        throw INVALID;
      }
    }
  }

  /** A member name inside value and its colon. The name is not decoded. */
  #name(): void {
    this.#skipString();
    this.#space();
    this.#expect(0x3a);
  }

  /** A string inside value: no raw control character and only the escapes of RFC 8259 §7. */
  #skipString(): void {
    this.#expect(0x22);
    const bytes = this.#bytes;
    for (;;) {
      const c = bytes[this.#at];
      if (c === undefined || c < 0x20) throw INVALID;
      this.#at += 1;
      if (c === 0x22) return;
      if (c !== 0x5c) continue;
      const e = bytes[this.#at];
      this.#at += 1;
      if (e === 0x75) {
        for (let i = 0; i < 4; i += 1) if (hexDigit(bytes[this.#at + i]) < 0) throw INVALID;
        this.#at += 4;
      } else if (
        e !== 0x22 && e !== 0x5c && e !== 0x2f && e !== 0x62 && e !== 0x66 && e !== 0x6e && e !== 0x72 && e !== 0x74
      ) {
        throw INVALID;
      }
    }
  }

  /** RFC 8259 §6: an optional minus, int, optional fraction, optional exponent. */
  #number(): void {
    const bytes = this.#bytes;
    if (bytes[this.#at] === 0x2d) this.#at += 1;
    if (bytes[this.#at] === 0x30) {
      this.#at += 1;
    } else if (!this.#digits()) {
      throw INVALID;
    }
    if (bytes[this.#at] === 0x2e) {
      this.#at += 1;
      if (!this.#digits()) throw INVALID;
    }
    if (bytes[this.#at] === 0x65 || bytes[this.#at] === 0x45) {
      this.#at += 1;
      if (bytes[this.#at] === 0x2b || bytes[this.#at] === 0x2d) this.#at += 1;
      if (!this.#digits()) throw INVALID;
    }
  }

  /** One or more decimal digits. */
  #digits(): boolean {
    const bytes = this.#bytes;
    const start = this.#at;
    for (;;) {
      const c = bytes[this.#at];
      if (c === undefined || c < 0x30 || c > 0x39) return this.#at > start;
      this.#at += 1;
    }
  }

  #literal(word: string): void {
    for (let i = 0; i < word.length; i += 1) {
      if (this.#bytes[this.#at + i] !== word.charCodeAt(i)) throw INVALID;
    }
    this.#at += word.length;
  }

  /** RFC 8259 §2 and 17 §2: only tab, line feed, carriage return and space. */
  #space(): void {
    const bytes = this.#bytes;
    for (;;) {
      const c = bytes[this.#at];
      if (c !== 0x09 && c !== 0x0a && c !== 0x0d && c !== 0x20) return;
      this.#at += 1;
    }
  }

  #peek(): number | undefined {
    return this.#bytes[this.#at];
  }

  #expect(c: number): void {
    if (this.#bytes[this.#at] !== c) throw INVALID;
    this.#at += 1;
  }
}

function hexDigit(c: number | undefined): number {
  if (c === undefined) return -1;
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}
