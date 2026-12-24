// Pure offline file-index, Replay resolution and support-comparison helpers (no fs or sqlite).

import { createHash } from "node:crypto";
import { type StrictAnswer } from "../coverage.ts";
import { inspectFile, type MemberOutcome } from "../file.ts";
import { ExecutionLimit, Unimplemented } from "../limits.ts";
import { type InvocationIdentity } from "../program.ts";
import { basisRequest, evaluationInvocation, replayBasis, replayEvaluation, type BasisItem, type ReplayItem } from "../replay.ts";
import { resultBytes, resultDigest, SUPPORT_CHANGES, supportChange, supportOutcome, type PortableResult, type SupportChange, type SupportReport } from "../result.ts";
import { encodeValue, inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "../value.ts";

export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
export const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(b).digest());
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && Buffer.compare(a, b) === 0;
export const short = (b: Uint8Array | string): string => `${typeof b === "string" ? b.slice(0, 8) : hexOf(b).slice(0, 8)}…`;
export const interruption = (e: unknown): { kind: "limit" | "deferred"; message: string } | null =>
  e instanceof ExecutionLimit ? { kind: "limit", message: e.message } : e instanceof Unimplemented ? { kind: "deferred", message: e.message } : null;
export const made = (type: ValueType, input: ValueInput): Value => { const r = makeValue(type, input); if (!r.ok) throw new Error("invalid value"); return r.value; };
export const fieldOf = (input: ValueInput, name: string): ValueInput => {
  const f = (input as readonly (readonly [string, ValueInput])[]).find(([n]) => n === name);
  if (f === undefined) throw new Error(`no field ${name}`);
  return f[1];
};
export interface IndexWork { deliveries: number; fileOctets: number; membersInspected: number; indexEntries: number; copiesCombined: number; buildComparisons: number }
export interface LookupCounts { digests: number; candidates: number }
export interface Location { readonly delivery: number; readonly position: number }
export interface Candidate { readonly bytes: Uint8Array; readonly outcome: MemberOutcome; readonly at: Location[] }
export interface Intake { readonly deliveries: readonly { readonly octets: number; readonly digest: Uint8Array; readonly members: number }[]; readonly distinct: number }
export interface Items { readonly replay: ReplayItem; readonly evaluation: ReplayItem; readonly basis: BasisItem; readonly invocation: InvocationIdentity }
export interface Change { readonly name: SupportChange; readonly rows: readonly ValueInput[] }

