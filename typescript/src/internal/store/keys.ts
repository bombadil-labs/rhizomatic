// Fixed-width index key hashes and boundary input checks for the local store.

import { encodeTarget, sha256, type Target } from "../assertion.ts";
import type { Budget } from "../budget.ts";
import { Writer } from "../restricted.ts";

const utf8 = new TextEncoder();
/** 1-octet marker for Option(Text) None; distinct from every 32-octet SHA-256 hash of Some(text). */
const NONE_CONTEXT = Uint8Array.of(0);

export type StoreErrorReason =
  | "invalid-path" | "empty-file" | "not-sqlite" | "truncated"
  | "foreign-database" | "wrong-format" | "corrupt" | "pragma-mismatch"
  | "closed" | "invalid-container";

export class StoreError extends Error {
  readonly reason: StoreErrorReason;
  override name = "StoreError";
  constructor(reason: StoreErrorReason, message: string, options?: ErrorOptions) {
    super(message, options);
    this.reason = reason;
  }
}

export interface ContainerId {
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
}

/** Deterministic 8-octet big-endian revision coordinate for a positive integer revision sequence. */
export function revisionCoordinate(rev: number): Uint8Array {
  if (typeof rev !== "number" || !Number.isSafeInteger(rev) || rev < 1) {
    throw new RangeError("revision number must be a positive safe integer");
  }
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(rev), false);
  return out;
}

export const coordHash = (source: Uint8Array, boundary: Uint8Array): Uint8Array =>
  sha256(new Writer().head(4, 2).bstr(source).bstr(boundary).finish());
export const targetHash = (target: Target, budget?: Budget): Uint8Array => sha256(encodeTarget(target, budget));
export const roleHash = (role: string): Uint8Array => sha256(utf8.encode(role));
export const contextKey = (context: string | null): Uint8Array =>
  context === null ? NONE_CONTEXT : sha256(utf8.encode(context));
export const locationHash = (scheme: string, locator: string): Uint8Array =>
  sha256(new Writer().head(4, 2).text(scheme).text(locator).finish());

export function validatePath(path: unknown): string {
  if (typeof path !== "string") throw new TypeError("the store path must be a string");
  if (path.length === 0 || path === ":memory:") throw new StoreError("invalid-path", "the store path must name a file");
  if (path.includes("\0")) throw new StoreError("invalid-path", "the store path must not contain U+0000");
  if (!path.isWellFormed()) throw new StoreError("invalid-path", "the store path must be well-formed UTF-16");
  return path;
}

export function validateContainer(container: unknown): ContainerId {
  if (typeof container !== "object" || container === null) {
    throw new TypeError("the container must be an object with source and boundary");
  }
  const { source, boundary } = container as Record<string, unknown>;
  if (!(source instanceof Uint8Array) || !(boundary instanceof Uint8Array)) {
    throw new TypeError("container source and boundary must be Uint8Arrays");
  }
  if (source.length === 0 || boundary.length === 0) {
    throw new StoreError("invalid-container", "container source and boundary must be nonempty");
  }
  return { source: new Uint8Array(source), boundary: new Uint8Array(boundary) };
}
