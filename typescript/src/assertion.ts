// One unsigned assertion: spec/alg2/01-values.md §§1–2 and spec/alg2/02-assertion-bytes.md.
//
// encodeAssertion checks a typed body and yields its canonical bytes and Ref. decodeAssertion
// checks bytes in the order of 02 §4 and yields the typed body and Ref. A semantic refusal is a
// returned reason. A host limit or a misuse of the API throws and has no semantic result.

import { createHash } from "node:crypto";
import { equal, framed, Reader, stableBytes, Work } from "./restricted.ts";

/** The only supported generation and profile. */
export const GENERATION = 2;
export const PROFILE = "preview.1";

/** Target variants (01 §1), in ascending variant order. */
export type Target =
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "number"; readonly numerator: bigint; readonly denominator: bigint }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "bytes"; readonly media: string; readonly contents: Uint8Array }
  | { readonly kind: "time"; readonly microseconds: bigint }
  | { readonly kind: "entity"; readonly name: Uint8Array }
  | { readonly kind: "ref"; readonly address: Uint8Array }
  | { readonly kind: "key"; readonly key: Uint8Array }
  | {
      readonly kind: "external";
      readonly scheme: string;
      readonly locator: string;
      readonly version: string;
    }
  | { readonly kind: "occurrence"; readonly address: Uint8Array; readonly position: bigint };

export interface Pointer {
  readonly role: string;
  readonly target: Target;
  /** None is null. */
  readonly context: string | null;
}

/** One authored body. Absent times are null. */
export interface AssertionBody {
  readonly generation: typeof GENERATION;
  readonly profile: typeof PROFILE;
  /** A Key: 32 octets. */
  readonly author: Uint8Array;
  readonly authored: bigint | null;
  readonly lower: bigint | null;
  readonly upper: bigint | null;
  readonly pointers: readonly Pointer[];
}

export type EncodeRefusal = "unsupported" | "invalid-body";
export type DecodeRefusal = "invalid-encoding" | "unsupported" | "invalid-body" | "address-mismatch";

export type EncodeResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly ref: Uint8Array }
  | { readonly ok: false; readonly reason: EncodeRefusal };

export type DecodeResult =
  | { readonly ok: true; readonly body: AssertionBody; readonly ref: Uint8Array }
  | { readonly ok: false; readonly reason: DecodeRefusal };

/** Execution stopped at a host limit. This is not a semantic outcome. */
export class ExecutionLimit extends Error {
  override name = "ExecutionLimit";
}

const DOMAIN = "rhizomatic.assertion";
/** 02 §4: an encoding of at least 2^61 octets lies outside the SHA-256 message domain. */
const MAX_OCTETS = 2 ** 61;
const TWO_64 = 1n << 64n;
const KINDS = [
  "bool",
  "number",
  "text",
  "bytes",
  "time",
  "entity",
  "ref",
  "key",
  "external",
  "occurrence",
] as const;
const BODY_FIELDS = ["author", "authored", "generation", "lower", "pointers", "profile", "upper"];
const POINTER_FIELDS = ["context", "role", "target"];
const TARGET_FIELDS: Readonly<Record<Target["kind"], readonly string[]>> = {
  bool: ["kind", "value"],
  number: ["denominator", "kind", "numerator"],
  text: ["kind", "value"],
  bytes: ["contents", "kind", "media"],
  time: ["kind", "microseconds"],
  entity: ["kind", "name"],
  ref: ["address", "kind"],
  key: ["key", "kind"],
  external: ["kind", "locator", "scheme", "version"],
  occurrence: ["address", "kind", "position"],
};
const utf8 = new TextEncoder();

// ---------------------------------------------------------------------------------------------
// Encoding

/** Thrown inside the encoder for an invalid body; caught at the API boundary. */
class Invalid {}

