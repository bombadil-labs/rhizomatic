// Preflight and queue for whole and whole-and-parts discovery: spec/alg2/08-discovery.md §2.
import { PrefixBudget, prefixOctets, RequestWork, type ColumnPrefix } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { hasType, isValue, MAX_NODES, setSize, type Value, type ValueType } from "../value.ts";
import { reachedNodes } from "./value/discovery.ts";
import { distinctNames, readColumn, type Route } from "./acquire.ts";
import { DemandsWork } from "./demands.ts";
import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import { ResponseWork } from "./response.ts";
import type { Totals } from "./totals.ts";
import { latin1 } from "./octets.ts";
import { arrayLength } from "./host.ts";

export const MAX_DISCOVERY_COLUMNS = 1_024;

export const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
export const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };
export const POINTER_SET: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};

/** The discovery modes of 08 §2. */
export type DiscoveryMode = "whole" | "whole-and-parts";

export const demandsPerRef = (mode: DiscoveryMode, r: number, c: number): number =>
  mode === "whole" ? r * c : r === 0 ? 0 : c * (1 + r);

export function prepareDiscovery(seeds: unknown, roles: unknown, at: unknown, slot: unknown, meter: DemandsWork, totals: (dw: DemandsWork) => Totals,
  mode: DiscoveryMode = "whole", meterOf: (m: DemandsWork) => DiscoverWork = DemandsWork.discoverMeter) {
  if (!isValue(seeds)) throw new TypeError("the seeds must be a checked Value");
  if (!isValue(roles)) throw new TypeError("the roles must be a checked Value");
  const dw = meterOf(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  if (!hasType(seeds, SEEDS_T, vw)) throw new TypeError("the seeds must be a Set({ref Ref})");
  if (!hasType(roles, ROLES_T, vw)) throw new TypeError("the roles must be a Set({role Text})");
  DiscoverWork.call(dw);
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");

  // The slot length, then the seed product, before any entry.
  if (!Array.isArray(slot)) throw new TypeError("the slot must be an array of columns");
  const c = arrayLength(slot);
  if (c > MAX_DISCOVERY_COLUMNS) throw new ExecutionLimit(`a slot has more than ${MAX_DISCOVERY_COLUMNS} columns`);
  const s = setSize(seeds);
  const r = setSize(roles);
  const t = totals(meter);
  // Each factor is bounded by a Set or slot limit, so the product is exact below 2^53. Nothing is allocated for it.
  const seedProduct = s * demandsPerRef(mode, r, c);
  t.demands(seedProduct);
  DiscoverWork.reserve(dw, seedProduct);
  if (c === 0) throw new TypeError("a slot names at least one column");

  // Each own entry once, in slot order: name, coordinates, cutoffs and clock, then the functions.
  const requests = new RequestWork(vw);
  const budget = new PrefixBudget();
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const cutoffsBefore = budget.cutoffs;
    const read = readColumn(slot, j, at as bigint | null, budget, requests, true);
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
    DiscoverWork.column(dw, budget.cutoffs - cutoffsBefore, prefixOctets(read.prefix));
  }
  distinctNames(names);
  return { seeds: seeds as Value, roles: roles as Value, r, c, names: Object.freeze(names), prefixes, routes, requests, totals: t, dw };
}

export function sortPositions(positions: readonly number[], meter: DiscoverWork): number[] {
  const items = positions.slice();
  const scratch = new Array<number>(items.length);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    let i = lo;
    let j = mid;
    let k = lo;
    while (i < mid && j < hi) {
      DiscoverWork.positionComparison(meter);
      scratch[k++] = items[i]! < items[j]! ? items[i++]! : items[j++]!;
    }
    while (i < mid) scratch[k++] = items[i++]!;
    while (j < hi) scratch[k++] = items[j++]!;
    for (k = lo; k < hi; k += 1) items[k] = scratch[k]!;
  };
  sort(0, items.length);
  return items;
}

export class Frontier {
  readonly #marked = new Set<string>();
  readonly #queue: Uint8Array[] = [];
  readonly #found: Uint8Array[] = [];
  readonly #reserve: () => void;
  readonly #meter: DiscoverWork;
  #next = 0;

