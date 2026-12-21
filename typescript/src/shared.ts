// One comparison across supplied reads and corrections (spec/alg2/04-coverage.md §§1–5, 05 §§2–3,
// 06 §§1–4, 08 §§3–7, 09 §§4–5, 10 §2, 11 §4 and 14 §2), under the local policy of
// docs/alg2/3-45-shared-evidence.md.
//
// acquireShared takes one common clock, an ordered table of 3.24 columns, an ordered array of steps
// and an optional DemandsWork. The caller has authorized every use, including recursive key
// disclosure, combination and reuse. A step is either an indexed strict read { kind "read", index,
// keys, slot } or a correction { kind "correct", candidates, roles, rule, S, H, P } with a genuine
// bound rule of the 3.38 set. Each slot is a nonempty array of distinct table positions; slots may
// overlap, differ in width or repeat in full. Every operand is supplied: no step depends on an
// earlier output.
//
// Preflight follows 3.25: the meter, the clock, the column and step array lengths, then every step
// in order (the index and exact keys, all refused on an indexed read; or the rule handle and the
// exact D and role types; then each slot, S then H then P), then each column once in table order,
// its answer function exactly when some slot names it, then distinct names. Every check precedes
// the first callback. Before any column entry the run reserves each read's key count times its
// width and each correction's seed count times role count times |S|; a correction later reserves
// r × |S| per newly queued target and the width of each new local endpoint or source read.
//
// One question index numbers every (global column, complete q) by first use across all steps, so
// equal coordinates under distinct names stay separate entries. A read is one batch in key then
// slot order, then strict assembly (3.23). A correction is one step of several batches in the order
// of 3.34 and 3.36; it starts its own frontier, endpoint and source read indexes and rule session.
// Each batch is sized, charged and built before its first pin. Only new entries ask pins, then
// answers, then check evidence in demand order; a hit reuses the original checked response and
// coverage, a miss included, with no further callback. One identity and inventory comparison
// continues across the run. At the end of a batch a known identity conflict wins; otherwise the step
// finishes its exploration, then refuses incomplete for any failed request or inventory
// disagreement. A step that added entries then checks implied rows over every distinct entry so
// far. A correction then judges standing, refusing a cycle. The first refusing step ends the run:
// only its reason and zero-based step return, and no later question is built or asked.
//
// One allowance of 1,048,576 executed rule steps, comparison components and arithmetic units covers
// every correction of the run. Delivered octets, candidates, rosters, members and demands are the
// 3.20 totals of the run, charged only for new entries; logical uses and logical q octets are
// charged for every use. Misuse throws TypeError, a local limit ExecutionLimit with no result, and a
// host exception propagates. No state survives the call.
//
// Whole-and-parts discoveries (docs/alg2/3-63-inside.md). Their local demands count both batches
// of every visit in visit order: the pointers demands of a visit in S order, then its incoming
// demands at each target (the whole Ref, then each exposed position in increasing order), roles in
// typed order and S at each role. sharedPartsVisit, sharedPartsTarget (authored position as bigint,
// null for the whole Ref, and every exposing (pointers demand, local row) in slot then row order),
// sharedPartsPointers, sharedPartsIncoming, sharedPartsDemand (its index, visit, target, position,
// role, component, size, entry and run use) and sharedPartsExposed (the target exposed by one
// pointers row) follow them by direct lookup: constant work plus the returned list. The whole
// accessors sharedDiscoveryAt and sharedDiscoveryDemand refuse a whole-and-parts step with TypeError,
// and the parts accessors a whole step; an inapplicable coordinate (a role at a pointers demand, a
// pointers row out of range) throws RangeError, and so does −0 or any other position outside the
// list. sharedDiscoveryMisses takes an optional index ("pointers" or "incoming"). Each parts miss
// retains one extra demand number for direct enumeration by index. Arrays, Refs and
// records are fresh. Outside the counters: per discovery one visit per local demand, one position
// per target, two bounds per visit, two entries per exposing pair and one target per pointers row.
//
// Probes of a program run (docs/alg2/3-64-ready.md). A probe step has kind "probe" in sharedStep and
// in every use; its local demand i × c + j is key i at slot position j. Its Demands carry probe
// entries (request and Coverage only), even for an entry that some other use reads strictly, so
// the original report stays available after delivery. sharedEntryFields gives the strict DemandEntry
// of an entry with any strict use and the probe DemandEntry of an entry used only by probes. A later
// strict use of a probed entry, in a read, a correction batch or a discovery batch, asks its answer
// once, under the entry's original pins and coverage, never pins again. This supplied entry takes
// no probe step.
//
// A program run (docs/alg2/3-62-echoes.md) may also hold discovery steps; this supplied entry takes
// none. A discovery step has its own frontier over the same question index, comparison and
// allowances; its demands have kind "discovery" and are numbered (visit × r + role) × |S| + j.
// sharedStep describes it (inputs, S, reached Set, result, counts); sharedDiscoveryVisit,
// sharedDiscoveryAt, sharedDiscoveryDemand (visit, role, component, response size, entry and run use),
// sharedDiscoveryMisses and sharedDiscoveryContributors follow it by direct lookup. They refuse
// another step kind with TypeError and a bad position with RangeError; arrays and Refs are fresh.
//
// Work outside the counters: per use one entry of four logged arrays; per entry one Position and
// one DemandEntry shared by all its uses; per correction step the incoming, endpoint and source
// entry arrays and the temporary lists of positions given to its traversal and sealing; and, while
// sealing, one counting pass over the uses. Payloads are borrowed from the checked responses.

