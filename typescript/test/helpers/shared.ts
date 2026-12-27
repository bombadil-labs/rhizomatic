// Test inspection helpers over plain SharedRun records.

import type { Value } from "../../src/value.ts";
import type { Correction } from "../../src/internal/correct.ts";
import type { DemandEntry, Demands } from "../../src/internal/demands.ts";
import type { ProbeReports } from "../../src/internal/probe.ts";
import type { IndexName, Request } from "../../src/internal/request.ts";
import type { StrictRead } from "../../src/internal/strict.ts";
import type { SharedRun } from "../../src/internal/shared.ts";
import { namedPosition } from "../../src/internal/host.ts";
import type { Contribution } from "./correct.ts";

export type { SharedRun };

export type SharedKind = "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe";
const KINDS: readonly SharedKind[] = Object.freeze(["read", "incoming", "endpoint", "source", "discovery", "probe"]);

export type SharedStepFields =
  | {
    readonly kind: "read";
    readonly index: IndexName;
    readonly keys: Value;
    readonly slot: number[];
    readonly names: string[];
    readonly demands: Demands;
    readonly read: StrictRead;
  }
  | {
    readonly kind: "correct";
    readonly correction: Correction;
    readonly S: number[];
    readonly H: number[];
    readonly P: number[];
  }
  | {
    readonly kind: "probe";
    readonly index: IndexName;
    readonly keys: Value;
    readonly slot: number[];
    readonly names: string[];
    readonly demands: Demands;
    readonly reports: ProbeReports;
  }
  | {
    readonly kind: "discover";
    readonly seeds: Value;
    readonly roles: Value;
    readonly S: number[];
    readonly names: string[];
    readonly reached: Value;
    readonly value: Value;
    readonly visits: number;
    readonly roleCount: number;
    readonly rows: number;
    readonly contributions: number;
    readonly mode: "whole" | "whole-and-parts";
    readonly demands: number;
    readonly targets: number;
  };

export interface SharedEntryFields {
  readonly column: number;
  readonly name: string;
  readonly request: Request;
  readonly demand: DemandEntry;
}

export interface SharedUse {
  readonly step: number;
  readonly kind: SharedKind;
  readonly demand: number;
}

const position = (x: unknown, length: number, what: string): number => namedPosition(x, length, what) + 0;

