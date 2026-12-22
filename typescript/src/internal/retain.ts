// Retaining one authorized success as an evaluation and Replay: spec/alg2/15-replay.md §§1–3.

import type { DemandEntry } from "../demands.ts";
import { prefixRevision, type ColumnPrefix } from "../request.ts";
import { ExecutionLimit, Writer } from "../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS, type Value } from "../value.ts";
import { MAX_AGGREGATE_NODES, sizeSegments, type Segment } from "./value/bytes.ts";
import { basisDigest, type BasisItem } from "./basis.ts";
import { coverageAuthorities } from "./decisions.ts";
import type { BasisLinks, Prepared } from "./produce.ts";
import { decodeReplayWith, loweredReplay, replayItemDigest, type ReplayItem, type ReplayLimits } from "./replay.ts";
import type { RootBinding } from "./root.ts";
import { envelope } from "./wire.ts";
import { compareOctets, orderOctets } from "./octets.ts";
import { position } from "./host.ts";

export type RetainLimits = ReplayLimits;
/** Default is read at call time to tolerate circular load order with ./replay.ts. */
export function loweredRetain(limits: unknown): RetainLimits {
  return loweredReplay(limits);
}

export type ProofRole = "observation" | "receipt";

interface RecordState {
  readonly root: RootBinding;
  readonly basis: BasisItem;
  readonly links: BasisLinks;
  readonly evaluation: ReplayItem;
  readonly replay: ReplayItem;
  readonly entries: readonly { readonly entry: number; readonly demand: DemandEntry }[];
  /** The first global issuer of each request position, n + 1 values. */
  readonly issuerStart: Int32Array;
  /** The request position of each global issuer. */
  readonly issuerRequest: Int32Array;
  /** The first occurrence of each global issuer, G + 1 values, and its observation proof count. */
  readonly occurrenceStart: Int32Array;
  readonly observed: Int32Array;
  /** The global issuer and the authentication position of each occurrence. */
  readonly occurrenceIssuer: Int32Array;
  readonly occurrenceProof: Int32Array;
  /** The first slot in byProof of each authentication, A + 1 values, and the occurrences grouped by it. */
  readonly proofStart: Int32Array;
  readonly byProof: Int32Array;
}

const sealedRecord = Symbol("replay record");
let constructRecord: (state: RecordState) => ReplayRecord;
let openRecord: (x: unknown) => RecordState | null;

