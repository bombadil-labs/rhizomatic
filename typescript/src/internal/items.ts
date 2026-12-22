// The steps shared by the readers of standalone items: results and support reports (12 §4),
// invocations and calls (13 §4), Basis items (14 §4), evaluations and Replays (15 §5). The order
// is part of the contract: host arguments, the octet ceiling (each reader's own), one owned
// snapshot, the domain, the binding, the shape, one hash of the whole item, the expected digest.

import { bound, readHead, sha256 } from "../assertion.ts";
import { equal, Work, type Reader } from "../restricted.ts";
import { ValueWork, type Value } from "../value.ts";
import { readEmbeddedPair } from "./value/bytes.ts";
import { compareOctets, suppliedView } from "./octets.ts";

/** One item and the 32-octet digest it is expected to have, or null. */
export interface ItemInput {
  readonly item: Uint8Array;
  readonly expected: Uint8Array | null;
}

/** Uncopied views of the host arguments, so that a reader can bound the item before it copies. */
export function itemInput(bytes: unknown, expected: unknown): ItemInput {
  const item = suppliedView(bytes, "the input");
  const want = expected === undefined ? null : suppliedView(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  return { item, expected: want };
}

/** Owned copies: everything after this reads, hashes and retains the snapshot. */
export function snapshotItem(input: ItemInput, work: Work): ItemInput {
  const item = new Uint8Array(input.item);
  Work.copy(work, item.length);
  if (input.expected === null) return { item, expected: null };
  const expected = new Uint8Array(input.expected);
  Work.copy(work, 32);
  return { item, expected };
}

/** The digest of an item whose shape has passed, or null when it is not the expected one. */
export function checkedDigest({ item, expected }: ItemInput, work: Work): Uint8Array | null {
  Work.hash(work, item.length);
  const digest = sha256(item);
  return expected === null || equal(digest, expected) ? digest : null;
}

interface Refusal<R extends string> { readonly ok: false; readonly reason: R }
/** The refusals of one kind of item. Each reader makes its own set once and returns the same objects. */
export interface Refusals<R extends string> {
  readonly encoding: Refusal<"invalid-encoding">;
  readonly unsupported: Refusal<"unsupported">;
  readonly invalid: Refusal<R>;
}
const refusal = <R extends string>(reason: R): Refusal<R> => Object.freeze({ ok: false, reason });
export function refusals<R extends string>(invalid: R): Refusals<R> {
  return { encoding: refusal("invalid-encoding"), unsupported: refusal("unsupported"), invalid: refusal(invalid) };
}

/** The domain, then the binding. The reader is left just after the profile. */
export function openDomain(
  item: Uint8Array, domain: string, work: Work, refused: Refusals<string>,
): { readonly ok: true; readonly count: number; readonly reader: Reader } | Refusal<"invalid-encoding" | "unsupported"> {
  const head = readHead(item, work);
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
  item: Uint8Array, domain: string, vm: ValueWork, refused: Refusals<R>, read: (r: Reader, count: number) => T,
): { readonly ok: true; readonly fields: T } | Refusal<"invalid-encoding" | "unsupported" | R> {
  const opened = openDomain(item, domain, ValueWork.budget(vm), refused);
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

export function compareSpans(item: Uint8Array, a: Span, b: Span): [order: number, examined: number] {
  return compareOctets(item.subarray(a[0], a[1]), item.subarray(b[0], b[1]));
}

interface PairCounts { pairScans: number; pairScanOctets: number }

/** Counts the extra framing scan of an embedded pair, which completes even if a type, node or fraction limit stops the read. */
export function countScan<T>(vm: ValueWork, c: PairCounts, read: () => T): T {
  const work = ValueWork.budget(vm);
  const before = work.framed;
  try {
    return read();
  } finally {
    c.pairScans++;
    c.pairScanOctets += work.framed - before;
  }
}

/** One embedded pair at the reader's position, which does not move. */
export function readPair(item: Uint8Array, r: Reader, vm: ValueWork, c: PairCounts): { readonly value: Value; readonly end: number; readonly nodes: number } {
  const pair = countScan(vm, c, () => readEmbeddedPair(item, r.position, vm));
  if (pair === null) fault();
  return pair!;
}

type ItemCounts = Record<
  | "copiedOctets" | "framedOctets" | "framedItems" | "hashes" | "hashedOctets" | "typeNodes" | "valueNodes" | "typeChecks"
  | "valueComparisons" | "valueComponents" | "valueOctets" | "valueWidths" | "fractions", number>;

/** Adds one item's own counts, and its Work and ValueWork, to a reader's meter. */
export function settleItem(into: ItemCounts, local: ItemCounts, work: Work, vm: ValueWork): void {
  const w = work.toJSON();
  const v = vm.toJSON();
  local.copiedOctets += w.copied;
  local.framedOctets += w.framed;
  local.framedItems += w.items;
  local.hashes += Work.hashCount(work);
  local.hashedOctets += w.hashed;
  local.typeNodes += v.typeNodes;
  local.valueNodes += v.valueNodes;
  local.typeChecks += v.typeChecks;
  local.valueComparisons += v.comparisons;
  local.valueComponents += v.components;
  local.valueOctets += v.octets;
  local.valueWidths += v.widths;
  local.fractions += w.fractions;
  for (const k of Object.keys(local) as (keyof ItemCounts)[]) into[k] += local[k];
}
