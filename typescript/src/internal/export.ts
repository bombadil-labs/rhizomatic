// The sender of one exact Replay export (spec/alg2/16-files.md §§1, 4 and 5) under the local policy of
// docs/alg2/4-24-export-replay.md. ../export.ts holds the public entry and documents it. This module
// alone holds the key that the borrowed accessors of ./retain.ts, ./root.ts, ./publication.ts,
// ./program.ts, ./basis.ts, ./replay.ts and ./decisions.ts check, so retained storage is read in
// place and never reaches a caller: the policy sees strings and numbers, and the file is a fresh buffer.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit } from "../restricted.ts";
import { basisBorrowed } from "./basis.ts";
import { coverageBodies, responseBodies } from "./decisions.ts";
import { graphProgramBytes } from "./program.ts";
import { selectionBorrowed } from "./publication.ts";
import { replayItemBorrowed } from "./replay.ts";
import { recordBorrowed } from "./retain.ts";
import { rootBorrowed } from "./root.ts";

const exportKey = Symbol("export");
/** Throws TypeError unless key is this module's own. */
export function requireExportKey(key: unknown): void {
  if (key !== exportKey) throw new TypeError("only the Replay sender reads retained storage");
}

// ---------------------------------------------------------------------------------------------
// Limits

export interface ExportLimits {
  /** Selection appearances admitted, each checked before it is admitted. */
  readonly selections: number;
  /** Encoded octets of the complete file, framing included. */
  readonly octets: number;
}
export const EXPORT_LIMITS: ExportLimits = Object.freeze({ selections: 65_536, octets: 67_108_864 });

