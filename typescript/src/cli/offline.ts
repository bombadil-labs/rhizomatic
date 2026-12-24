// Pure offline file-index, Replay resolution, Basis tracing and formatting helpers (no fs or sqlite).

import { createHash } from "node:crypto";
import { type StrictAnswer } from "../coverage.ts";
import { inspectFile, type MemberOutcome } from "../file.ts";
import { ExecutionLimit, Unimplemented } from "../limits.ts";
import { graphProgram, programInstruction, programOutput, type InvocationIdentity, type OperandLink, type ProgramGraph, type ProgramPlan } from "../program.ts";
import { basisRequest, calculateBasis, checkBasisInputs, evaluationInvocation, inputsInstance, replayBasis, replayEvaluation, type BasisCalculation, type BasisItem, type ReplayItem } from "../replay.ts";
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

export const rowsOf = (v: Value): readonly ValueInput[] => inspectValue(v).value as readonly ValueInput[];
export const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Lossless JSON rendering guided strictly by ValueType: numbers/times/positions as strings, records as objects, lists/sets/tuples as arrays, hex for octets. */
export function formatTyped(ty: ValueType, val: ValueInput): unknown {
  if (ty.kind === "record") { const fs = val as readonly (readonly [string, ValueInput])[]; return Object.fromEntries(ty.fields.map(([n, t], i) => [n, formatTyped(t, fs[i]![1])])); }
  if (ty.kind === "set" || ty.kind === "list") return (val as readonly ValueInput[]).map((x) => formatTyped(ty.of, x));
  if (ty.kind === "tuple") return (val as readonly ValueInput[]).map((x, i) => formatTyped(ty.items[i]!, x));
  if (ty.kind === "option") { const o = val as { kind: "none" } | { kind: "some"; value: ValueInput }; return o.kind === "none" ? null : formatTyped(ty.of, o.value); }
  const o = val as { kind: string } & Record<string, unknown>;
  if (o.kind === "bool" || o.kind === "text") return o.value;
  if (o.kind === "number") { const n = o.numerator as bigint, d = o.denominator as bigint; return d === 1n ? n.toString() : `${n}/${d}`; }
  if (o.kind === "time") return (o.microseconds as bigint).toString();
  if (o.kind === "ref" || o.kind === "key" || o.kind === "entity") return hexOf((o.address ?? o.key ?? o.name) as Uint8Array);
  if (o.kind === "bytes") return { media: o.media, contents: hexOf(o.contents as Uint8Array) };
  if (o.kind === "external") return { scheme: o.scheme, locator: o.locator, version: o.version };
  if (o.kind === "occurrence") return { address: hexOf(o.address as Uint8Array), position: (o.position as bigint).toString() };
  return o;
}
export const formatValue = (v: Value): unknown => { const i = inspectValue(v); return formatTyped(i.type, i.value); };

/** Checks Basis inputs against its program graph and runs conditional Basis calculation. */
export function calculateExport(basis: BasisItem, graph: ProgramGraph): BasisCalculation {
  const inputs = checkBasisInputs(basis, graph);
  if (!inputs.ok) throw new Error("Basis inputs do not match program closure");
  const calculated = calculateBasis(inputs.inputs);
  if (!calculated.ok) throw new Error("Basis calculation failed");
  return calculated.calculation;
}