import type { Correction } from "./correct.ts";
import type { DemandEntry, Demands, DemandsWork } from "./demands.ts";
import { DemandsWork as Meter } from "./demands.ts";
import type { Column } from "./internal/acquire.ts";
import { requireProgramKey } from "./internal/program.ts";
import { KINDS, runShared, type SharedState, type SharedStep } from "./internal/shared.ts";
import type { IndexName, Request } from "./request.ts";
import type { StrictRead } from "./strict.ts";
import type { ProbeReports } from "./probe.ts";
import type { Value } from "./value.ts";

export type { SharedCorrection, SharedRead, SharedStep } from "./internal/shared.ts";

export type SharedResult =
  | { readonly ok: true; readonly run: SharedRun }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" | "cycle"; readonly step: number };

/**
 * The kind of one local demand: an ordinary read, the incoming, endpoint or source demand of a
 * correction, the incoming demand of a program discovery (docs/alg2/3-62-echoes.md) or a program
 * probe (docs/alg2/3-64-ready.md).
 */
export type SharedKind = "read" | "incoming" | "endpoint" | "source" | "discovery" | "probe";

/** One passed step. Arrays are fresh copies; handles are immutable. */
export type SharedStepFields =
  | {
    readonly kind: "read";
    readonly index: IndexName;
    readonly keys: Value;
    /** The slot's global table positions and component names in slot order. */
    readonly slot: number[];
    readonly names: string[];
    /** The step's local demands, i × c + j for key i and slot column j. */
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
    /**
     * A probe of a program run (docs/alg2/3-64-ready.md): its local demands carry probe entries
     * (request and coverage only, even after a strict use); follow a report with reportAt of
     * ../probe.ts to its local demand and sharedEntry(run, step, "probe", demand) to its entry.
     */
    readonly kind: "probe";
    readonly index: IndexName;
    readonly keys: Value;
    readonly slot: number[];
    readonly names: string[];
    readonly demands: Demands;
    readonly reports: ProbeReports;
  }
  | {
    /** A discovery of a program run (docs/alg2/3-62-echoes.md); inspect it with the sharedDiscovery accessors. */
    readonly kind: "discover";
    readonly seeds: Value;
    readonly roles: Value;
    /** S's global table positions and component names in slot order. */
    readonly S: number[];
    readonly names: string[];
    /** Set({ref Ref}) of every reached Ref, seeds included. */
    readonly reached: Value;
    /** The checked Set(Pointer). */
    readonly value: Value;
    readonly visits: number;
    readonly roleCount: number;
    /** Distinct result Pointers and contributor pairs (every received row once). */
    readonly rows: number;
    readonly contributions: number;
    /** The pinned mode (docs/alg2/3-63-inside.md), its local demands over both batches and, for whole-and-parts, its targets. */
    readonly mode: "whole" | "whole-and-parts";
    readonly demands: number;
    readonly targets: number;
  };

/** One distinct entry: its global column, component name, exact question and checked results. */
export interface SharedEntryFields {
  readonly column: number;
  readonly name: string;
  readonly request: Request;
  /**
   * The strict DemandEntry (request, Coverage and IndividualResponse) of an entry with any strict
   * use, shared by all its strict uses; an entry used only by probes keeps its probe DemandEntry
   * (request and Coverage, docs/alg2/3-64-ready.md).
   */
  readonly demand: DemandEntry;
}

/** One logical use: its step, kind and local demand number. */
export interface SharedUse {
  readonly step: number;
  readonly kind: SharedKind;
  readonly demand: number;
}

const sealed = Symbol("shared run");
let construct: (state: SharedState) => SharedRun;
let open: (run: unknown) => SharedState;

