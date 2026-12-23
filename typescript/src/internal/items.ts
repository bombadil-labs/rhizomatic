// Shared standalone item decoding steps; order is normative: host checks, framing, domain, binding, payload, digest.

import { bound, readHead, sha256 } from "./assertion.ts";
import { equal, type Reader } from "./restricted.ts";
import type { Value } from "../value.ts";
import { Budget } from "./budget.ts";
import { readEmbeddedPair } from "./value/bytes.ts";
import { compareOctets, requireBytes } from "./octets.ts";

/** One item and the 32-octet digest it is expected to have, or null. */
interface ItemInput {
  readonly item: Uint8Array;
  readonly expected: Uint8Array | null;
}

/** Uncopied views of the host arguments, so that a reader can bound the item before it copies. */
export function itemInput(bytes: unknown, expected: unknown): ItemInput {
  const item = requireBytes(bytes, "the input");
  const want = expected === undefined ? null : requireBytes(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  return { item, expected: want };
}

export function snapshotItem(input: ItemInput): ItemInput {
  const item = new Uint8Array(input.item);
  if (input.expected === null) return { item, expected: null };
  return { item, expected: new Uint8Array(input.expected) };
}

/** The digest of an item whose shape has passed, or null when it is not the expected one. */
export function checkedDigest({ item, expected }: ItemInput): Uint8Array | null {
  const digest = sha256(item);
  return expected === null || equal(digest, expected) ? digest : null;
}

interface Refusal<R extends string> { readonly ok: false; readonly reason: R }
/** The refusals of one kind of item. Each reader makes its own set once and returns the same objects. */
interface Refusals<R extends string> {
  readonly encoding: Refusal<"invalid-encoding">;
  readonly unsupported: Refusal<"unsupported">;
  readonly invalid: Refusal<R>;
}
/** Frozen: every refused call returns the same object. */
const refusal = <R extends string>(reason: R): Refusal<R> => Object.freeze({ ok: false, reason });
export function refusals<R extends string>(invalid: R): Refusals<R> {
  return { encoding: refusal("invalid-encoding"), unsupported: refusal("unsupported"), invalid: refusal(invalid) };
}

/** The domain, then the binding. The reader is left just after the profile. */
export function openDomain(
  item: Uint8Array, domain: string, refused: Refusals<string>,
): { readonly ok: true; readonly count: number; readonly reader: Reader } | Refusal<"invalid-encoding" | "unsupported"> {
  const head = readHead(item);
  if (!head.ok || head.domain !== domain) return refused.encoding;
  return bound(head.reader, head.count) ? head : refused.unsupported;
}

/** A shape fault, thrown inside a shape check and caught by readShape. */
class Shape {}
export function fault(): never {
  throw new Shape();
}

/** Opens one item and runs its shape check, which throws at the first fault or limit in item order. */
export function readShape<T, R extends string>(
  item: Uint8Array, domain: string, refused: Refusals<R>, read: (r: Reader, count: number) => T,
): { readonly ok: true; readonly fields: T } | Refusal<"invalid-encoding" | "unsupported" | R> {
  const opened = openDomain(item, domain, refused);
  if (!opened.ok) return opened;
  try {
    const fields = read(opened.reader, opened.count);
    if (opened.reader.position !== item.length) throw new Error("a framed item was not fully consumed");
    return { ok: true, fields };
  } catch (error) {
    if (error instanceof Shape) return refused.invalid;
    throw error;
  }
}

export type Span = readonly [start: number, end: number];

/** A Text item: its string, and the span of its UTF-8 contents found without encoding it again. */
export function readText(item: Uint8Array, r: Reader): { readonly text: string; readonly span: Span } {
  const start = r.position;
  const text = r.textOrNull();
  if (text === null) fault();
  const info = item[start]! & 31;
  const head = info < 24 ? 1 : 1 + (1 << (info - 24));
  return { text: text!, span: [start + head, r.position] };
}

export function compareSpans(item: Uint8Array, a: Span, b: Span): number {
  return compareOctets(item.subarray(a[0], a[1]), item.subarray(b[0], b[1]));
}

/** One embedded pair at the reader's position, which does not move. */
export function readPair(item: Uint8Array, r: Reader, budget: Budget): { readonly value: Value; readonly end: number; readonly nodes: number } {
  const pair = readEmbeddedPair(item, r.position, budget);
  if (pair === null) fault();
  return pair!;
}
