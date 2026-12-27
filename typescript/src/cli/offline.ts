// Pure offline file-index, Replay resolution, Basis tracing and formatting helpers (no fs or sqlite).

import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { type StrictAnswer } from "../coverage.ts";
import { inspectFile, type MemberOutcome } from "../file.ts";
import { ExecutionLimit, Unimplemented, type Limits } from "../limits.ts";
import { graphProgram, programImport, programInstruction, programOutput } from "../program.ts";
import { type CallFieldsView, type InvocationIdentity, type OperandLink, type ProgramGraph, type ProgramPlan } from "../program.ts";
import { basisField, basisFields, basisRequest, calculateBasis, checkBasisInputs, evaluationInvocation, inputsField, inputsInstance } from "../replay.ts";
import { replayBasis, replayEvaluation, type BasisCalculation, type BasisItem, type ReplayItem } from "../replay.ts";
import { encodeValue, inspectValue, makeValue, setSize, type Value, type ValueInput, type ValueType } from "../value.ts";

const CTRL = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;
const utf8Fatal = new TextDecoder("utf-8", { fatal: true });
const entityText = (bytes: Uint8Array): string | null => {
  if (bytes.length === 0 || !isUtf8(bytes)) return null;
  const s = utf8Fatal.decode(bytes);
  return CTRL.test(s) ? null : s;
};
export function safeName(s: string): string {
  let out = "", n = 0;
  for (const ch of s) {
    if (n === 64) { out += "…"; break; }
    n += 1;
    out += ch === "\\" || ch === "\"" ? `\\${ch}` : CTRL.test(ch) ? `\\u${ch.codePointAt(0)!.toString(16).padStart(4, "0")}` : ch;
  }
  return `"${out}"`;
}

export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
export const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(b).digest());
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && Buffer.compare(a, b) === 0;
export const short = (b: Uint8Array | string): string => `${typeof b === "string" ? b.slice(0, 8) : hexOf(b).slice(0, 8)}…`;
export const interruption = (e: unknown): { kind: "limit" | "deferred"; message: string } | null =>
  e instanceof ExecutionLimit ? { kind: "limit", message: ExecutionLimit.format(e) }
    : e instanceof Unimplemented ? { kind: "deferred", message: e.message } : null;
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