/** A passed run of supplied reads and corrections. */
export class SharedRun {
  readonly #state: SharedState;
  private constructor(token: typeof sealed, state: SharedState) {
    if (token !== sealed) throw new TypeError("only acquireShared produces a SharedRun");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new SharedRun(sealed, state);
    open = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a SharedRun from acquireShared");
      return (run as SharedRun).#state;
    };
  }
}

/**
 * A program run with a correction (docs/alg2/3-46-handoff.md) seals its steps here, once every
 * demanded instruction has passed. Only the program runner holds the key.
 */
export function sealProgramShared(key: unknown, state: SharedState): SharedRun {
  requireProgramKey(key);
  return construct(state);
}

export function isSharedRun(x: unknown): x is SharedRun {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/** Runs the steps in order over one comparison (see the module comment). */
export function acquireShared(
  at: bigint | null,
  columns: readonly Column[],
  steps: readonly SharedStep[],
  meter: DemandsWork = new Meter(),
): SharedResult {
  const r = runShared(at, columns, steps, meter);
  if (!r.ok) return { ok: false, reason: r.reason, step: r.step };
  if (r.state === null) throw new Error("a run without a label returns its state");
  return { ok: true, run: construct(r.state) };
}

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the run`);
  return x === 0 ? 0 : x;
}

/** The number of steps. */
export function sharedSteps(run: SharedRun): number {
  return open(run).steps.length;
}

/** The number of distinct (column, q) entries. */
export function sharedEntries(run: SharedRun): number {
  return open(run).entries.length;
}

/** The number of logical uses. */
export function sharedUseCount(run: SharedRun): number {
  return open(run).useEntry.length;
}

/** Every column name in table order. */
export function sharedNames(run: SharedRun): string[] {
  return open(run).names.slice();
}

/** One step by direct access. A bad step throws RangeError. */
export function sharedStep(run: SharedRun, step: number): SharedStepFields {
  const s = open(run);
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") {
    return { kind: "read", index: x.index, keys: x.keys, slot: x.slot.slice(), names: x.names.slice(), demands: x.demands, read: x.read };
  }
  if (x.kind === "probe") {
    return { kind: "probe", index: x.index, keys: x.keys, slot: x.slot.slice(), names: x.names.slice(), demands: x.demands, reports: x.reports };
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

/**
 * The entry at one (step, kind, demand), by direct access. An unknown kind
 * throws TypeError; a step, a kind the step lacks or a demand outside it throws RangeError.
 */
export function sharedEntry(run: SharedRun, step: number, kind: SharedKind, demand: number): number {
  const s = open(run);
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

/** The local demand count of one (step, kind), zero for a kind the step lacks. */
export function sharedDemands(run: SharedRun, step: number, kind: SharedKind): number {
  const s = open(run);
  if (typeof kind !== "string" || !KINDS.includes(kind)) throw new TypeError("the kind is read, incoming, endpoint, source, discovery or probe");
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind === "read") return kind === "read" ? x.entries.length : 0;
  if (x.kind === "probe") return kind === "probe" ? x.entries.length : 0;
  if (x.kind === "discover") return kind === "discovery" ? x.discovery.length : 0;
  return kind === "read" || kind === "discovery" || kind === "probe" ? 0 : x[kind].length;
}

/** One entry's column, name, question and checked results. A bad entry throws RangeError. */
export function sharedEntryFields(run: SharedRun, entry: number): SharedEntryFields {
  const s = open(run);
  const e = s.entries[position(entry, s.entries.length, "an entry")]!;
  return { column: e.column, name: s.names[e.column]!, request: e.entry.request, demand: e.entry };
}

/** Every use of one entry in the order asked: batch order across the run. A fresh array. */
export function sharedUses(run: SharedRun, entry: number): SharedUse[] {
  const s = open(run);
  const e = position(entry, s.entries.length, "an entry");
  const out: SharedUse[] = [];
  for (let x = s.entryStart[e]!; x < s.entryStart[e + 1]!; x += 1) {
    const u = s.entryUses[x]!;
    out.push({ step: s.useStep[u]!, kind: KINDS[s.useKind[u]!]!, demand: s.useDemand[u]! });
  }
  return out;
}

/** Use u of the run in the order asked, with its entry. A bad position throws RangeError. */
export function sharedUse(run: SharedRun, use: number): SharedUse & { readonly entry: number } {
  const s = open(run);
  const u = position(use, s.useEntry.length, "a use");
  return { step: s.useStep[u]!, kind: KINDS[s.useKind[u]!]!, demand: s.useDemand[u]!, entry: s.useEntry[u]! };
}

// ---------------------------------------------------------------------------------------------
// Discoveries of a program run (docs/alg2/3-62-echoes.md). Local demand (visit × r + role) × |S| + j
// of a discovery step asks the visit's Ref at the role of typed position role, of component S[j].
// Every accessor is a direct lookup or a copy proportional to the requested list. A step that is
// not a discovery throws TypeError; a bad position RangeError.

function discoveryOf(run: SharedRun, step: number) {
  const s = open(run);
  const x = s.steps[position(step, s.steps.length, "a step")]!;
  if (x.kind !== "discover") throw new TypeError("the step is not a discovery");
  return x;
}

/** A fresh copy of the Ref of visit `visit`, in visit order. */
export function sharedDiscoveryVisit(run: SharedRun, step: number, visit: number): Uint8Array {
  const x = discoveryOf(run, step);
  return new Uint8Array(x.visits[position(visit, x.visits.length, "a visit")]!);
}

/** One local demand of a discovery: its visit, role position, slot position, response size, entry and run use. */
export interface SharedDiscoveryDemand {
  readonly demand: number;
  readonly visit: number;
  readonly role: number;
  readonly component: number;
  /** Rows of its own response; zero for a completed miss. */
  readonly rows: number;
  readonly entry: number;
  readonly use: number;
}

/** A whole discovery step; a whole-and-parts step throws TypeError. */
function wholeOf(run: SharedRun, step: number) {
  const x = discoveryOf(run, step);
  if (x.parts !== null) throw new TypeError("a whole-and-parts discovery: use the sharedParts accessors");
  return x;
}

function demandFields(x: ReturnType<typeof discoveryOf>, d: number): SharedDiscoveryDemand {
  const c = x.S.length;
  const component = d % c;
  const vr = (d - component) / c;
  const role = vr % x.roleCount;
  return Object.freeze({
    demand: d, visit: (vr - role) / x.roleCount, role, component, rows: x.sizes[d]!, entry: x.discovery[d]!, use: x.firstUse + d,
  });
}

/** The demand of visit, role and component by position. */
export function sharedDiscoveryAt(run: SharedRun, step: number, visit: number, role: number, component: number): SharedDiscoveryDemand {
  const x = wholeOf(run, step);
  const v = position(visit, x.visits.length, "a visit");
  const i = position(role, x.roleCount, "a role position");
  const j = position(component, x.S.length, "a component position");
  return demandFields(x, (v * x.roleCount + i) * x.S.length + j);
}

/** One local demand by number: its visit, role, component, size, entry and use. */
export function sharedDiscoveryDemand(run: SharedRun, step: number, demand: number): SharedDiscoveryDemand {
  const x = wholeOf(run, step);
  return demandFields(x, position(demand, x.discovery.length, "a demand"));
}

/**
 * The completed misses of a discovery: every local demand with an empty response, ascending, of
 * both indexes or only of `index` ("pointers" or "incoming"). A fresh array.
 */
export function sharedDiscoveryMisses(run: SharedRun, step: number, index?: "pointers" | "incoming"): number[] {
  const x = discoveryOf(run, step);
  if (index === undefined) return Array.from(x.misses);
  if (index !== "pointers" && index !== "incoming") throw new TypeError("the index is pointers or incoming");
  if (x.byIndex === null) return index === "incoming" ? Array.from(x.misses) : [];
  return x.byIndex[index].slice();
}

/** The (demand, local row) contributors of result row `row`, in demand order. A fresh array. */
export function sharedDiscoveryContributors(run: SharedRun, step: number, row: number): { readonly demand: number; readonly row: number }[] {
  const x = discoveryOf(run, step);
  const r = position(row, x.starts.length - 1, "a result position");
  const out: { demand: number; row: number }[] = [];
  for (let p = x.starts[r]!; p < x.starts[r + 1]!; p += 1) out.push(Object.freeze({ demand: x.pairDemands[p]!, row: x.pairRows[p]! }));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Whole-and-parts discoveries (docs/alg2/3-63-inside.md). Direct lookups over the stored ranges.

/** A position within a list: an integer, never −0. */
function strict(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || Object.is(x, -0) || x < 0 || x >= length) {
    throw new RangeError(`${what} must be an integer within the run`);
  }
  return x;
}

function partsOf(run: SharedRun, step: number) {
  const s = open(run);
  const x = s.steps[strict(step, s.steps.length, "a step")]!;
  if (x.kind !== "discover") throw new TypeError("the step is not a discovery");
  if (x.parts === null) throw new TypeError("a whole discovery: use the sharedDiscovery accessors");
  return { x, p: x.parts };
}

/** A tagged target: Ref(t) or Occurrence(t, position). */
export type SharedPartsTargetTag =
  | { readonly kind: "ref"; readonly ref: Uint8Array }
  | { readonly kind: "occurrence"; readonly ref: Uint8Array; readonly position: bigint };

/** One visit: its Ref, its first local demand, its demand count and its target count (the whole Ref and each exposed position). */
export interface SharedPartsVisit {
  readonly visit: number;
  readonly ref: Uint8Array;
  readonly first: number;
  readonly demands: number;
  readonly targets: number;
}

/** One visit of a whole-and-parts discovery by position. */
export function sharedPartsVisit(run: SharedRun, step: number, visit: number): SharedPartsVisit {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  return Object.freeze({
    visit: v, ref: new Uint8Array(x.visits[v]!), first: p.visitStarts[v]!, demands: p.visitStarts[v + 1]! - p.visitStarts[v]!,
    targets: p.targetStarts[v + 1]! - p.targetStarts[v]!,
  });
}

/** One target of a visit: 0 is the whole Ref, 1 + e the e-th exposed position in increasing order. */
export interface SharedPartsTarget {
  readonly visit: number;
  readonly target: number;
  /** The authored position, or null for the whole Ref. */
  readonly position: bigint | null;
  readonly tag: SharedPartsTargetTag;
  /** Every exposing (pointers demand, local row), in slot then row order; none for the whole Ref. */
  readonly contributors: { readonly demand: number; readonly row: number }[];
  /** The incoming demand of its first role and first component. */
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

/** Target `target` of visit `visit`. */
export function sharedPartsTarget(run: SharedRun, step: number, visit: number, target: number): SharedPartsTarget {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const t = strict(target, p.targetStarts[v + 1]! - p.targetStarts[v]!, "a target");
  return targetFields(x, p, v, t);
}

/** One local demand of a whole-and-parts discovery. */
export interface SharedPartsDemand {
  readonly demand: number;
  readonly index: "pointers" | "incoming";
  readonly visit: number;
  /** The visit's target of an incoming demand (0 for the whole Ref); null for pointers. */
  readonly target: number | null;
  /** The authored position of that target; null for the whole Ref or for pointers. */
  readonly position: bigint | null;
  /** The typed role position of an incoming demand; null for pointers. */
  readonly role: number | null;
  readonly component: number;
  /** Rows of its own response; zero for a completed miss. */
  readonly rows: number;
  readonly entry: number;
  readonly use: number;
}

function partsDemandFields(x: ReturnType<typeof partsOf>["x"], p: ReturnType<typeof partsOf>["p"], d: number): SharedPartsDemand {
  const w = x.S.length;
  const v = p.demandVisit[d]!;
  const offset = d - p.visitStarts[v]!;
  const common = { demand: d, visit: v, rows: x.sizes[d]!, entry: x.discovery[d]!, use: x.firstUse + d };
  if (offset < w) return Object.freeze({ ...common, index: "pointers" as const, target: null, position: null, role: null, component: offset });
  const o = offset - w;
  const component = o % w;
  const tr = (o - component) / w;
  const role = tr % x.roleCount;
  const target = (tr - role) / x.roleCount;
  return Object.freeze({ ...common, index: "incoming" as const, target, position: p.positions[p.targetStarts[v]! + target]!, role, component });
}

/** One local demand by number, of either index. */
export function sharedPartsDemand(run: SharedRun, step: number, demand: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  return partsDemandFields(x, p, strict(demand, x.discovery.length, "a demand"));
}

/** The pointers demand of a visit and component. */
export function sharedPartsPointers(run: SharedRun, step: number, visit: number, component: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const j = strict(component, x.S.length, "a component position");
  return partsDemandFields(x, p, p.visitStarts[v]! + j);
}

/** The incoming demand of a visit, target, typed role position and component. */
export function sharedPartsIncoming(run: SharedRun, step: number, visit: number, target: number, role: number, component: number): SharedPartsDemand {
  const { x, p } = partsOf(run, step);
  const v = strict(visit, x.visits.length, "a visit");
  const t = strict(target, p.targetStarts[v + 1]! - p.targetStarts[v]!, "a target");
  const i = strict(role, x.roleCount, "a role position");
  const j = strict(component, x.S.length, "a component position");
  const w = x.S.length;
  return partsDemandFields(x, p, p.visitStarts[v]! + w + (t * x.roleCount + i) * w + j);
}

/** The visit's target exposed by row `row` of a pointers demand. An incoming demand throws RangeError. */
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