/** Each limit a nonnegative integer no greater than its default, both supplied. Otherwise TypeError. */
export function loweredExport(limits: unknown): ExportLimits {
  if (limits === EXPORT_LIMITS) return EXPORT_LIMITS;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of ["selections", "octets"] as const) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > EXPORT_LIMITS[k]) throw new TypeError("a limit can only be lowered");
    out[k] = n;
  }
  return Object.freeze(out as unknown as ExportLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    exports: 0, available: 0, unavailable: 0,
    selections: 0, selectedOctets: 0, lookups: 0, stored: 0,
    entries: 0, issuers: 0, rows: 0,
    members: 0, memberOctets: 0, comparisons: 0, compared: 0, positions: 0, sizedOctets: 0,
    decisions: 0, hashes: 0, hashedOctets: 0, copies: 0, writtenOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;

/**
 * The sender's counts. It only accumulates: every allowance belongs to one call, so a meter reused
 * across calls, nested ones in a policy included, sums their work. Nothing a caller reads changes a
 * check. A proxy or another object is not a meter (TypeError).
 */
export class ExportWork {
  readonly #counts = counters();
  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be an ExportWork");
      return (meter as ExportWork).#counts;
    };
  }
  /** Calls that passed validation; of those, files returned and unavailable outcomes. */
  get exports() { return this.#counts.exports; }
  get available() { return this.#counts.available; }
  get unavailable() { return this.#counts.unavailable; }
  /** Selection appearances admitted, and their standalone octets added up (files §6's descriptive total). */
  get selections() { return this.#counts.selections; }
  get selectedOctets() { return this.#counts.selectedOctets; }
  /** Storage lookups, one per appearance, and distinct retained storage found by them. */
  get lookups() { return this.#counts.lookups; }
  get stored() { return this.#counts.stored; }
  /** Basis table entries visited, accepted issuers visited and response rows visited. */
  get entries() { return this.#counts.entries; }
  get issuers() { return this.#counts.issuers; }
  get rows() { return this.#counts.rows; }
  /** Distinct file members after merging equal bytes, and their standalone octets. */
  get members() { return this.#counts.members; }
  get memberOctets() { return this.#counts.memberOctets; }
  /** Byte comparisons while ordering and merging stored items, and the octets they examined. */
  get comparisons() { return this.#counts.comparisons; }
  get compared() { return this.#counts.compared; }
  /** File positions written, one per appearance. */
  get positions() { return this.#counts.positions; }
  /** Encoded file octets measured before any policy call or buffer. */
  get sizedOctets() { return this.#counts.sizedOctets; }
  /** Policy calls. */
  get decisions() { return this.#counts.decisions; }
  /** SHA-256 computations (one per member asked about, one per file returned) and the octets hashed. */
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** Member copies into a file buffer and the file octets written. */
  get copies() { return this.#counts.copies; }
  get writtenOctets() { return this.#counts.writtenOctets; }
  /** An independent snapshot of the counts. */
  toJSON() { return { ...this.#counts }; }
}

// ---------------------------------------------------------------------------------------------
// The export

/** What the policy learns about one distinct member. Frozen; digests are lowercase hex. */
export interface MemberDisclosure {
  /** The retained Replay digest of the record, 64 lowercase hex digits. */
  readonly replay: string;
  /** The member's zero-based position in the file. */
  readonly position: number;
  /** The number of distinct members in the file. */
  readonly count: number;
  /** The member's standalone octets, without its Bstr header. */
  readonly octets: number;
  /** SHA-256 of the member's standalone octets, 64 lowercase hex digits. */
  readonly digest: string;
}

export type DisclosurePolicy = (member: MemberDisclosure) => unknown;

export type ExportReplayResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly digest: Uint8Array; readonly positions: number[] }
  | { readonly ok: false; readonly reason: "unavailable" };

const UNAVAILABLE: ExportReplayResult = Object.freeze({ ok: false, reason: "unavailable" } as const);
const apply = Reflect.apply;

/** The 28 octets of [ "rhizomatic.file", 2, "preview.1", before the items array head. */
const PREFIX = new Uint8Array([0x84, 0x6f, ...new TextEncoder().encode("rhizomatic.file"), 0x02, 0x69, ...new TextEncoder().encode("preview.1")]);

/** Octets of a CBOR head with argument n (02 §1, shortest form). */
function headSize(n: number): number {
  return n < 24 ? 1 : n < 0x100 ? 2 : n < 0x1_0000 ? 3 : n < 0x1_0000_0000 ? 5 : 9;
}
function writeHead(out: Uint8Array, at: number, major: number, n: number): number {
  const m = major << 5;
  if (n < 24) {
    out[at] = m | n;
    return at + 1;
  }
  const width = headSize(n) - 1;
  out[at] = m | (width === 1 ? 24 : width === 2 ? 25 : width === 4 ? 26 : 27);
  let v = BigInt(n);
  for (let i = width; i >= 1; i -= 1) {
    out[at + i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return at + 1 + width;
}

/** Unsigned octet order, a proper prefix first, with the octets examined (the inspected prefix). */
function compare(a: Uint8Array, b: Uint8Array): [order: number, examined: number] {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  if (i < n) return [a[i]! - b[i]!, i + 1];
  return [a.length - b.length, i];
}

const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

/**
 * The export (see ../export.ts). Validation in order: meter, limits, record, policy. Then a null
 * record or an absent policy is unavailable with no member visited. Otherwise: walk and admit every
 * appearance, grouping by retained storage; order the stored items by their bytes; merge equal
 * neighbours into members; carry each member position back to every appearance; size the file; ask
 * the policy once per member in file order; then write and hash the file once.
 */
export function exportReplayWith(record: unknown, policy: unknown, meter: unknown, limits: unknown): ExportReplayResult {
  const c = countsOf(meter);
  const lim = limits === undefined ? EXPORT_LIMITS : loweredExport(limits);
  const parts = record === null ? null : recordBorrowed(exportKey, record);
  if (policy !== undefined && policy !== null && typeof policy !== "function") throw new TypeError("a policy is a function, null or undefined");
  c.exports++;
  if (parts === null || policy === undefined || policy === null) {
    c.unavailable++;
    return UNAVAILABLE;
  }
  const ask = policy as DisclosurePolicy;

  // 1. Selections, in walk order. Each appearance is counted before it is admitted, then grouped by
  // the identity of its retained storage: one Map lookup each, O(s) in all.
  const groups = new Map<Uint8Array, number>();
  const stored: Uint8Array[] = [];
  const appearances: number[] = [];
  const admit = (bytes: Uint8Array): void => {
    if (appearances.length >= lim.selections) throw new ExecutionLimit(`an export exceeds ${lim.selections} selections`);
    c.selections++;
    c.selectedOctets += bytes.length;
    c.lookups++;
    let g = groups.get(bytes);
    if (g === undefined) {
      g = stored.length;
      stored.push(bytes);
      groups.set(bytes, g);
      c.stored++;
    }
    appearances.push(g);
  };

  // The four items: Replay, evaluation, Basis, root invocation.
  const replay = replayItemBorrowed(exportKey, parts.replay);
  const root = rootBorrowed(exportKey, parts.root);
  admit(replay.bytes);
  admit(replayItemBorrowed(exportKey, parts.evaluation).bytes);
  admit(basisBorrowed(exportKey, parts.basis));
  admit(root.bytes);
  // Every standalone program of the closure in first-visit order, idle imports included; then the
  // body of every selected publication in link order, once per link even when links share a body.
  const selection = selectionBorrowed(exportKey, root.selection);
  for (const program of graphProgramBytes(exportKey, selection.graph)) admit(program);
  for (const body of selection.bodies) admit(body);
  // Each table entry once, in Basis table order: for each accepted issuer in Key order its
  // observation (silence included), then its receipt when present; then, for an entry with a strict
  // use, the supporting body of each row in typed order. A probe-only entry gives coverage alone.
  for (const { demand } of parts.entries) {
    c.entries++;
    for (const i of coverageBodies(exportKey, demand.coverage)) {
      c.issuers++;
      admit(i.observation.bytes);
      if (i.receipt !== null) admit(i.receipt.bytes);
    }
    if (demand.mode === "strict") {
      const r = responseBodies(exportKey, demand.response);
      for (const row of r.rows) {
        c.rows++;
        admit(r.bodies[row.body]!.bytes);
      }
    }
  }

  // 2. Order the d stored items by their bytes (16 §1): a stable bottom-up merge sort, charging the
  // examined prefix of each comparison, then one adjacent comparison to merge equal copies held in
  // different storage. A digest never decides equality.
  const d = stored.length;
  const charge = (examined: number) => {
    c.comparisons++;
    c.compared += examined;
  };
  let order = new Int32Array(d);
  let spare = new Int32Array(d);
  for (let i = 0; i < d; i += 1) order[i] = i;
  for (let width = 1; width < d; width *= 2) {
    for (let lo = 0; lo < d; lo += 2 * width) {
      const mid = Math.min(lo + width, d);
      const hi = Math.min(lo + 2 * width, d);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        const [s, examined] = compare(stored[order[i]!]!, stored[order[j]!]!);
        charge(examined);
        spare[k++] = s <= 0 ? order[i++]! : order[j++]!;
      }
      while (i < mid) spare[k++] = order[i++]!;
      while (j < hi) spare[k++] = order[j++]!;
    }
    [order, spare] = [spare, order];
  }
  const memberOf = new Int32Array(d);
  const members: Uint8Array[] = [];
  for (let k = 0; k < d; k += 1) {
    const g = order[k]!;
    let same = false;
    if (k > 0) {
      const [s, examined] = compare(stored[order[k - 1]!]!, stored[g]!);
      charge(examined);
      same = s === 0;
    }
    if (!same) {
      members.push(stored[g]!);
      c.members++;
      c.memberOctets += stored[g]!.length;
    }
    memberOf[g] = members.length - 1;
  }

  // 3. Carry each member position back to every appearance.
  const positions = new Array<number>(appearances.length);
  for (let i = 0; i < appearances.length; i += 1) {
    positions[i] = memberOf[appearances[i]!]!;
    c.positions++;
  }

  // 4. Size the complete file, framing included, before any policy call or buffer.
  let total = PREFIX.length + headSize(members.length);
  if (total > lim.octets) {
    c.sizedOctets += total;
    throw new ExecutionLimit(`an export exceeds ${lim.octets} octets`);
  }
  for (const m of members) {
    total += headSize(m.length) + m.length;
    if (total > lim.octets) {
      c.sizedOctets += total;
      throw new ExecutionLimit(`an export exceeds ${lim.octets} octets`);
    }
  }
  c.sizedOctets += total;

  // 5. One local decision per distinct member, in file order, each hashed just before it is asked.
  // Only literal true grants. The first other answer stops with unavailable; an exception propagates.
  const association = hexOf(replay.digest);
  for (let p = 0; p < members.length; p += 1) {
    const m = members[p]!;
    c.hashes++;
    c.hashedOctets += m.length;
    const metadata: MemberDisclosure = Object.freeze({ replay: association, position: p, count: members.length, octets: m.length, digest: hexOf(sha256(m)) });
    c.decisions++;
    if (apply(ask, undefined, [metadata]) !== true) {
      c.unavailable++;
      return UNAVAILABLE;
    }
  }

  // 6. Write once into a fresh buffer of the sized length, then hash the whole file once.
  const out = new Uint8Array(total);
  out.set(PREFIX, 0);
  let at = writeHead(out, PREFIX.length, 4, members.length);
  for (const m of members) {
    at = writeHead(out, at, 2, m.length);
    out.set(m, at);
    at += m.length;
    c.copies++;
  }
  if (at !== total) throw new Error("an export wrote other than its sized length");
  c.writtenOctets += total;
  c.hashes++;
  c.hashedOctets += total;
  const digest = sha256(out);
  c.available++;
  return Object.freeze({ ok: true, bytes: out, digest, positions });
}