export class ReplayRecord {
  readonly #state: RecordState;
  private constructor(token: typeof sealedRecord, state: RecordState) {
    if (token !== sealedRecord) throw new TypeError("only a retained Replay issues a record");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructRecord = (state) => new ReplayRecord(sealedRecord, state);
    openRecord = (x) => (typeof x === "object" && x !== null && #state in x ? (x as ReplayRecord).#state : null);
  }
}

function recordOf(x: unknown): RecordState {
  const s = openRecord(x);
  if (s === null) throw new TypeError("expected a ReplayRecord");
  return s;
}

export function recordBorrowed(x: unknown): {
  readonly root: RootBinding; readonly basis: BasisItem; readonly evaluation: ReplayItem; readonly replay: ReplayItem;
  readonly entries: readonly { readonly entry: number; readonly demand: DemandEntry }[];
} {
  const s = recordOf(x);
  return { root: s.root, basis: s.basis, evaluation: s.evaluation, replay: s.replay, entries: s.entries };
}

export function isReplayRecord(x: unknown): x is ReplayRecord { return openRecord(x) !== null; }
export function replayRecordRoot(x: ReplayRecord): RootBinding { return recordOf(x).root; }
export function replayRecordBasis(x: ReplayRecord): BasisItem { return recordOf(x).basis; }
export function replayRecordLinks(x: ReplayRecord): BasisLinks { return recordOf(x).links; }
export function replayRecordEvaluation(x: ReplayRecord): ReplayItem { return recordOf(x).evaluation; }
export function replayRecordReplay(x: ReplayRecord): ReplayItem { return recordOf(x).replay; }

export function replayRecordEntry(x: ReplayRecord, p: number): { readonly entry: number; readonly demand: DemandEntry } {
  const s = recordOf(x);
  const e = s.entries[position(p, s.entries.length, "record")]!;
  const d = e.demand;
  if (d.mode !== "strict") return { entry: e.entry, demand: { mode: d.mode, request: d.request, coverage: d.coverage } };
  return { entry: e.entry, demand: { mode: d.mode, request: d.request, coverage: d.coverage, response: d.response } };
}

export function replayRecordProof(x: ReplayRecord, p: number, i: number, role: ProofRole, k: number): number {
  const s = recordOf(x);
  if (role !== "observation" && role !== "receipt") throw new TypeError("a role is \"observation\" or \"receipt\"");
  const q = position(p, s.entries.length, "record");
  const first = s.issuerStart[q]!;
  const g = first + position(i, s.issuerStart[q + 1]! - first, "record");
  const start = s.occurrenceStart[g]!;
  const observed = s.observed[g]!;
  const o = role === "observation" ? start + position(k, observed, "record") : start + observed + position(k, s.occurrenceStart[g + 1]! - start - observed, "record");
  return s.occurrenceProof[o]!;
}

/** The number of occurrences of authentication a. */
export function replayRecordOccurrenceCount(x: ReplayRecord, a: number): number {
  const s = recordOf(x);
  const b = position(a, s.proofStart.length - 1, "record");
  return s.proofStart[b + 1]! - s.proofStart[b]!;
}

export function replayRecordOccurrences(x: ReplayRecord, a: number): {
  readonly request: number; readonly issuer: number; readonly role: ProofRole; readonly proof: number;
}[] {
  const s = recordOf(x);
  const b = position(a, s.proofStart.length - 1, "record");
  const out: { readonly request: number; readonly issuer: number; readonly role: ProofRole; readonly proof: number }[] = [];
  for (let j = s.proofStart[b]!; j < s.proofStart[b + 1]!; j += 1) {
    const o = s.byProof[j]!;
    const g = s.occurrenceIssuer[o]!;
    const q = s.issuerRequest[g]!;
    const at = o - s.occurrenceStart[g]!;
    const observed = s.observed[g]!;
    out.push(at < observed
      ? { request: q, issuer: g - s.issuerStart[q]!, role: "observation", proof: at }
      : { request: q, issuer: g - s.issuerStart[q]!, role: "receipt", proof: at - observed });
  }
  return out;
}

/** What the evaluation and the record keep of one successful run, selected by the driver. */
export interface ReplayParts {
  readonly root: RootBinding;
  /** The root invocation digest, 32 octets. */
  readonly invocation: Uint8Array;
  /** Every table column, its name and checked prefix; positions below index it. */
  readonly columns: readonly { readonly name: string; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions. */
  readonly slots: readonly (readonly number[])[];
  /** Every changed binding of the root, idle ones included. */
  readonly changed: readonly { readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[] }[];
  /** The caller's context, a checked named record. */
  readonly context: Value;
  /** The Basis entries in table order, the strict use of each run entry, the Basis and its links. */
  readonly order: readonly Prepared[];
  readonly entry: (e: number) => { readonly column: number; readonly demand: DemandEntry };
  readonly basis: BasisItem;
  readonly links: BasisLinks;
}

const utf8 = new TextEncoder();
const PROOF_OCTETS = 167;
/** The array heads, domains, generation and profile of the two items. */
const EVALUATION_ENVELOPE = envelope(8, "rhizomatic.evaluation");
const REPLAY_ENVELOPE = envelope(5, "rhizomatic.replay");
const REPLAY_OCTETS = REPLAY_ENVELOPE.length + 2 * 34;

/** Distinct bound columns in first-appearance order: root slot members, then narrowing columns of changed slots (idle sites included). */
export function boundColumns(
  width: number, slots: readonly (readonly number[])[],
  changed: readonly { readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[] }[],
): number[] {
  const bound = new Uint8Array(width);
  const used: number[] = [];
  const bind = (j: number) => {
    if (bound[j] === 1) return;
    bound[j] = 1;
    used.push(j);
  };
  for (const slot of slots) for (const j of slot) bind(j);
  for (const r of changed) for (const [, j, narrowed] of r.retained) if (narrowed) bind(j);
  return used;
}

export function orderNames(
  columns: readonly { readonly name: string }[], used: readonly number[],
): { readonly names: readonly Uint8Array[]; readonly order: Int32Array } {
  const names = used.map((j) => utf8.encode(columns[j]!.name));
  const order = orderOctets(names);
  for (let i = 1; i < order.length; i += 1) {
    // Table names are distinct; one name, one column.
    if (compareOctets(names[order[i - 1]!]!, names[order[i]!]!) === 0) throw new Error("two bound columns share one name");
  }
  return { names, order };
}

export function assembleReplay(parts: ReplayParts, limits: RetainLimits): ReplayRecord {
  // Revisions: one per distinct bound name, from the root slots and every changed list.
  const used = boundColumns(parts.columns.length, parts.slots, parts.changed);
  if (used.length > limits.revisions) throw new ExecutionLimit(`an evaluation exceeds ${limits.revisions} revisions`);
  const { names, order: byName } = orderNames(parts.columns, used);
  const revisions: { readonly name: Uint8Array; readonly revision: Uint8Array }[] = [];
  for (let i = 0; i < byName.length; i += 1) {
    const revision = prefixRevision(parts.columns[used[byName[i]!]!]!.prefix);
    revisions.push({ name: names[byName[i]!]!, revision });
  }

  // Requests in table order, each with every accepted issuer of its decided coverage.
  const n = parts.order.length;
  if (n > limits.requests) throw new ExecutionLimit(`an evaluation exceeds ${limits.requests} requests`);
  const entries: { readonly entry: number; readonly demand: DemandEntry }[] = [];
  const authorities: ReturnType<typeof coverageAuthorities>[] = [];
  const issuerStart = new Int32Array(n + 1);
  let total = 0;
  for (let p = 0; p < n; p += 1) {
    const e = parts.order[p]!.entry;
    const { demand } = parts.entry(e);
    const list = coverageAuthorities(demand.coverage);
    if (list.length > limits.authorities) throw new ExecutionLimit(`an evaluation request exceeds ${limits.authorities} authorities`);
    if (list.length > limits.authorityAppearances - total) throw new ExecutionLimit(`an evaluation exceeds ${limits.authorityAppearances} authority appearances`);
    total += list.length;
    issuerStart[p + 1] = issuerStart[p]! + list.length;
    entries.push(Object.freeze({ entry: e, demand }));
    authorities.push(list);
  }

  // Every accepted proof occurrence in request, issuer, role and proof order, observation first.
  const issuerRequest = new Int32Array(total);
  const occurrenceStart = new Int32Array(total + 1);
  const observed = new Int32Array(total);
  const proofs: Uint8Array[] = [];
  const occurrenceIssuerList: number[] = [];
  let g = 0;
  for (let p = 0; p < n; p += 1) {
    for (const a of authorities[p]!) {
      issuerRequest[g] = p;
      occurrenceStart[g] = proofs.length;
      observed[g] = a.observationProofs.length;
      for (const proof of a.observationProofs) {
        proofs.push(proof);
        occurrenceIssuerList.push(g);
      }
      for (const proof of a.receiptProofs ?? []) {
        proofs.push(proof);
        occurrenceIssuerList.push(g);
      }
      g += 1;
    }
  }
  occurrenceStart[total] = proofs.length;
  for (const proof of proofs) if (proof.length !== PROOF_OCTETS) throw new Error("an accepted author proof has 167 octets");
  const byProof = orderOctets(proofs);
  // Adjacent equality on all 167 octets: equal proofs share one authentication.
  const occurrenceProof = new Int32Array(proofs.length);
  const starts: number[] = [];
  const distinct: Uint8Array[] = [];
  for (let j = 0; j < byProof.length; j += 1) {
    const o = byProof[j]!;
    const same = j > 0 && compareOctets(proofs[byProof[j - 1]!]!, proofs[o]!) === 0;
    if (!same) {
      starts.push(j);
      distinct.push(proofs[o]!);
    }
    occurrenceProof[o] = distinct.length - 1;
  }
  if (distinct.length > limits.authentications) throw new ExecutionLimit(`an evaluation exceeds ${limits.authentications} authentications`);
  starts.push(byProof.length);

  // The evaluation, in order: raw octets and typed pieces.
  const segments: Segment[] = [];
  let w = new Writer();
  const flush = () => {
    const bytes = w.finish();
    if (bytes.length > 0) segments.push(bytes);
    w = new Writer();
  };
  const append = (b: Segment) => {
    flush();
    segments.push(b);
  };

  append(EVALUATION_ENVELOPE);
  w.stableBstr(parts.invocation);
  w.head(4, revisions.length);
  for (const r of revisions) {
    w.head(4, 2).head(3, r.name.length);
    append(r.name);
    w.stableBstr(r.revision);
  }
  append({ pair: parts.context, aggregate: 0 });
  w.head(4, n);
  for (let p = 0; p < n; p += 1) {
    const q = parts.order[p]!;
    w.head(4, 5).head(3, q.name.length);
    append(q.name);
    w.head(3, q.index.length);
    append(q.index);
    append({ pair: q.key, aggregate: 1 });
    w.simple(entries[p]!.demand.mode === "strict" ? 0xf5 : 0xf4);
    const list = authorities[p]!;
    w.head(4, list.length);
    for (const a of list) w.head(4, 3).stableBstr(a.issuer).stableBstr(a.observer).stableBstr(a.observation);
  }
  w.head(4, distinct.length);
  for (const proof of distinct) {
    w.head(2, proof.length);
    append(proof);
  }
  flush();

  const sized = sizeSegments(segments, {
    octets: limits.octets, levels: MAX_TYPE_LEVELS, pairNodes: MAX_NODES, aggregates: [MAX_AGGREGATE_NODES, limits.keyNodes],
  }, "evaluation");
  const bytes = sized.write();
  const evaluation = decodeReplayWith("evaluation", bytes, undefined, limits);
  if (!evaluation.ok) throw new Error(`an assembled evaluation gave ${evaluation.reason}`);

  // The Replay: the evaluation digest, then the Basis digest.
  if (REPLAY_OCTETS > limits.octets) throw new ExecutionLimit(`a Replay exceeds ${limits.octets} octets`);
  const replayBytes = new Uint8Array(REPLAY_OCTETS);
  replayBytes.set(REPLAY_ENVELOPE, 0);
  let at = REPLAY_ENVELOPE.length;
  for (const digest of [replayItemDigest(evaluation.item), basisDigest(parts.basis)]) {
    if (digest.length !== 32) throw new Error("a digest has 32 octets");
    replayBytes[at] = 0x58;
    replayBytes[at + 1] = 32;
    replayBytes.set(digest, at + 2);
    at += 34;
  }
  const replay = decodeReplayWith("replay", replayBytes, undefined, limits);
  if (!replay.ok) throw new Error(`an assembled Replay gave ${replay.reason}`);

  // The links: each occurrence to its authentication, each authentication to its occurrences.
  const proofStart = Int32Array.from(starts);
  return constructRecord(Object.freeze({
    root: parts.root, basis: parts.basis, links: parts.links, evaluation: evaluation.item, replay: replay.item,
    entries: Object.freeze(entries), issuerStart, issuerRequest, occurrenceStart, observed,
    occurrenceIssuer: Int32Array.from(occurrenceIssuerList), occurrenceProof, proofStart, byProof,
  }));
}