/** Traces one output row backward through BasisCalculation to its reads, contributors and assertion Refs. */
export function traceOutputRow(calc: BasisCalculation, graph: ProgramGraph, basis: BasisItem, outputOrdinal: number, rowIndex: number) {
  const rootPlan = graphProgram(graph, 0), planFor = new Map<number, ProgramPlan>([[0, rootPlan]]);
  const readsMap = new Map<string, { instruction: number; component: string; index: string; entry: number; contributors: { use: number; row: number; ref: string | null }[] }>();
  const refs = new Set<string>(), seen = new Set<string>();
  const recUse = (ins: number, useIdx: number, localRow: number) => {
    const u = calc.uses[useIdx]!, q = calc.entries[u.entry]!.question, br = basisRequest(basis, u.entry);
    const list = br.response.form === "rows" ? rowRefs(br.response.rows) : [];
    const ref = localRow < list.length ? (refs.add(hexOf(list[localRow]!)), hexOf(list[localRow]!)) : null;
    const key = `${ins}:${u.entry}`, rec = readsMap.get(key) ?? (readsMap.set(key, { instruction: ins, component: q.name, index: q.index, entry: u.entry, contributors: [] }), readsMap.get(key)!);
    if (!rec.contributors.some((c) => c.use === useIdx && c.row === localRow)) rec.contributors.push({ use: useIdx, row: localRow, ref });
  };
  const traceLink = (inst: number, link: OperandLink, row: number) => {
    if (link.kind !== "instruction") return;
    const pi = programInstruction(planFor.get(inst)!, link.instruction);
    traceIns(inst, link.instruction, link.label === null ? 0 : Math.max(0, (pi.call?.labels ?? pi.correct?.labels ?? []).indexOf(link.label)), row);
  };
  const traceIns = (inst: number, ins: number, port: number, row: number) => {
    const key = `${inst}:${ins}:${port}:${row}`;
    if (seen.has(key)) return;
    seen.add(key);
    const ci = calc.instances[inst]!.instructions[ins]!;
    if (!ci.executed) return;
    const ops = programInstruction(planFor.get(inst)!, ins).operands;
    switch (ci.operation) {
      case "read": for (const c of calc.reads[ci.read]!.rows[row]!.contributors) recUse(ins, c.use, c.row); return;
      case "discover": for (const c of calc.discoveries[ci.discovery]!.rows[row]!.contributors) recUse(ins, c.use, c.row); return;
      case "probe": recUse(ins, calc.probes[ci.probe]!.reports[row]!.use, 0); return;
      case "where": { const l = ci.run.links(); if (l.kind === "where") traceLink(inst, ops[0]!, l.kept[row]!); return; }
      case "project": { const l = ci.run.links(); if (l.kind === "project") for (const r of l.contributors[row]!) traceLink(inst, ops[0]!, r); return; }
      case "expand": traceLink(inst, ops[0]!, ci.run.expansionSource(row)[0]); return;
      case "union": for (const [s, p] of ci.run.unionSources(row)) traceLink(inst, ops[s === "left" ? 0 : 1]!, p); return;
      case "match": { const l = ci.run.links(); if (l.kind === "match") { const left = l.kept[row]!, g = l.groups[left]; traceLink(inst, ops[0]!, left); if (g != null) for (const r of ci.run.group(g)) traceLink(inst, ops[1]!, r); } return; }
      case "join": { const [l, r] = ci.run.pairSources(row); traceLink(inst, ops[0]!, l); traceLink(inst, ops[1]!, r); return; }
      case "attach": { const [l, r] = ci.run.attachmentSources(row); traceLink(inst, ops[0]!, l); if (r !== null) traceLink(inst, ops[1]!, r); return; }
      case "summarize": traceLink(inst, ops[0]!, ci.run.request(row)); for (const r of ci.run.group(row)) traceLink(inst, ops[1]!, r); return;
      case "walk": { const w = ci.run.walkSources(row); if (w.seed !== null) traceLink(inst, ops[0]!, w.seed); for (const e of w.edges) traceLink(inst, ops[1]!, e); return; }
      case "correct": {
        const corr = calc.corrections[ci.correction]!;
        const targetRef = port === 0 ? (fieldOf(rowsOf(corr.ports[0]!)[row]!, "ref") as { readonly address: Uint8Array }).address : port === 1 ? corr.causes[row]!.target : null;
        for (const p of port === 2 ? [corr.pairs[corr.decisions[row]!]!] : corr.pairs.filter((x) => targetRef === null || sameBytes(x.target, targetRef))) {
          for (const m of p.members) for (const c of m.contributors) recUse(ins, c.use, c.row);
          for (const er of p.reads) if (er !== null) for (const r of corr.endpointReads[er]!.rows) for (const c of r.contributors) recUse(ins, c.use, c.row);
        }
        const seeds = rowsOf(corr.seeds);
        for (let i = 0; i < seeds.length; i += 1) if (targetRef === null || sameBytes((fieldOf(seeds[i]!, "ref") as { readonly address: Uint8Array }).address, targetRef)) traceLink(inst, corr.operands[0]!, i);
        return;
      }
      case "call": { const c = ci.child, p = graphProgram(graph, inputsInstance(calc.inputs, c).body); planFor.set(c, p); traceLink(c, programOutput(p, calc.instances[c]!.results[port]!.output).operand, row); return; }
      case "values": return;
    }
  };
  traceLink(0, programOutput(rootPlan, outputOrdinal).operand, rowIndex);
  return { reads: [...readsMap.values()], refs: [...refs].sort() };
}
