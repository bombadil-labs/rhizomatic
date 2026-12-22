// Inspection of a calculation: instructions, reads, uses, probes and item links
// (spec/alg2/14-basis.md §3).

import {
  ExpressionWork, type ItemInspection, type OperationRun, prepareArgumentItems, type SummaryRun,
  type Value, type ValuesRun, type ValueType,
} from "../../value.ts";
import { type IndexName, keyResponseType } from "../../request.ts";
import { basisAt, basisRequest, type Qualification } from "../basis.ts";
import { type BasisInputs, inputsStateFor } from "../inputs.ts";
import { boundByName } from "../program.ts";
import { calculationKey } from "../keys.ts";
import {
  type BasisCalculation, copy, openCalculation, position, stateOf, strictAt,
} from "./state.ts";

// ---------------------------------------------------------------------------------------------
// Inspection: direct positional access, fresh copies, sealed handles shared

export function isBasisCalculation(x: unknown): x is BasisCalculation {
  return openCalculation(x) !== null;
}
/** The exact 4.11 description calculated, shared: its item, graph, instances, slots and components. */
export function calculationInputs(x: BasisCalculation): BasisInputs { return stateOf(x).inputs; }

/** Parameter p of instance x: absent only at the root, for a parameter the Basis leaves out. */
export function calculationArgument(x: BasisCalculation, instance: number, p: number): { readonly present: false } | { readonly present: true; readonly value: Value } {
  const s = stateOf(x).instances;
  const inst = s[position(instance, s.length)]!;
  const v = inst.values[position(p, inst.values.length)];
  return v === undefined ? { present: false } : { present: true, value: v };
}

