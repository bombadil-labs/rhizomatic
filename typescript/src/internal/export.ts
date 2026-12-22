// Exact Replay file export: spec/alg2/16-files.md §§1, 4 and 5.

import { sha256 } from "../assertion.ts";
import { ExecutionLimit } from "../restricted.ts";
import { basisBorrowed } from "./basis.ts";
import { coverageBodies, responseBodies } from "./decisions.ts";
import { graphProgramBytes } from "./program.ts";
import { selectionBorrowed } from "./publication.ts";
import { replayItemBorrowed } from "./replay.ts";
import { recordBorrowed } from "./retain.ts";
import { rootBorrowed } from "./root.ts";
import { envelope, headSize, ItemWriter, stringSize } from "./wire.ts";
import { compareOctets, hexOf, orderOctets } from "./octets.ts";
import { lowerLimits } from "./host.ts";

export interface ExportLimits {
  readonly selections: number;
  readonly octets: number;
}
export const EXPORT_LIMITS: ExportLimits = Object.freeze({ selections: 65_536, octets: 67_108_864 });

/** Each limit a nonnegative integer no greater than its default, both supplied. Otherwise TypeError. */
export function loweredExport(limits: unknown): ExportLimits {
  return lowerLimits(EXPORT_LIMITS, limits, "a limit");
}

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
const PREFIX = envelope(4, "rhizomatic.file");

export function exportReplayWith(record: unknown, policy: unknown, limits: unknown): ExportReplayResult {
  const lim = limits === undefined ? EXPORT_LIMITS : loweredExport(limits);
  const parts = record === null ? null : recordBorrowed(record);
  if (policy !== undefined && policy !== null && typeof policy !== "function") throw new TypeError("a policy is a function, null or undefined");
  if (parts === null || policy === undefined || policy === null) return UNAVAILABLE;
  const ask = policy as DisclosurePolicy;

  // 1. Selections, in walk order. Each appearance is checked against the ceiling, then grouped by
  // the identity of its retained storage: one Map lookup each, O(s) in all.
  const groups = new Map<Uint8Array, number>();
  const stored: Uint8Array[] = [];
  const appearances: number[] = [];
  const admit = (bytes: Uint8Array): void => {
    if (appearances.length >= lim.selections) throw new ExecutionLimit(`an export exceeds ${lim.selections} selections`);
    let g = groups.get(bytes);
    if (g === undefined) {
      g = stored.length;
      stored.push(bytes);
      groups.set(bytes, g);
    }
    appearances.push(g);
  };

  // The four items: Replay, evaluation, Basis, root invocation.
  const replay = replayItemBorrowed(parts.replay);
  const root = rootBorrowed(parts.root);
  admit(replay.bytes);
  admit(replayItemBorrowed(parts.evaluation).bytes);
  admit(basisBorrowed(parts.basis));
  admit(root.bytes);
  // Every standalone program of the closure in first-visit order, idle imports included; then the
  // body of every selected publication in link order, once per link even when links share a body.
  const selection = selectionBorrowed(root.selection);
  for (const program of graphProgramBytes(selection.graph)) admit(program);
  for (const body of selection.bodies) admit(body);
  // Each table entry once, in Basis table order: for each accepted issuer in Key order its
  // observation (silence included), then its receipt when present; then, for an entry with a strict
  // use, the supporting body of each row in typed order. A probe-only entry gives coverage alone.
  for (const { demand } of parts.entries) {
    for (const i of coverageBodies(demand.coverage)) {
      admit(i.observation.bytes);
      if (i.receipt !== null) admit(i.receipt.bytes);
    }
    if (demand.mode === "strict") {
      const r = responseBodies(demand.response);
      for (const row of r.rows) admit(r.bodies[row.body]!.bytes);
    }
  }

  // 2. Order the d stored items by their bytes (16 §1): a stable bottom-up merge sort,
  // then one adjacent comparison to merge equal copies held in different storage. A digest never decides equality.
  const d = stored.length;
  const order = orderOctets(stored);
  const memberOf = new Int32Array(d);
  const members: Uint8Array[] = [];
  for (let k = 0; k < d; k += 1) {
    const g = order[k]!;
    const same = k > 0 && compareOctets(stored[order[k - 1]!]!, stored[g]!) === 0;
    if (!same) members.push(stored[g]!);
    memberOf[g] = members.length - 1;
  }

  // 3. Carry each member position back to every appearance.
  const positions = new Array<number>(appearances.length);
  for (let i = 0; i < appearances.length; i += 1) positions[i] = memberOf[appearances[i]!]!;

  // 4. Size the complete file, framing included, before any policy call or buffer.
  let total = PREFIX.length + headSize(members.length);
  if (total > lim.octets) throw new ExecutionLimit(`an export exceeds ${lim.octets} octets`);
  for (const m of members) {
    total += stringSize(m.length);
    if (total > lim.octets) throw new ExecutionLimit(`an export exceeds ${lim.octets} octets`);
  }

  // 5. One local decision per distinct member, in file order, each hashed just before it is asked.
  // Only literal true grants. The first other answer stops with unavailable; an exception propagates.
  const association = hexOf(replay.digest);
  for (let p = 0; p < members.length; p += 1) {
    const m = members[p]!;
    const metadata: MemberDisclosure = Object.freeze({ replay: association, position: p, count: members.length, octets: m.length, digest: hexOf(sha256(m)) });
    if (apply(ask, undefined, [metadata]) !== true) return UNAVAILABLE;
  }

  // 6. Write once into a fresh buffer of the sized length, then hash the whole file once.
  const writer = new ItemWriter(new Uint8Array(total));
  const out = writer.bytes;
  writer.raw(PREFIX);
  writer.head(4, members.length);
  for (const m of members) writer.bstr(m);
  if (writer.at !== total) throw new Error("an export wrote other than its sized length");
  const digest = sha256(out);
  return Object.freeze({ ok: true, bytes: out, digest, positions });
}
