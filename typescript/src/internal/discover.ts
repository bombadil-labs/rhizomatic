// Preflight and the queue of whole discovery (docs/alg2/3-26-whole.md, spec/alg2/08-discovery.md
// §2). Only ./decisions.ts can turn the visits into checked handles.
import { PrefixBudget, prefixOctets, RequestWork, type ColumnPrefix } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { hasType, isValue, MAX_NODES, reachedNodes, setSize, type Value, type ValueType } from "../value.ts";
import { arrayLength, distinctNames, readColumn, type Route } from "./acquire.ts";
import { DemandsWork } from "./demands.ts";
import { DiscoverWork } from "./discover-work.ts";
import { ImpliedWork } from "./implied.ts";
import { ResponseWork } from "./response.ts";
import type { Totals } from "./totals.ts";

/** The local ceiling on slot columns, inclusive. A private execution policy, not a wire rule. */
export const MAX_DISCOVERY_COLUMNS = 1_024;

const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };

/**
 * The whole input before any call out (3.26 §2): the seed and role handles, the meter, the exact
 * schemas Set({ref Ref}) and Set({role Text}), the clock, then the slot length, the seed product
 * s × r × c against the shared demand total, then each column once in slot order, its answer
 * function included, and the distinct names. Every check runs even for an empty operand.
 */
export function prepareDiscovery(seeds: unknown, roles: unknown, at: unknown, slot: unknown, meter: DemandsWork, totals: (dw: DemandsWork) => Totals) {
  if (!isValue(seeds)) throw new TypeError("the seeds must be a checked Value");
  if (!isValue(roles)) throw new TypeError("the roles must be a checked Value");
  const dw = DemandsWork.discoverMeter(meter); // the private brand before reading caller fields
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
  t.demands(s * r * c); // r × c for every seed, checked together; never charged again
  DiscoverWork.reserve(dw, s * r * c);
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
  return { seeds: seeds as Value, roles: roles as Value, r, c, names: Object.freeze(names), prefixes, routes, requests, totals: t };
}

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

/**
 * The queue of one discovery. Seeds are marked on entry, in the given order. Each later Ref is
 * marked at its first encounter only, after `reserve` charges its demands; the reached Set's room
 * is checked at the same time. A keyed visited set keeps the work linear in reached Refs.
 */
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

/**
 * The same queue over abstract links: a test seam for symbolic graphs, such as a cycle, that no
 * real Ref can form. `links` gives the citing names of a visited name in order. Returns the visit
 * order and every occurrence, edges to already reached names included. Produces no handle.
 */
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