function strict(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || Object.is(x, -0) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the run`);
  }
  return x;
}

export function sharedEntries(s: SharedRun): number {
  return s.entries.length;
}

export function sharedEntryFields(s: SharedRun, entry: number): SharedEntryFields {
  const e = s.entries[position(entry, s.entries.length, "an entry")]!;
  return { column: e.column, name: s.names[e.column]!, request: e.entry.request, demand: e.entry };
}

export function sharedSteps(s: SharedRun): number {
  return s.steps.length;
}

export function sharedUseCount(s: SharedRun): number {
  return trace(s).uses.length;
}

export function sharedStep(s: SharedRun, step: number): SharedStepFields {
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") {
    const { index, keys, names, demands } = x.read;
    return { kind: x.kind, index, keys, slot: x.slot.slice(), names: names.slice(), demands, read: x.read };
  }
  if (x.kind === "probe") {
    const { index, keys, names, demands } = x.reports;
    return { kind: x.kind, index, keys, slot: x.slot.slice(), names: names.slice(), demands, reports: x.reports };
  }
  if (x.kind === "discover") {
    return {
      kind: "discover", seeds: x.seeds, roles: x.roles, S: x.S.slice(), names: x.names.slice(), reached: x.reached, value: x.value,
      visits: x.visits.length, roleCount: x.roleCount, rows: x.starts.length - 1, contributions: x.pairDemands.length,
      mode: x.mode, demands: x.discovery.length, targets: x.parts === null ? x.visits.length : x.parts.positions.length,
    };
  }
  return { kind: "correct", correction: x.correction, S: x.S.slice(), H: x.H.slice(), P: x.P.slice() };
}

export function sharedEntry(s: SharedRun, step: number, kind: SharedKind, demand: number): number {
  if (typeof kind !== "string" || !KINDS.includes(kind)) throw new TypeError("the kind is read, incoming, endpoint, source, discovery or probe");
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  let entries: Uint32Array;
  if (x.kind === "read") {
    if (kind !== "read") throw new RangeError("a read step has only read demands");
    entries = x.entries;
  } else if (x.kind === "probe") {
    if (kind !== "probe") throw new RangeError("a probe step has only probe demands");
    strict(step, s.steps.length, "a step");
    return x.entries[strict(demand, x.entries.length, "a demand")]!;
  } else if (x.kind === "discover") {
    if (kind !== "discovery") throw new RangeError("a discovery step has only discovery demands");
    entries = x.discovery;
  } else {
    if (kind === "discovery" || kind === "read" || kind === "probe") throw new RangeError("a correction has incoming, endpoint and source demands");
    entries = x[kind];
  }
  return entries[position(demand, entries.length, "a demand")]!;
}

export function sharedDemands(s: SharedRun, step: number, kind: SharedKind): number {
  if (typeof kind !== "string" || !KINDS.includes(kind)) throw new TypeError("the kind is read, incoming, endpoint, source, discovery or probe");
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") return kind === "read" ? x.entries.length : 0;
  if (x.kind === "probe") return kind === "probe" ? x.entries.length : 0;
  if (x.kind === "discover") return kind === "discovery" ? x.discovery.length : 0;
  return kind === "read" || kind === "discovery" || kind === "probe" ? 0 : x[kind].length;
}

interface Trace {
  readonly starts: number[];
  readonly uses: (SharedUse & { entry: number })[];
  readonly byEntry: SharedUse[][];
}

const traces = new WeakMap<SharedRun, Trace>();

// Reconstruct logical uses from the actual step links. Corrections interleave
// incoming, fresh endpoint and fresh source reads at each visit (08 §§3–5).
function trace(run: SharedRun): Trace {
  const cached = traces.get(run);
  if (cached) return cached;
  const t: Trace = { starts: [], uses: [], byEntry: run.entries.map(() => []) };
  run.steps.forEach((x, step) => {
    t.starts.push(t.uses.length);
    function add(kind: SharedKind, demand: number, entry: number) {
      t.uses.push({ step, kind, demand, entry });
      t.byEntry[entry]!.push({ step, kind, demand });
    }
    if (x.kind === "discover") return x.discovery.forEach((e, d) => add("discovery", d, e));
    if (x.kind !== "correct") return x.entries.forEach((e, d) => add(x.kind, d, e));

    const c = x.correction;
    const ends = c.ends!;
    const width = c.roleCount * c.components;
    // A read belongs to the visit of the first pair that needed it.
    function visitOf(links: typeof ends | typeof ends.sources, d: number) {
      const read = links.demandRead[d]!;
      const pair = c.rowPair[links.useDecision[links.useStart[read]!]!]!;
      const occurrence = c.occStart[pair]!;
      return Math.floor(c.linkDemand[c.linkStart[occurrence]!]! / width);
    }
    let endpoint = 0, source = 0;
    for (let v = 0; v < c.visits.length; v++) {
      for (let d = v * width; d < (v + 1) * width; d++) add("incoming", d, x.incoming[d]!);
      while (endpoint < x.endpoint.length && visitOf(ends, endpoint) === v) {
        add("endpoint", endpoint, x.endpoint[endpoint]!);
        endpoint++;
      }
      while (source < x.source.length && visitOf(ends.sources, source) === v) {
        add("source", source, x.source[source]!);
        source++;
      }
    }
    if (endpoint !== x.endpoint.length || source !== x.source.length) throw new Error("unassigned correction read");
  });
  traces.set(run, t);
  return t;
}

export function sharedUses(s: SharedRun, entry: number): SharedUse[] {
  const e = position(entry, s.entries.length, "an entry");
  return trace(s).byEntry[e]!.map(u => ({ ...u }));
}

export function sharedUse(s: SharedRun, use: number): SharedUse & { readonly entry: number } {
  const uses = trace(s).uses;
  return { ...uses[position(use, uses.length, "a use")]! };
}

function discoveryOf(s: SharedRun, step: number) {
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind !== "discover") throw new TypeError("the step is not a discovery");
  return x;
}

export function sharedDiscoveryVisit(run: SharedRun, step: number, visit: number): Uint8Array {
  const x = discoveryOf(run, step);
  return new Uint8Array(x.visits[position(visit, x.visits.length, "a visit")]!);
}

export interface SharedDiscoveryDemand {
  readonly demand: number;
  readonly visit: number;
  readonly role: number;
  readonly component: number;
  readonly rows: number;
  readonly entry: number;
  readonly use: number;
}

function wholeOf(run: SharedRun, step: number) {
  const x = discoveryOf(run, step);
  if (x.parts !== null) throw new TypeError("a whole-and-parts discovery: use the sharedParts accessors");
  return x;
}

function demandFields(first: number, x: ReturnType<typeof discoveryOf>, d: number): SharedDiscoveryDemand {
  const c = x.S.length;
  const component = d % c;
  const vr = (d - component) / c;
  const role = vr % x.roleCount;
  return Object.freeze({
    demand: d, visit: (vr - role) / x.roleCount, role, component, rows: x.sizes[d]!, entry: x.discovery[d]!, use: first + d,
  });
}

export function sharedDiscoveryAt(run: SharedRun, step: number, visit: number, role: number, component: number): SharedDiscoveryDemand {
  const x = wholeOf(run, step);
  const v = position(visit, x.visits.length, "a visit");
  const i = position(role, x.roleCount, "a role position");
  const j = position(component, x.S.length, "a component position");
  return demandFields(trace(run).starts[step]!, x, (v * x.roleCount + i) * x.S.length + j);
}

export function sharedDiscoveryDemand(run: SharedRun, step: number, demand: number): SharedDiscoveryDemand {
  const x = wholeOf(run, step);
  return demandFields(trace(run).starts[step]!, x, position(demand, x.discovery.length, "a demand"));
}

export function sharedDiscoveryMisses(run: SharedRun, step: number, index?: "pointers" | "incoming"): number[] {
  const x = discoveryOf(run, step);
  if (index === undefined) return Array.from(x.misses);
  if (index !== "pointers" && index !== "incoming") throw new TypeError("the index is pointers or incoming");
  if (x.byIndex === null) return index === "incoming" ? Array.from(x.misses) : [];
  return x.byIndex[index].slice();
}

export function sharedDiscoveryContributors(run: SharedRun, step: number, row: number): Contribution[] {
  const x = discoveryOf(run, step);
  const r = position(row, x.starts.length - 1, "a result position");
  const out: Contribution[] = [];
  for (let p = x.starts[r]!; p < x.starts[r + 1]!; p += 1) {
    out.push(Object.freeze({ demand: x.pairDemands[p]!, row: x.pairRows[p]! }));
  }
  return out;
}

function partsOf(s: SharedRun, step: number) {
  const x = s.steps[strict(step, s.steps.length, "a step")]!;
  if (x.kind !== "discover") throw new TypeError("the step is not a discovery");
  if (x.parts === null) throw new TypeError("a whole discovery: use the sharedDiscovery accessors");
  return { x, p: x.parts };
}

export type SharedPartsTargetTag =
  | { readonly kind: "ref"; readonly ref: Uint8Array }
  | { readonly kind: "occurrence"; readonly ref: Uint8Array; readonly position: bigint };

export interface SharedPartsVisit {
  readonly visit: number;
  readonly ref: Uint8Array;
  readonly first: number;
  readonly demands: number;
  readonly targets: number;
}

export function sharedPartsVisit(run: SharedRun, step: number, visit: number): SharedPartsVisit {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  return Object.freeze({
    visit: v, ref: new Uint8Array(x.visits[v]!), first: p.visitStarts[v]!, demands: p.visitStarts[v + 1]! - p.visitStarts[v]!,
    targets: p.targetStarts[v + 1]! - p.targetStarts[v]!,
  });
}

export interface SharedPartsTarget {
  readonly visit: number;
  readonly target: number;
  readonly position: bigint | null;
  readonly tag: SharedPartsTargetTag;
  readonly contributors: { readonly demand: number; readonly row: number }[];
  readonly first: number;
}

function targetFields(x: ReturnType<typeof partsOf>["x"], p: ReturnType<typeof partsOf>["p"], v: number, t: number): SharedPartsTarget {
  const g = p.targetStarts[v]! + t;
  const position = p.positions[g]!;
  const ref = new Uint8Array(x.visits[v]!);
  const contributors: { demand: number; row: number }[] = [];
  for (let i = p.exposeStarts[g]!; i < p.exposeStarts[g + 1]!; i += 1) {
    contributors.push(Object.freeze({ demand: p.exposeDemands[i]!, row: p.exposeRows[i]! }));
  }
  const w = x.S.length;
  return Object.freeze({
    visit: v, target: t, position,
    tag: Object.freeze(position === null ? { kind: "ref" as const, ref } : { kind: "occurrence" as const, ref, position }),
    contributors, first: p.visitStarts[v]! + w + t * x.roleCount * w,
  });
}

export function sharedPartsTarget(run: SharedRun, step: number, visit: number, target: number): SharedPartsTarget {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const t = strict(target, p.targetStarts[v + 1]! - p.targetStarts[v]!, "a target");
  return targetFields(x, p, v, t);
}

export interface SharedPartsDemand {
  readonly demand: number;
  readonly index: "pointers" | "incoming";
  readonly visit: number;
  readonly target: number | null;
  readonly position: bigint | null;
  readonly role: number | null;
  readonly component: number;
  readonly rows: number;
  readonly entry: number;
  readonly use: number;
}

function partsDemandFields(first: number, x: ReturnType<typeof partsOf>["x"], p: ReturnType<typeof partsOf>["p"], d: number): SharedPartsDemand {
  const w = x.S.length;
  const v = p.demandVisit[d]!;
  const offset = d - p.visitStarts[v]!;
  const common = { demand: d, visit: v, rows: x.sizes[d]!, entry: x.discovery[d]!, use: first + d };
  if (offset < w) return Object.freeze({ ...common, index: "pointers" as const, target: null, position: null, role: null, component: offset });
  const o = offset - w;
  const component = o % w;
  const tr = (o - component) / w;
  const role = tr % x.roleCount;
  const target = (tr - role) / x.roleCount;
  return Object.freeze({ ...common, index: "incoming" as const, target, position: p.positions[p.targetStarts[v]! + target]!, role, component });
}

export function sharedPartsDemand(run: SharedRun, step: number, demand: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  return partsDemandFields(trace(run).starts[step]!, x, p, strict(demand, x.discovery.length, "a demand"));
}

export function sharedPartsPointers(run: SharedRun, step: number, visit: number, component: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const j = strict(component, x.S.length, "a component position");
  return partsDemandFields(trace(run).starts[step]!, x, p, p.visitStarts[v]! + j);
}

export function sharedPartsIncoming(run: SharedRun, step: number, visit: number, target: number, role: number, component: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const t = strict(target, p.targetStarts[v + 1]! - p.targetStarts[v]!, "a target");
  const i = strict(role, x.roleCount, "a role position");
  const j = strict(component, x.S.length, "a component position");
  const w = x.S.length;
  return partsDemandFields(trace(run).starts[step]!, x, p, p.visitStarts[v]! + w + (t * x.roleCount + i) * w + j);
}

export function sharedPartsExposed(run: SharedRun, step: number, demand: number, row: number): SharedPartsTarget {
  const { x, p } = partsOf(run, step);
  const d = strict(demand, x.discovery.length, "a demand");
  const v = p.demandVisit[d]!;
  const j = d - p.visitStarts[v]!;
  if (j >= x.S.length) throw new RangeError("an incoming demand exposes no position");
  const k = v * x.S.length + j;
  const r = strict(row, p.rowStarts[k + 1]! - p.rowStarts[k]!, "a pointers row");
  return targetFields(x, p, v, p.rowTargets[p.rowStarts[k]! + r]! - p.targetStarts[v]!);
}