export type CalculationInstructionFields =
  | { readonly executed: false }
  | { readonly executed: true; readonly operation: "read"; readonly value: Value; readonly read: number }
  | { readonly executed: true; readonly operation: "values"; readonly value: Value; readonly run: ValuesRun }
  | { readonly executed: true; readonly operation: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk"; readonly value: Value; readonly run: OperationRun }
  | { readonly executed: true; readonly operation: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly executed: true; readonly operation: "call"; readonly child: number; readonly arguments: Value[]; readonly ports: Value[] }
  | { readonly executed: true; readonly operation: "correct"; readonly correction: number; readonly ports: Value[] }
  | { readonly executed: true; readonly operation: "discover"; readonly value: Value; readonly discovery: number }
  | { readonly executed: true; readonly operation: "probe"; readonly value: Value; readonly probe: number };

/**
 * Instruction k of instance x: not executed (an idle site), or its typed result with the landed
 * run handle (links, decisions and alternatives), its read, or a call's child instance, every
 * argument in the imported parameter order and every selected port in port order.
 */
export function calculationInstruction(x: BasisCalculation, instance: number, k: number): CalculationInstructionFields {
  const s = stateOf(x).instances;
  const inst = s[position(instance, s.length)]!;
  const r = inst.runs[position(k, inst.runs.length)]!;
  if (r === null) return { executed: false };
  switch (r.kind) {
    case "read": return { executed: true, operation: "read", value: r.value, read: r.read };
    case "probe": return { executed: true, operation: "probe", value: r.value, probe: r.probe };
    case "call": return { executed: true, operation: "call", child: r.child, arguments: r.arguments.slice(), ports: r.ports.slice() };
    case "correct": return { executed: true, operation: "correct", correction: r.correction, ports: r.ports.slice() };
    case "discover": return { executed: true, operation: "discover", value: r.value, discovery: r.discovery };
    case "values": return { executed: true, operation: "values", value: r.value, run: r.run };
    case "summarize": return { executed: true, operation: "summarize", value: r.value, run: r.run };
    default: return { executed: true, operation: r.kind, value: r.value, run: r.run };
  }
}

/**
 * The List and Set item links of value argument `argument` of call instruction k of the parent instance
 * (docs/alg2/3-54-call-items.md), in the numbering of calculationInputs (only demanded instances).
 * Checked in order: the calculation, then the meter (TypeError); the instance, the instruction,
 * that it is a call and the argument's position in the imported parameter sequence (RangeError); a
 * relation argument (TypeError). An idle call gives null with no evaluation and no charge.
 * Otherwise one evaluation of the written expression in the caller on the values this calculation
 * bound from the received Basis (a root parameter the Basis leaves out stays a hole the argument
 * never reads), under the call argument rules of prepareArgumentItems of ../../value.ts. Nothing of
 * the calculation changes and no relation, read or child is visited.
 */
export function calculationArgumentItems(
  x: BasisCalculation, instance: number, k: number, argument: number, meter: ExpressionWork = new ExpressionWork(),
): ItemInspection<"call"> | null {
  const s = stateOf(x);
  ExpressionWork.valueMeter(meter);
  const inst = s.instances[position(instance, s.instances.length)]!;
  const inputs = inputsStateFor(calculationKey, s.inputs);
  const st = inputs.bodies[inputs.instances[instance]!.body]!.state;
  const at = position(k, st.instructions.length);
  const c = st.instructions[at]!.call;
  if (c === null) throw new RangeError("the instruction is not a call");
  const a = c.arguments[position(argument, c.arguments.length)]!;
  if (a.expression === null) throw new TypeError("a relation argument has an operand link, not an expression");
  if (inst.runs[at] === null) return null;
  return prepareArgumentItems(calculationKey, a.expression, boundByName(st, inst.values), meter, {
    instance, instruction: at, argument, name: a.name,
  });
}

/** Result i of instance x in its requested order (the root's answers, a call's selected ports): its output and value. */
export function calculationResult(x: BasisCalculation, instance: number, i: number): { readonly output: number; readonly value: Value } {
  const s = stateOf(x);
  const inst = s.instances[position(instance, s.instances.length)]!;
  const at = position(i, inst.results.length);
  const requested = inputsStateFor(calculationKey, s.inputs).instances[instance]!.requested;
  return { output: requested[at]!, value: inst.results[at]! };
}

/** The actual value behind field k of one record, in its Text order. */
export function calculationField(x: BasisCalculation, record: "outputs" | "candidates", k: number): Value {
  const s = stateOf(x);
  if (record !== "outputs" && record !== "candidates") throw new TypeError("a record is \"outputs\" or \"candidates\"");
  const list = record === "outputs" ? s.outputs : s.candidates;
  return list[position(k, list.length)]!;
}

/** The reads in execution order. */
export function calculationReads(x: BasisCalculation): number { return stateOf(x).reads.length; }

export interface CalculationReadFields {
  readonly instance: number;
  readonly instruction: number;
  /** The local slot of the instance. */
  readonly slot: number;
  readonly index: IndexName;
  /** The actual typed key Set. */
  readonly keys: Value;
  readonly width: number;
  /** Its logical uses: first .. first + keys × width, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  /** The union, before any projection, and its distinct rows and contributor pairs. */
  readonly value: Value;
  readonly rows: number;
  readonly contributions: number;
}
export function calculationRead(x: BasisCalculation, r: number): CalculationReadFields {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  return {
    instance: read.instance, instruction: read.instruction, slot: read.slot, index: read.index, keys: read.keys,
    width: read.members.length, first: read.first, uses: (read.union.ranges.length - 1) * read.members.length,
    value: read.union.value, rows: read.union.starts.length - 1, contributions: read.union.demands.length,
  };
}
/** The half-open union range of key i of read r, empty for a key whose every response missed. */
export function calculationRange(x: BasisCalculation, r: number, i: number): { readonly start: number; readonly end: number } {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  const at = position(i, read.union.ranges.length - 1);
  return { start: read.union.ranges[at]!, end: read.union.ranges[at + 1]! };
}
/** The contributors of union row `row` of read r, in slot order: each use and the row position in its own response. */
export function calculationContributors(x: BasisCalculation, r: number, row: number): { readonly use: number; readonly row: number }[] {
  const s = stateOf(x).reads;
  const read = s[position(r, s.length)]!;
  const u = read.union;
  const at = position(row, u.starts.length - 1);
  const out: { use: number; row: number }[] = [];
  for (let p = u.starts[at]!; p < u.starts[at + 1]!; p += 1) out.push({ use: read.first + u.demands[p]!, row: u.rows[p]! });
  return out;
}

/** Logical uses in execution order, ordinary reads and correction visits together. */
export function calculationUses(x: BasisCalculation): number { return stateOf(x).useEntry.length; }
export interface CalculationUseFields {
  readonly read: number;
  /** The generating key's position in the read's typed key Set. */
  readonly key: number;
  /** The slot position and its projected component. */
  readonly member: number;
  readonly component: number;
  /** The table position answering it and the size of that response. */
  readonly entry: number;
  readonly rows: number;
}
export function calculationUse(x: BasisCalculation, u: number): CalculationUseFields {
  const s = stateOf(x);
  const at = position(u, s.useEntry.length);
  if (s.useKind[at] !== 0) {
    throw new TypeError(
      "a use of a correction, discovery or probe: use calculationIncomingUse, calculationEndpointUse, calculationSourceUse, calculationDiscoveryUse or calculationProbeUse",
    );
  }
  const read = s.reads[s.useRead[at]!]!;
  const key = s.useKey[at]!;
  const member = s.useMember[at]!;
  return {
    read: s.useRead[at]!, key, member, component: read.members[member]!, entry: s.useEntry[at]!,
    rows: read.union.sizes[key * read.members.length + member]!,
  };
}
/** The probes in execution order (docs/alg2/3-64-ready.md). */
export function calculationProbes(x: BasisCalculation): number { return stateOf(x).probes.length; }

export interface CalculationProbeFields {
  readonly instance: number;
  readonly instruction: number;
  /** The local slot of the instance and its projected components in slot order. */
  readonly slot: number;
  readonly components: number[];
  readonly index: IndexName;
  /** The actual typed key Set. */
  readonly keys: Value;
  /** Its logical uses: first .. first + keys × width, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  /** The 3.22 report Set and its number of reports. */
  readonly value: Value;
  readonly reports: number;
}
/** Probe p of the calculation, its uses and its report Set. A bad position throws RangeError. */
export function calculationProbe(x: BasisCalculation, p: number): CalculationProbeFields {
  const s = stateOf(x).probes;
  const r = s[strictAt(p, s.length)]!;
  return {
    instance: r.instance, instruction: r.instruction, slot: r.slot, components: r.members.slice(), index: r.index, keys: r.keys, first: r.first,
    uses: r.demands.length, value: r.value, reports: r.demands.length,
  };
}
/** The use behind report `row` of probe p: its local demand i × width + j is use first + demand. */
export function calculationProbeReport(x: BasisCalculation, p: number, row: number): { readonly use: number; readonly key: number; readonly member: number } {
  const s = stateOf(x).probes;
  const r = s[strictAt(p, s.length)]!;
  const d = r.demands[strictAt(row, r.demands.length)]!;
  const w = r.members.length;
  return { use: r.first + d, key: Math.floor(d / w), member: d % w };
}

export interface CalculationProbeUseFields {
  readonly probe: number;
  /** The key's position in the typed key Set, the slot position and its projected component. */
  readonly key: number;
  readonly member: number;
  readonly component: number;
  /** The table position answering it and its form there: the pair, the digest or null. */
  readonly entry: number;
  readonly form: "rows" | "commitment" | "unavailable";
  /** The report row it produced. */
  readonly report: number;
}
/** A probe use (docs/alg2/3-64-ready.md). Any other use throws TypeError. A probe exposes no row link. */
export function calculationProbeUse(x: BasisCalculation, u: number): CalculationProbeUseFields {
  const s = stateOf(x);
  const at = strictAt(u, s.useEntry.length);
  if (s.useKind[at] !== 5) throw new TypeError("not a probe use: use calculationUse or the use of its kind");
  const r = s.probes[s.useRead[at]!]!;
  const key = s.useKey[at]!;
  const member = s.useMember[at]!;
  const report = r.rowOf[key * r.members.length + member]!;
  const e = s.useEntry[at]!;
  const form = basisRequest(inputsStateFor(calculationKey, s.inputs).basis, e).response.form;
  return { probe: s.useRead[at]!, key, member, component: r.members[member]!, entry: e, form, report };
}

/** Every use of table entry e, in execution order. */
export function calculationEntryUses(x: BasisCalculation, e: number): number[] {
  const s = stateOf(x);
  const at = position(e, s.entryStarts.length - 1);
  return Array.from(s.entryUses.subarray(s.entryStarts[at]!, s.entryStarts[at + 1]!));
}

export interface CalculationQuestionFields {
  /** The projected component and its coordinates. */
  readonly component: number;
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: (readonly [op: bigint, time: bigint, includeUntimed: boolean])[];
  /** The common clock and profile. */
  readonly at: bigint | null;
  readonly profile: "preview.1";
  /** The table's index, key and the exact response schema of that key. */
  readonly index: IndexName;
  readonly key: Value;
  readonly schema: ValueType;
  readonly issuers: { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
}
/**
 * The question behind table entry e without a revision: its component, the common clock and
 * profile, the index, key, response schema, issuers and qualification. A description, never a
 * chapter 06 request to send.
 */
export function calculationQuestion(x: BasisCalculation, e: number): CalculationQuestionFields {
  const s = stateOf(x);
  const inputs = inputsStateFor(calculationKey, s.inputs);
  const at = position(e, s.entryStarts.length - 1);
  const component = inputs.entries[at]!;
  const comp = inputs.components[component]!;
  const q = basisRequest(inputs.basis, at);
  const schema = keyResponseType(q.index, q.key);
  if (schema === null) throw new Error("a checked entry key has a schema of its index");
  return {
    component, name: comp.name, source: copy(comp.source), boundary: copy(comp.boundary), cutoffs: comp.cutoffs.map(([o, t, u]) => [o, t, u] as const),
    at: basisAt(inputs.basis), profile: "preview.1", index: q.index, key: q.key, schema, issuers: q.issuers, qualification: q.qualification,
  };
}

const USE_KINDS = Object.freeze(["read", "incoming", "endpoint", "source", "discovery", "probe"] as const);
/**
 * Whether use u belongs to an ordinary read, to a correction visit, to an endpoint or source read of
 * a correction, to a discovery (docs/alg2/3-62-echoes.md) or to a probe (docs/alg2/3-64-ready.md).
 */
export function calculationUseKind(x: BasisCalculation, u: number): "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe" {
  const s = stateOf(x);
  return USE_KINDS[s.useKind[position(u, s.useEntry.length)]!]!;
}
