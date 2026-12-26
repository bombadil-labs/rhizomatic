// Unsigned assertion encoding and decoding: spec/alg2/01-values.md §§1–2 and spec/alg2/02-assertion-bytes.md.

import { createHash } from "node:crypto";
import { ExecutionLimit } from "../limits.ts";
import { equal, framed, MAX_OCTETS, Reader, Writer } from "./restricted.ts";
import { Budget, freshBudget, type Limits } from "./budget.ts";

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

const DOMAIN = "rhizomatic.assertion";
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

/** Thrown inside the encoder for an invalid body; caught at the API boundary. */
class Invalid {}

export function encodeAssertion(body: AssertionBody, limits?: Limits): EncodeResult {
  const budget = freshBudget(limits);
  return encodeAssertionIn(body, budget);
}

export function encodeAssertionIn(body: AssertionBody, budget: Budget): EncodeResult {
  const value: unknown = body;
  if (!isObject(value) || value.generation !== GENERATION || value.profile !== PROFILE) {
    return { ok: false, reason: "unsupported" };
  }
  const out = new Writer(budget.limits.itemOctets);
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
    if (!Array.isArray(pointers)) throw new Invalid();
    const count = pointers.length;
    if (count < 1) throw new Invalid();
    budget.step(count);
    out.head(4, count);
    for (let i = 0; i < count; i += 1) encodePointer(out, pointers[i], budget);
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-body" };
    throw error;
  }
  const bytes = out.finish();
  return { ok: true, bytes, ref: sha256(bytes) };
}

function encodePointer(out: Writer, pointer: unknown, budget: Budget): void {
  if (!isObject(pointer)) throw new Invalid();
  fields(pointer, POINTER_FIELDS);
  const { role, target, context } = pointer;
  if (role === "") throw new Invalid();
  out.head(4, 3);
  out.text(text(role));
  writeTarget(out, target, budget);
  if (context === null) {
    out.simple(0xf6);
  } else {
    if (context === "" || !contextual((target as Target).kind)) throw new Invalid();
    out.text(text(context));
  }
}

function writeTarget(out: Writer, target: unknown, budget: Budget): void {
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
      if (!reduced(n, d, budget)) throw new Invalid();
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
}

/** Canonical chapter 02 CBOR bytes of one checked Target. */
export function encodeTarget(target: Target, budget: Budget = new Budget()): Uint8Array {
  const out = new Writer(budget.limits.itemOctets);
  writeTarget(out, target, budget);
  return out.finish();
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

/** Positive denominator and gcd(|n|, d) = 1; zero is (0, 1). */
function reduced(n: bigint, d: bigint, budget: Budget): boolean {
  if (d <= 0n) return false;
  return reducedWithWidths(n, d, width(n), width(d), budget);
}

function gcdCharged(n: bigint, d: bigint, wn: number, wd: number, budget: Budget): bigint {
  budget.spendArithmeticProduct(wn, wd);
  let a = n < 0n ? -n : n, b = d; while (b !== 0n) [a, b] = [b, a % b]; return a;
}
export const reducedWithWidths = (n: bigint, d: bigint, widthN: number, widthD: number, budget: Budget = new Budget()): boolean =>
  d > 0n && gcdCharged(n, d, widthN, widthD, budget) === 1n;
const reducedOn = new WeakMap<object, Budget>();
export function reducePair(n: bigint, d: bigint, budget: Budget): readonly [bigint, bigint] {
  if (d < 0n) { n = -n; d = -d; }
  if (n === 0n || d === 1n) return [n, 1n];
  const g = gcdCharged(n, d, width(n), width(d), budget); return [n / g, d / g];
}
export const markReduced = <T extends object>(x: T, b: Budget): T => (reducedOn.set(x, b), x);
export const isReducedOn = (x: unknown, b: Budget): boolean => typeof x === "object" && x !== null && reducedOn.get(x) === b;

/** The shortest unsigned magnitude length of z in octets, ignoring sign. Zero is one octet. */
export function width(z: bigint): number {
  const digits = (z < 0n ? -z : z).toString(16).length;
  return Math.ceil(digits / 2);
}

export function decodeAssertion(bytes: Uint8Array, expectedRef?: Uint8Array, limits?: Limits): DecodeResult {
  const budget = freshBudget(limits);
  return decodeAssertionIn(bytes, expectedRef, budget);
}

export function decodeAssertionIn(bytes: Uint8Array, expectedRef: Uint8Array | undefined, budget: Budget): DecodeResult {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("the input must be a Uint8Array");
  if (expectedRef !== undefined && (!(expectedRef instanceof Uint8Array) || expectedRef.length !== 32)) {
    throw new TypeError("an expected Ref must be 32 octets");
  }
  checkSize(bytes);
  budget.checkItemOctets(bytes.length, "assertion");
  const head = readHead(bytes);
  if (!head.ok || head.domain !== DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  const result = acceptBody(bytes, head.reader, head.count, budget);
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

type Head =
  | { readonly ok: true; readonly domain: string; readonly count: number; readonly reader: Reader }
  | { readonly ok: false };

export function readHead(bytes: Uint8Array): Head {
  if (!framed(bytes)) return { ok: false };
  const reader = new Reader(bytes);
  const count = reader.arrayHead();
  const domain = count === null || count === 0 ? null : reader.textOrNull();
  return domain === null ? { ok: false } : { ok: true, domain, count: count!, reader };
}

/** The second step: generation 2 and the exact profile, at positions 1 and 2. */
export function bound(r: Reader, count: number): boolean {
  return count >= 3 && r.smallUint() === GENERATION && r.textOrNull() === PROFILE;
}

export function acceptBody(
  bytes: Uint8Array, r: Reader, count: number, budget: Budget = new Budget(),
): DecodeResult {
  const body = count === 8 ? readBody(r, budget) : null;
  if (body === null) return { ok: false, reason: "invalid-body" };
  return { ok: true, body, ref: sha256(bytes) };
}

/** The fields after the binding, or null on the first layout or value violation. */
function readBody(r: Reader, budget: Budget): AssertionBody | null {
  const author = r.fixed();
  if (author === null) return null;
  const authored = r.optionalInteger();
  const lower = r.optionalInteger();
  const upper = r.optionalInteger();
  if (authored === undefined || lower === undefined || upper === undefined) return null;
  if (lower !== null && upper !== null && !(lower < upper)) return null;
  const count = r.arrayHead();
  if (count === null || count === 0) return null;
  budget.step(count);
  const pointers: Pointer[] = [];
  for (let i = 0; i < count; i += 1) {
    const pointer = readPointer(r, budget);
    if (pointer === null) return null;
    pointers.push(pointer);
  }
  return { generation: GENERATION, profile: PROFILE, author, authored, lower, upper, pointers };
}

function readPointer(r: Reader, budget: Budget): Pointer | null {
  if (r.arrayHead() !== 3) return null;
  const role = r.textOrNull();
  if (role === null || role === "") return null;
  const target = readTarget(r, budget);
  if (target === null) return null;
  if (r.peekNull()) return { role, target, context: null };
  const context = r.textOrNull();
  if (context === null || context === "" || !contextual(target.kind)) return null;
  return { role, target, context };
}

function readTarget(r: Reader, budget: Budget): Target | null {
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
      if (numerator === null || denominator === null || !reduced(numerator, denominator, budget)) return null;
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