/** Members indexed by digest of original bytes; combines equal copies while retaining collisions. */
export class Index {
  readonly #map = new Map<string, Candidate[]>();
  readonly #address: (bytes: Uint8Array) => Uint8Array;
  readonly #work: IndexWork | undefined;
  constructor(address: (bytes: Uint8Array) => Uint8Array = sha256, work?: IndexWork) { this.#address = address; this.#work = work; }
  add(bytes: Uint8Array, outcome: MemberOutcome, at: Location): void {
    const key = hexOf(this.#address(bytes)), list = this.#map.get(key) ?? (this.#map.set(key, []), this.#map.get(key)!);
    for (const c of list) {
      if (this.#work !== undefined) this.#work.buildComparisons += 1;
      if (sameBytes(c.bytes, bytes)) { c.at.push(at); if (this.#work !== undefined) this.#work.copiesCombined += 1; return; }
    }
    list.push({ bytes, outcome, at: [at] });
    if (this.#work !== undefined) this.#work.indexEntries += 1;
  }
  lookup(digest: Uint8Array, counts?: LookupCounts): readonly Candidate[] {
    if (counts !== undefined) counts.digests += 1;
    const list = this.#map.get(hexOf(digest)) ?? [];
    if (counts !== undefined) counts.candidates += list.length;
    return list;
  }
  allOf<K extends MemberOutcome["kind"]>(kind: K): { readonly digest: Uint8Array; readonly outcome: Extract<MemberOutcome, { kind: K }> }[] {
    return [...this.#map.entries()].flatMap(([k, list]) =>
      list.filter((c) => c.outcome.kind === kind).map((c) => ({ digest: new Uint8Array(Buffer.from(k, "hex")), outcome: c.outcome as Extract<MemberOutcome, { kind: K }> })));
  }
}

export function indexDeliveries(
  deliveries: readonly Uint8Array[], work?: IndexWork, address: (bytes: Uint8Array) => Uint8Array = sha256,
): { readonly ok: true; readonly index: Index; readonly intake: Intake } | { readonly ok: false; readonly delivery: number; readonly reason: string } {
  const inspected = deliveries.map((d) => {
    if (work !== undefined) { work.deliveries += 1; work.fileOctets += d.length; }
    const r = inspectFile(d);
    if (r.ok && work !== undefined) work.membersInspected += r.members.length;
    return r;
  });
  const refused = inspected.findIndex((r) => !r.ok);
  if (refused >= 0) { const r = inspected[refused]!; return { ok: false, delivery: refused, reason: r.ok ? "" : r.reason }; }
  const index = new Index(address, work);
  const summary = inspected.map((r, k) => {
    if (!r.ok) throw new Error("unreachable");
    for (const m of r.members) index.add(m.bytes, m.outcome, { delivery: k, position: m.position });
    return { octets: deliveries[k]!.length, digest: r.digest, members: r.members.length };
  });
  return { ok: true, index, intake: { deliveries: summary, distinct: work?.indexEntries ?? 0 } };
}

export function resolveReplayItems(expected: Uint8Array, index: Index, counts?: LookupCounts): { readonly ok: true; readonly items: Items } | { readonly ok: false; readonly reason: string } {
  const one = <K extends MemberOutcome["kind"]>(digest: Uint8Array, kind: K): Extract<MemberOutcome, { kind: K }> | string => {
    const found = index.lookup(digest, counts);
    if (found.length !== 1) return found.length === 0 ? `the delivery lacks the ${kind} ${short(digest)}` : `two unequal members claim the ${kind} ${short(digest)}`;
    return found[0]!.outcome.kind === kind ? found[0]!.outcome as Extract<MemberOutcome, { kind: K }> : `the member at ${short(digest)} is not a ${kind}`;
  };
  const replay = one(expected, "replay"); if (typeof replay === "string") return { ok: false, reason: replay };
  const evaluation = one(replayEvaluation(replay.item), "evaluation"); if (typeof evaluation === "string") return { ok: false, reason: evaluation };
  const basis = one(replayBasis(replay.item), "basis"); if (typeof basis === "string") return { ok: false, reason: basis };
  const invocation = one(evaluationInvocation(evaluation.item), "invocation"); if (typeof invocation === "string") return { ok: false, reason: invocation };
  return { ok: true, items: { replay: replay.item, evaluation: evaluation.item, basis: basis.basis, invocation: invocation.identity } };
}

export const rowRefs = (rows: Value): Uint8Array[] =>
  (inspectValue(rows).value as readonly ValueInput[]).map((row) => (fieldOf(fieldOf(row, "value"), "ref") as { readonly address: Uint8Array }).address);

export function heldAt(basis: BasisItem, p: number, index: Index, counts?: LookupCounts): StrictAnswer {
  const e = basisRequest(basis, p);
  if (e.response.form !== "rows") return { response: null, candidates: [] };
  const distinct = new Map<string, Uint8Array>();
  for (const ref of rowRefs(e.response.rows)) distinct.set(hexOf(ref), ref);
  return { response: encodeValue(e.response.rows).bytes, candidates: [...distinct.values()].flatMap((ref) => index.lookup(ref, counts).map((x) => x.bytes)) };
}

export class Results {
  readonly #map = new Map<string, Uint8Array[]>();
  add(result: PortableResult): this {
    const key = hexOf(resultDigest(result)), bytes = resultBytes(result), list = this.#map.get(key) ?? [];
    if (!list.some((b) => sameBytes(b, bytes))) list.push(bytes);
    this.#map.set(key, list); return this;
  }
  lookup(digest: Uint8Array, work?: { lookups: number; views: number }): readonly Uint8Array[] {
    if (work !== undefined) work.lookups += 1;
    const list = this.#map.get(hexOf(digest)) ?? [];
    if (work !== undefined) work.views += list.length;
    return list;
  }
}

export const extractChanges = (report: SupportReport): Change[] =>
  supportOutcome(report) === "changes" ? SUPPORT_CHANGES.map((name) => ({ name, rows: inspectValue(supportChange(report, name)).value as readonly ValueInput[] })) : [];