/** Members indexed by digest of original bytes; combines equal copies while retaining collisions. */
export class Index {
  readonly #map = new Map<string, Candidate[]>();
  readonly #address: (bytes: Uint8Array) => Uint8Array;
  readonly #work: IndexWork | undefined;
  constructor(address: (bytes: Uint8Array) => Uint8Array = sha256, work?: IndexWork) { this.#address = address; this.#work = work; }
  add(bytes: Uint8Array, outcome: MemberOutcome, at: Location): void {
    const key = hexOf(this.#address === sha256 && outcome.kind === "body" ? outcome.ref : this.#address(bytes)), list = this.#map.get(key) ?? (this.#map.set(key, []), this.#map.get(key)!);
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
  deliveries: readonly Uint8Array[], work?: IndexWork, address: (bytes: Uint8Array) => Uint8Array = sha256, limits?: Limits,
): { readonly ok: true; readonly index: Index; readonly intake: Intake } | { readonly ok: false; readonly delivery: number; readonly reason: string } {
  const inspected = deliveries.map((d) => {
    if (work !== undefined) { work.deliveries += 1; work.fileOctets += d.length; }
    const r = inspectFile(d, undefined, limits);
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

export function heldAt(basis: BasisItem, p: number, index: Index, counts?: LookupCounts, limits?: Limits): StrictAnswer {
  const e = basisRequest(basis, p);
  if (e.response.form !== "rows") return { response: null, candidates: [] };
  const distinct = new Map<string, Uint8Array>();
  for (const ref of rowRefs(e.response.rows)) distinct.set(hexOf(ref), ref);
  return {
    response: encodeValue(e.response.rows, limits).bytes,
    candidates: [...distinct.values()].flatMap((ref) => index.lookup(ref, counts).map((x) => x.bytes)),
  };
}

export const rowsOf = (v: Value): readonly ValueInput[] => inspectValue(v).value as readonly ValueInput[];

const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER), MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
function formatTarget(o: { kind: string } & Record<string, unknown>): unknown {
  if (o.kind === "bool" || o.kind === "text") return { kind: o.kind, value: o.value };
  if (o.kind === "number") return { kind: "number", numerator: (o.numerator as bigint).toString(), denominator: (o.denominator as bigint).toString() };
  if (o.kind === "time") return { kind: "time", microseconds: (o.microseconds as bigint).toString() };
  if (o.kind === "entity") {
    const b = o.name as Uint8Array, text = entityText(b);
    return text === null ? { kind: "entity", name: hexOf(b) } : { kind: "entity", name: hexOf(b), text };
  }
  if (o.kind === "ref") return { kind: "ref", address: hexOf(o.address as Uint8Array) };
  if (o.kind === "key") return { kind: "key", key: hexOf(o.key as Uint8Array) };
  if (o.kind === "bytes") return { kind: "bytes", media: o.media, contents: hexOf(o.contents as Uint8Array) };
  if (o.kind === "external") return { kind: "external", scheme: o.scheme, locator: o.locator, version: o.version };
  if (o.kind === "occurrence") return { kind: "occurrence", address: hexOf(o.address as Uint8Array), position: (o.position as bigint).toString() };
  return o;
}
/** Lossless JSON: bool, text and safe integers stay plain; targets and other scalars print as {kind, ...}. */
export function formatTyped(ty: ValueType, val: ValueInput): unknown {
  if (ty.kind === "record") {
    const fs = val as readonly (readonly [string, ValueInput])[];
    return Object.fromEntries(ty.fields.map(([n, t], i) => [n, formatTyped(t, fs[i]![1])]));
  }
  if (ty.kind === "set" || ty.kind === "list") return (val as readonly ValueInput[]).map((x) => formatTyped(ty.of, x));
  if (ty.kind === "tuple") return (val as readonly ValueInput[]).map((x, i) => formatTyped(ty.items[i]!, x));
  if (ty.kind === "option") {
    const o = val as { kind: "none" } | { kind: "some"; value: ValueInput };
    return o.kind === "none" ? null : { some: formatTyped(ty.of, o.value) };
  }
  const o = val as { kind: string } & Record<string, unknown>;
  if (ty.kind === "target") return formatTarget(o);
  if (o.kind === "bool" || o.kind === "text") return o.value;
  if (o.kind === "number" && (o.denominator as bigint) === 1n) {
    const n = o.numerator as bigint;
    if (n >= MIN_SAFE && n <= MAX_SAFE) return Number(n);
  }
  return formatTarget(o);
}
export const formatValue = (v: Value): unknown => { const i = inspectValue(v); return formatTyped(i.type, i.value); };

/** Checks Basis inputs against its program graph and runs conditional Basis calculation. */
export function calculateExport(basis: BasisItem, graph: ProgramGraph, limits?: Limits): BasisCalculation {
  const inputs = checkBasisInputs(basis, graph, limits);
  if (!inputs.ok) throw new Error("Basis inputs do not match program closure");
  const calculated = calculateBasis(inputs.inputs, limits);
  if (!calculated.ok) throw new Error("Basis calculation failed");
  return calculated.calculation;
}

/** Traces one or more output rows backward through BasisCalculation to reads, contributors and assertion Refs. */
export function traceOutputRow(calc: BasisCalculation, graph: ProgramGraph, basis: BasisItem, outputOrdinal: number, rowIndex: number | readonly number[]) {
  const rootPlan = graphProgram(graph, 0), planFor = new Map<number, ProgramPlan>([[0, rootPlan]]), pathFor = new Map<number, readonly string[]>([[0, []]]);
  const readsMap = new Map<string, { program: string; instruction: number; instructionName: string; operation: string; component: string; index: string; entry: number; contributors: { use: number; row: number; ref: string | null }[] }>();
  const refs = new Set<string>(), seen = new Set<string>();
  const recUse = (inst: number, ins: number, useIdx: number, localRow: number) => {
    const u = calc.uses[useIdx]!, q = calc.entries[u.entry]!.question, br = basisRequest(basis, u.entry);
    const list = br.response.form === "rows" ? rowRefs(br.response.rows) : [];
    const ref = localRow < list.length ? (refs.add(hexOf(list[localRow]!)), hexOf(list[localRow]!)) : null;
    const pi = programInstruction(planFor.get(inst)!, ins), path = pathFor.get(inst)!;
    const program = path.length === 0 ? "root" : `root/${path.join("/")}`;
    const key = `${inst}:${ins}:${u.entry}`;
    const rec = readsMap.get(key) ?? (readsMap.set(key, { program, instruction: ins, instructionName: pi.name, operation: pi.operation, component: q.name, index: q.index, entry: u.entry, contributors: [] }), readsMap.get(key)!);
    if (!rec.contributors.some((c) => c.use === useIdx && c.row === localRow)) rec.contributors.push({ use: useIdx, row: localRow, ref });
  };
  // Chapter 14 §3. The same row can enter several calls. Follow the exact
  // argument of this instance, stopping only at external (root) parameters.
  const callers = new Map<number, { parent: number; args: CallFieldsView["arguments"] }>();
  const pending: [number, OperandLink, number][] = [];
  const traceLink = (inst: number, link: OperandLink, row: number) => {
    if (link.kind === "parameter") {
      if (inst === 0) return;
      const key = `${inst}:arg:${link.parameter}:${row}`;
      if (seen.has(key)) return;
      seen.add(key);
      const { parent, args } = callers.get(inst)!;
      // Defer the jump back so a chain of sibling calls cannot grow the JS stack.
      pending.push([parent, args[link.parameter]!.operand!, row]);
      return;
    }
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
      case "read": for (const c of calc.reads[ci.read]!.rows[row]!.contributors) recUse(inst, ins, c.use, c.row); return;
      case "discover": for (const c of calc.discoveries[ci.discovery]!.rows[row]!.contributors) recUse(inst, ins, c.use, c.row); return;
      case "probe": recUse(inst, ins, calc.probes[ci.probe]!.reports[row]!.use, 0); return;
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
          for (const m of p.members) for (const c of m.contributors) recUse(inst, ins, c.use, c.row);
          for (const er of p.reads) if (er !== null) for (const r of corr.endpointReads[er]!.rows) for (const c of r.contributors) recUse(inst, ins, c.use, c.row);
        }
        const seeds = rowsOf(corr.seeds);
        for (let i = 0; i < seeds.length; i += 1) if (targetRef === null || sameBytes((fieldOf(seeds[i]!, "ref") as { readonly address: Uint8Array }).address, targetRef)) traceLink(inst, corr.operands[0]!, i);
        return;
      }
      case "call": {
        const c = ci.child, parentPlan = planFor.get(inst)!, pi = programInstruction(parentPlan, ins), p = graphProgram(graph, inputsInstance(calc.inputs, c).body);
        callers.set(c, { parent: inst, args: pi.call!.arguments });
        planFor.set(c, p); pathFor.set(c, [...pathFor.get(inst)!, `${pi.name}:${programImport(parentPlan, pi.call!.import).name}`]);
        traceLink(c, programOutput(p, calc.instances[c]!.results[port]!.output).operand, row);
        return;
      }
      case "values": return;
    }
  };
  const opd = programOutput(rootPlan, outputOrdinal).operand;
  for (const r of Array.isArray(rowIndex) ? rowIndex : [rowIndex]) {
    traceLink(0, opd, r);
    while (pending.length) traceLink(...pending.pop()!);
  }
  return { reads: [...readsMap.values()], refs: [...refs].sort() };
}

export interface ExportOutput { readonly kind: "answer" | "candidates"; readonly label: string; readonly position: number; readonly value: Value }
export interface CalculatedExportOutput extends ExportOutput { readonly output: number }

/**
 * Maps every Basis output (answers then candidates) between label, Text-order position, Value, and (with `calc`) interface ordinal.
 * A Basis stores `outputs` and `candidates` in strict Text order of labels (spec/alg2/12-result-bytes.md §1, 14-basis.md §1),
 * and `BasisCalculation.outputs`/`.candidates` preserve that Text order — not the invocation's ascending ordinal order (13-invocations.md §1).
 */
export function exportOutputs(basis: BasisItem): readonly ExportOutput[];
export function exportOutputs(basis: BasisItem, calc: BasisCalculation): readonly CalculatedExportOutput[];
export function exportOutputs(basis: BasisItem, calc?: BasisCalculation): readonly (ExportOutput | CalculatedExportOutput)[] {
  const collect = (record: "outputs" | "candidates", kind: "answer" | "candidates", values?: readonly Value[]) =>
    Array.from({ length: basisFields(basis, record) }, (_, position) => {
      const f = basisField(basis, record, position);
      const base: ExportOutput = { kind, label: f.label, position, value: values !== undefined ? values[position]! : f.value };
      return calc !== undefined ? { ...base, output: inputsField(calc.inputs, record, position) } : base;
    });
  return [...collect("outputs", "answer", calc?.outputs), ...collect("candidates", "candidates", calc?.candidates)];
}

function matchingRefs(calc: BasisCalculation, items: Items, graph: ProgramGraph, label: string, subset: Value): readonly string[] {
  if (setSize(subset) === 0) return [];
  const outs = exportOutputs(items.basis, calc), out = outs.find((o) => o.label === label);
  if (out === undefined) throw new Error(`unknown output ${safeName(label)} (available: ${outs.map((o) => o.label).join(", ")})`);
  const sub = inspectValue(subset), subTy = (sub.type as { readonly of: ValueType }).of;
  const wanted = new Set((sub.value as readonly ValueInput[]).map((r) => JSON.stringify(formatTyped(subTy, r))));
  const oi = inspectValue(out.value), outTy = (oi.type as { readonly of: ValueType }).of, rows = oi.value as readonly ValueInput[];
  const matching: number[] = [];
  for (let i = 0; i < rows.length; i += 1) if (wanted.has(JSON.stringify(formatTyped(outTy, rows[i]!)))) matching.push(i);
  return matching.length === 0 ? [] : traceOutputRow(calc, graph, items.basis, out.output, matching).refs;
}

/** Finds newly effective suppressions in `after` that explain rows removed from `before`. */
export function findWithdrawals(
  before: { readonly items: Items; readonly graph: ProgramGraph },
  after: { readonly items: Items; readonly graph: ProgramGraph },
  verdictLabel: string, supportLabel: string, removedVerdicts: Value, removedSupport: Value,
  afterCalc?: BasisCalculation, limits?: Limits,
): { readonly change: "removedVerdicts" | "removedSupport"; readonly withdrawn: string; readonly by: string }[] {
  if (setSize(removedVerdicts) === 0 && setSize(removedSupport) === 0) return [];
  const aCalc = afterCalc ?? calculateExport(after.items.basis, after.graph, limits);
  const afterSup = aCalc.corrections.flatMap((c) => c.pairs.filter((p) => p.disposition === "suppress" && p.effective));
  if (afterSup.length === 0) return [];
  const beforeCalc = calculateExport(before.items.basis, before.graph, limits);
  const prev = new Set(beforeCalc.corrections.flatMap((c) => c.pairs.filter((p) => p.disposition === "suppress" && p.effective).map((p) => `${hexOf(p.target)}:${hexOf(p.source)}`)));
  const byTarget = new Map<string, string[]>();
  for (const p of afterSup) {
    const tgt = hexOf(p.target), src = hexOf(p.source);
    if (prev.has(`${tgt}:${src}`)) continue;
    const list = byTarget.get(tgt) ?? (byTarget.set(tgt, []), byTarget.get(tgt)!);
    if (!list.includes(src)) list.push(src);
  }
  if (byTarget.size === 0) return [];
  const seen = new Set<string>(), found: { readonly change: "removedVerdicts" | "removedSupport"; readonly withdrawn: string; readonly by: string }[] = [];
  for (const [change, label, removed] of [["removedVerdicts", verdictLabel, removedVerdicts], ["removedSupport", supportLabel, removedSupport]] as const) {
    for (const ref of matchingRefs(beforeCalc, before.items, before.graph, label, removed)) {
      for (const by of byTarget.get(ref) ?? []) {
        const k = `${change}:${ref}:${by}`;
        if (!seen.has(k)) { seen.add(k); found.push({ change, withdrawn: ref, by }); }
      }
    }
  }
  return found.sort((a, b) => a.change.localeCompare(b.change) || a.withdrawn.localeCompare(b.withdrawn) || a.by.localeCompare(b.by));
}

/** Finds assertion Refs supporting added verdict/support rows in `after` that are absent from the `before` export. */
export function findAdditions(
  beforeIndex: Index,
  after: { readonly items: Items; readonly graph: ProgramGraph },
  verdictLabel: string, supportLabel: string, addedVerdicts: Value, addedSupport: Value,
  afterCalc?: BasisCalculation, limits?: Limits,
): { readonly change: "addedVerdicts" | "addedSupport"; readonly added: string }[] {
  if (setSize(addedVerdicts) === 0 && setSize(addedSupport) === 0) return [];
  const aCalc = afterCalc ?? calculateExport(after.items.basis, after.graph, limits);
  const seen = new Set<string>(), found: { readonly change: "addedVerdicts" | "addedSupport"; readonly added: string }[] = [];
  for (const [change, label, added] of [["addedVerdicts", verdictLabel, addedVerdicts], ["addedSupport", supportLabel, addedSupport]] as const) {
    for (const ref of matchingRefs(aCalc, after.items, after.graph, label, added)) {
      if (beforeIndex.lookup(new Uint8Array(Buffer.from(ref, "hex"))).length > 0) continue;
      const k = `${change}:${ref}`;
      if (!seen.has(k)) { seen.add(k); found.push({ change, added: ref }); }
    }
  }
  return found.sort((a, b) => a.change.localeCompare(b.change) || a.added.localeCompare(b.added));
}