  constructor(seeds: readonly Uint8Array[], reserve: () => void, meter: DiscoverWork) {
    this.#reserve = reserve;
    this.#meter = meter;
    for (const ref of seeds) {
      DiscoverWork.seed(meter);
      this.#marked.add(latin1(ref));
      this.#queue.push(ref);
    }
  }

  /** Every Ref marked so far, seeds first. */
  get size(): number { return this.#marked.size; }
  /** The Refs marked after the seeds, in order of first encounter. */
  get found(): readonly Uint8Array[] { return this.#found; }

  /** Mark one encountered Ref. A new one is reserved, then queued. */
  encounter(ref: Uint8Array): boolean {
    DiscoverWork.mark(this.#meter);
    const k = latin1(ref);
    if (this.#marked.has(k)) return false;
    if (reachedNodes(this.#marked.size + 1) > MAX_NODES) throw new ExecutionLimit(`a reached set exceeds ${MAX_NODES} expanded nodes`);
    this.#reserve();
    this.#marked.add(k);
    this.#queue.push(ref);
    this.#found.push(ref);
    DiscoverWork.enqueue(this.#meter);
    return true;
  }

  /** The next Ref to visit, or null when every reached Ref has had its turn. */
  next(): Uint8Array | null {
    return this.#next < this.#queue.length ? this.#queue[this.#next++]! : null;
  }
}

export function walkLinks(seeds: readonly string[], links: (name: string) => readonly string[], guard: number): {
  readonly visits: readonly string[];
  readonly occurrences: readonly (readonly [string, string])[];
} {
  const enc = (x: string) => new Uint8Array(Buffer.from(x, "latin1"));
  const dec = (b: Uint8Array) => Buffer.from(b).toString("latin1");
  const frontier = new Frontier(seeds.map(enc), () => {}, new DiscoverWork(new ImpliedWork()));
  const visits: string[] = [];
  const occurrences: [string, string][] = [];
  for (let t = frontier.next(); t !== null; t = frontier.next()) {
    if (visits.length >= guard) throw new Error("the walk exceeded its guard");
    const name = dec(t);
    visits.push(name);
    for (const citer of links(name)) {
      occurrences.push([name, citer]);
      frontier.encounter(enc(citer));
    }
  }
  return { visits, occurrences };
}

/** The local ceiling on entries of one slot of a correction with endpoints, inclusive. */
export const MAX_SLOT_POSITIONS = 1_024;

function readSlot(slot: unknown, columns: number, what: string): readonly number[] {
  if (!Array.isArray(slot)) throw new TypeError(`${what} must be an array of column positions`);
  const w = arrayLength(slot);
  if (w > MAX_SLOT_POSITIONS) throw new ExecutionLimit(`${what} has more than ${MAX_SLOT_POSITIONS} entries`);
  if (w === 0) throw new TypeError(`${what} names at least one column`);
  const out: number[] = [];
  const seen = new Set<number>();
  for (let x = 0; x < w; x += 1) {
    if (!Object.hasOwn(slot, x)) throw new TypeError(`an entry of ${what} is missing`);
    const v: unknown = slot[x];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= columns) {
      throw new TypeError(`an entry of ${what} must be a position in the column array`);
    }
    if (seen.has(v)) throw new TypeError(`${what} names each column once`);
    seen.add(v);
    out.push(v === 0 ? 0 : v);
  }
  return Object.freeze(out);
}

export function prepareEndpoints(seeds: unknown, roles: unknown, at: unknown, columns: unknown, slotS: unknown, slotH: unknown, slotP: unknown,
  meter: DemandsWork, totals: (dw: DemandsWork) => Totals, meterOf: (m: DemandsWork) => DiscoverWork) {
  if (!isValue(seeds)) throw new TypeError("the seeds must be a checked Value");
  if (!isValue(roles)) throw new TypeError("the roles must be a checked Value");
  const dw = meterOf(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  if (!hasType(seeds, SEEDS_T, vw)) throw new TypeError("the seeds must be a Set({ref Ref})");
  if (!hasType(roles, ROLES_T, vw)) throw new TypeError("the roles must be a Set({role Text})");
  DiscoverWork.call(dw);
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");

  // The column count, then the three slots in order, each length before its entries.
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  if (c > MAX_DISCOVERY_COLUMNS) throw new ExecutionLimit(`a correction has more than ${MAX_DISCOVERY_COLUMNS} columns`);
  const S = readSlot(slotS, c, "the slot S");
  const H = readSlot(slotH, c, "the slot H");
  const P = readSlot(slotP, c, "the slot P");

  // The seed reservation before any column entry: each seed's incoming demands in S.
  const s = setSize(seeds);
  const r = setSize(roles);
  const t = totals(meter);
  const seedProduct = s * r * S.length; // each factor bounded by a Set or slot limit: exact below 2^53
  t.demands(seedProduct);
  DiscoverWork.reserve(dw, seedProduct);

  // Each own column once, in array order. Only a referenced column is asked for its answer function.
  const referenced = new Set<number>([...S, ...H, ...P]);
  const requests = new RequestWork(vw);
  const budget = new PrefixBudget();
  const names: string[] = [];
  const prefixes: ColumnPrefix[] = [];
  const routes: Route[] = [];
  for (let j = 0; j < c; j += 1) {
    const cutoffsBefore = budget.cutoffs;
    const read = readColumn(columns, j, at as bigint | null, budget, requests, referenced.has(j));
    names.push(read.name);
    prefixes.push(read.prefix);
    routes.push(read.route);
    DiscoverWork.column(dw, budget.cutoffs - cutoffsBefore, prefixOctets(read.prefix));
  }
  distinctNames(names);
  return { seeds: seeds as Value, roles: roles as Value, r, c, S, H, P, names: Object.freeze(names), prefixes, routes, requests, totals: t, dw };
}

/** Packed ranges for whole-and-parts discovery: visitStarts gives pointers then incoming demands;
 * targetStarts gives whole Ref (positions[x] = null) then exposed positions; exposeStarts gives exposing (demand, row) pairs. */
export interface PartsRanges {
  readonly visitStarts: Uint32Array;
  readonly targetStarts: Uint32Array;
  readonly positions: readonly (bigint | null)[];
  readonly exposeStarts: Uint32Array;
  readonly exposeDemands: Uint32Array;
  readonly exposeRows: Uint32Array;
}

export interface PartsState extends PartsRanges {
  readonly rowStarts: Uint32Array;
  readonly rowTargets: Uint32Array;
  readonly demandVisit: Uint32Array;
}

/** Inverts exposing links in one pass; each pointers row appears once as a contributor, so no sort is needed. */
export function indexParts(r: PartsRanges, width: number, sizes: Uint32Array): PartsState {
  const visits = r.visitStarts.length - 1;
  const demandVisit = new Uint32Array(sizes.length);
  const rowStarts = new Uint32Array(visits * width + 1);
  const rowTargets = new Uint32Array(r.exposeRows.length);
  let next = 0;
  for (let v = 0; v < visits; v++) {
    const first = r.visitStarts[v]!;
    demandVisit.fill(v, first, r.visitStarts[v + 1]!);
    for (let j = 0; j < width; j++) {
      rowStarts[v * width + j] = next;
      next += sizes[first + j]!;
    }
    for (let t = r.targetStarts[v]!; t < r.targetStarts[v + 1]!; t++) {
      for (let i = r.exposeStarts[t]!; i < r.exposeStarts[t + 1]!; i++) {
        const member = r.exposeDemands[i]! - first;
        rowTargets[rowStarts[v * width + member]! + r.exposeRows[i]!] = t;
      }
    }
  }
  if (next !== rowTargets.length) throw new Error("every pointers row exposes one target");
  rowStarts[visits * width] = next;
  return Object.freeze({ ...r, demandVisit, rowStarts, rowTargets });
}

export function partitionMisses(parts: PartsState | null, width: number, misses: Uint32Array | readonly number[]) {
  if (parts === null) return null;
  const pointers: number[] = [];
  const incoming: number[] = [];
  for (const d of misses) {
    const first = parts.visitStarts[parts.demandVisit[d]!]!;
    (d - first < width ? pointers : incoming).push(d);
  }
  return Object.freeze({ pointers: Object.freeze(pointers), incoming: Object.freeze(incoming) });
}