/** Checks a body (01 §2, 02 §2) and yields its canonical bytes and Ref. Never repairs input. */
export function encodeAssertion(body: AssertionBody): EncodeResult {
  const value: unknown = body;
  if (!isObject(value) || value.generation !== GENERATION || value.profile !== PROFILE) {
    return { ok: false, reason: "unsupported" };
  }
  const out = new Writer();
  try {
    fields(value, BODY_FIELDS);
    out.head(4, 8);
    out.text(DOMAIN);
    out.head(0, GENERATION);
    out.text(PROFILE);
    out.bstr(fixed(value.author));
    const lower = optionalInteger(value.lower);
    const upper = optionalInteger(value.upper);
    if (lower !== null && upper !== null && !(lower < upper)) throw new Invalid();
    out.optionalInteger(optionalInteger(value.authored));
    out.optionalInteger(lower);
    out.optionalInteger(upper);
    const pointers = value.pointers;
    if (!Array.isArray(pointers) || pointers.length === 0) throw new Invalid();
    out.head(4, pointers.length);
    for (let i = 0; i < pointers.length; i += 1) encodePointer(out, pointers[i]);
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-body" };
    throw error;
  }
  const bytes = out.finish();
  return { ok: true, bytes, ref: sha256(bytes) };
}

function encodePointer(out: Writer, pointer: unknown): void {
  if (!isObject(pointer)) throw new Invalid();
  fields(pointer, POINTER_FIELDS);
  const { role, target, context } = pointer;
  if (role === "") throw new Invalid();
  out.head(4, 3);
  out.text(text(role));
  if (!isObject(target)) throw new Invalid();
  const kind = KINDS.indexOf(target.kind as Target["kind"]);
  if (kind < 0) throw new Invalid();
  fields(target, TARGET_FIELDS[KINDS[kind]!]);
  const t = target as Record<string, unknown>;
  switch (target.kind as Target["kind"]) {
    case "bool":
      if (typeof t.value !== "boolean") throw new Invalid();
      out.head(4, 2).head(0, kind).simple(t.value ? 0xf5 : 0xf4);
      break;
    case "number": {
      const n = integer(t.numerator);
      const d = integer(t.denominator);
      if (!reduced(n, d)) throw new Invalid();
      out.head(4, 3).head(0, kind).integer(n).integer(d);
      break;
    }
    case "text":
      out.head(4, 2).head(0, kind).text(text(t.value));
      break;
    case "bytes":
      if (t.media === "") throw new Invalid();
      out.head(4, 3).head(0, kind).text(text(t.media)).bstr(octets(t.contents));
      break;
    case "time":
      out.head(4, 2).head(0, kind).integer(integer(t.microseconds));
      break;
    case "entity": {
      const name = octets(t.name);
      if (name.length === 0) throw new Invalid();
      out.head(4, 2).head(0, kind).bstr(name);
      break;
    }
    case "ref":
      out.head(4, 2).head(0, kind).bstr(fixed(t.address));
      break;
    case "key":
      out.head(4, 2).head(0, kind).bstr(fixed(t.key));
      break;
    case "external":
      out.head(4, 4).head(0, kind).text(text(t.scheme)).text(text(t.locator)).text(text(t.version));
      break;
    case "occurrence": {
      const position = integer(t.position);
      if (position < 0n) throw new Invalid();
      out.head(4, 3).head(0, kind).bstr(fixed(t.address)).integer(position);
      break;
    }
  }
  if (context === null) {
    out.simple(0xf6);
  } else {
    if (context === "" || !contextual(target.kind as Target["kind"])) throw new Invalid();
    out.text(text(context));
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fields(value: Record<string, unknown>, expected: readonly string[]): void {
  const keys = Object.keys(value).sort();
  if (keys.length !== expected.length || keys.some((key, i) => key !== expected[i])) {
    throw new Invalid();
  }
}

function text(value: unknown): string {
  if (typeof value !== "string" || !value.isWellFormed()) throw new Invalid();
  return value;
}

function octets(value: unknown): Uint8Array {
  if (!(value instanceof Uint8Array)) throw new Invalid();
  return value;
}

function fixed(value: unknown): Uint8Array {
  const bytes = octets(value);
  if (bytes.length !== 32) throw new Invalid();
  return bytes;
}

function integer(value: unknown): bigint {
  if (typeof value !== "bigint") throw new Invalid();
  return value;
}

function optionalInteger(value: unknown): bigint | null {
  return value === null ? null : integer(value);
}

function contextual(kind: Target["kind"]): boolean {
  return kind === "entity" || kind === "ref" || kind === "occurrence";
}

/** A positive denominator and gcd(|n|, d) = 1. Zero is therefore (0, 1). */
function reduced(n: bigint, d: bigint): boolean {
  if (d <= 0n) return false;
  let a = n < 0n ? -n : n;
  let b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return a === 1n;
}

/** Collects output chunks and copies them once. Every chunk is a fresh copy of its source. */
class Writer {
  private readonly chunks: Uint8Array[] = [];
  private size = 0;

  private push(chunk: Uint8Array): this {
    this.chunks.push(chunk);
    this.size += chunk.length;
    if (this.size >= MAX_OCTETS) throw new ExecutionLimit("the encoding reaches 2^61 octets");
    return this;
  }

  /** A head with the shortest argument. */
  head(major: number, argument: number | bigint): this {
    const m = BigInt(argument);
    const top = major << 5;
    if (m < 24n) return this.push(Uint8Array.of(top | Number(m)));
    const width = m < 0x100n ? 1 : m < 0x10000n ? 2 : m < 0x100000000n ? 4 : 8;
    const chunk = new Uint8Array(1 + width);
    chunk[0] = top | (24 + Math.log2(width));
    for (let i = 0, v = m; i < width; i += 1, v >>= 8n) chunk[width - i] = Number(v & 0xffn);
    return this.push(chunk);
  }

  simple(octet: number): this {
    return this.push(Uint8Array.of(octet));
  }

  text(value: string): this {
    const bytes = utf8.encode(value);
    return this.head(3, bytes.length).push(bytes);
  }

  bstr(value: Uint8Array): this {
    return this.head(2, value.length).push(new Uint8Array(value));
  }

  integer(z: bigint): this {
    const negative = z < 0n;
    const m = negative ? -1n - z : z;
    if (m < TWO_64) return this.head(negative ? 1 : 0, m);
    let hex = m.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    return this.push(Uint8Array.of(negative ? 0xc3 : 0xc2)).bstr(Buffer.from(hex, "hex"));
  }

  optionalInteger(z: bigint | null): this {
    return z === null ? this.simple(0xf6) : this.integer(z);
  }

  finish(): Uint8Array {
    const bytes = new Uint8Array(this.size);
    let at = 0;
    for (const chunk of this.chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return bytes;
  }
}

// ---------------------------------------------------------------------------------------------
// Decoding

/**
 * Checks bytes in the order of 02 §4 and yields the typed body and its Ref.
 *
 * The first failure decides: framing and domain, binding, layout and values, then the pin.
 * The decoded body shares no memory with the input. A pin must be exactly 32 octets.
 */
export function decodeAssertion(bytes: Uint8Array, expectedRef?: Uint8Array): DecodeResult {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("the input must be a Uint8Array");
  if (expectedRef !== undefined && (!(expectedRef instanceof Uint8Array) || expectedRef.length !== 32)) {
    throw new TypeError("an expected Ref must be 32 octets");
  }
  checkSize(bytes);
  bytes = stableBytes(bytes);
  if (expectedRef !== undefined) expectedRef = stableBytes(expectedRef);
  const head = readHead(bytes);
  if (!head.ok || head.domain !== DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  const result = acceptBody(bytes, head.reader, head.count);
  if (result.ok && expectedRef !== undefined && !equal(result.ref, expectedRef)) {
    return { ok: false, reason: "address-mismatch" };
  }
  return result;
}

/** 02 §4: an input of 2^61 octets or more is an execution limit, before any check. */
export function checkSize(bytes: Uint8Array): void {
  if (bytes.length >= MAX_OCTETS) throw new ExecutionLimit("the input reaches 2^61 octets");
}

export const ASSERTION_DOMAIN = DOMAIN;

export type Head =
  | { readonly ok: true; readonly domain: string; readonly count: number; readonly reader: Reader }
  | { readonly ok: false };

/**
 * The first step shared by every domain: one well-framed item that is a nonempty array with a
 * Text first. The reader is left just after the domain. Which domains are recognized is the
 * caller's decision.
 */
export function readHead(bytes: Uint8Array, work: Work = new Work()): Head {
  if (!framed(bytes, work)) return { ok: false };
  // The input is one well-framed item, so the reader below never runs past it.
  const reader = new Reader(bytes);
  const count = reader.arrayHead();
  const domain = count === null || count === 0 ? null : reader.textOrNull();
  return domain === null ? { ok: false } : { ok: true, domain, count: count!, reader };
}

/** The second step: generation 2 and the exact profile, at positions 1 and 2. */
export function bound(r: Reader, count: number): boolean {
  return count >= 3 && r.smallUint() === GENERATION && r.textOrNull() === PROFILE;
}

/**
 * The third and fourth steps for a framed assertion whose head and binding the reader has
 * passed: the layout and values, then the Ref of the complete input. No expected Ref.
 */
export function acceptBody(bytes: Uint8Array, r: Reader, count: number, work: Work = new Work()): DecodeResult {
  work.bodies += 1;
  const body = count === 8 ? readBody(r) : null;
  if (body === null) return { ok: false, reason: "invalid-body" };
  work.hashed += bytes.length;
  return { ok: true, body, ref: sha256(bytes) };
}

/** The fields after the binding, or null on the first layout or value violation. */
function readBody(r: Reader): AssertionBody | null {
  const author = r.fixed();
  if (author === null) return null;
  const authored = r.optionalInteger();
  const lower = r.optionalInteger();
  const upper = r.optionalInteger();
  if (authored === undefined || lower === undefined || upper === undefined) return null;
  if (lower !== null && upper !== null && !(lower < upper)) return null;
  const count = r.arrayHead();
  if (count === null || count === 0) return null;
  const pointers: Pointer[] = [];
  for (let i = 0; i < count; i += 1) {
    const pointer = readPointer(r);
    if (pointer === null) return null;
    pointers.push(pointer);
  }
  return { generation: GENERATION, profile: PROFILE, author, authored, lower, upper, pointers };
}

function readPointer(r: Reader): Pointer | null {
  if (r.arrayHead() !== 3) return null;
  const role = r.textOrNull();
  if (role === null || role === "") return null;
  const target = readTarget(r);
  if (target === null) return null;
  if (r.peekNull()) return { role, target, context: null };
  const context = r.textOrNull();
  if (context === null || context === "" || !contextual(target.kind)) return null;
  return { role, target, context };
}

function readTarget(r: Reader): Target | null {
  const length = r.arrayHead();
  if (length === null || length === 0) return null;
  const kind = KINDS[r.smallUint() ?? -1];
  if (kind === undefined || length !== TARGET_FIELDS[kind].length) return null;
  switch (kind) {
    case "bool": {
      const value = r.bool();
      return value === null ? null : { kind, value };
    }
    case "number": {
      const numerator = r.integer();
      const denominator = r.integer();
      if (numerator === null || denominator === null || !reduced(numerator, denominator)) return null;
      return { kind, numerator, denominator };
    }
    case "text": {
      const value = r.textOrNull();
      return value === null ? null : { kind, value };
    }
    case "bytes": {
      const media = r.textOrNull();
      if (media === null || media === "") return null;
      const contents = r.bstr();
      return contents === null ? null : { kind, media, contents };
    }
    case "time": {
      const microseconds = r.integer();
      return microseconds === null ? null : { kind, microseconds };
    }
    case "entity": {
      const name = r.bstr();
      return name === null || name.length === 0 ? null : { kind, name };
    }
    case "ref": {
      const address = r.fixed();
      return address === null ? null : { kind, address };
    }
    case "key": {
      const key = r.fixed();
      return key === null ? null : { kind, key };
    }
    case "external": {
      const scheme = r.textOrNull();
      const locator = r.textOrNull();
      const version = r.textOrNull();
      if (scheme === null || locator === null || version === null) return null;
      return { kind, scheme, locator, version };
    }
    case "occurrence": {
      const address = r.fixed();
      const position = r.integer();
      if (address === null || position === null || position < 0n) return null;
      return { kind, address, position };
    }
  }
}

export function sha256(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(bytes).digest());
}
