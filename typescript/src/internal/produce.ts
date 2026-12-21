// A Basis produced from one authorized success (spec/alg2/14-basis.md §§1–2) under the local
// policy of docs/alg2/4-10-produce-basis.md. ../produce.ts holds the public exports; the driver
// that binds and executes lives in ./calls.ts, which alone holds the key this module checks. The
// sealed links, their constructor, the assembly and the limits a test lowers never leave here.
//
// The assembly takes the parts of one successful run that the Basis keeps, already selected by the
// driver: the root pin, every selected publication, the clock, the demanded arguments, the root
// slots, the changed bindings at demanded calls, the distinct run entries with their strict
// DemandEntry (a probe DemandEntry for an entry used only by probes, docs/alg2/3-64-ready.md) and the
// two result records of the Candidates observation. It orders the entries,
// bounds and sizes the whole item before allocating it, writes it once and hands the bytes to the
// default Basis reader, which checks them, hashes them once and seals the item.

import type { DemandEntry } from "../demands.ts";
import { requestQuestion, prefixItems, type ColumnPrefix } from "../request.ts";
import { ExecutionLimit, Writer } from "../restricted.ts";
import { encodeValuePair, labelOrder, MAX_NODES, MAX_TYPE_LEVELS, sizeSegments, ValueWork, type RecordField, type Segment, type Value } from "../value.ts";
import { BASIS_LIMITS, BasisWork, basisRequest, decodeBasisWith, loweredBasis, type BasisItem, type BasisLimits } from "./basis.ts";
import { requireCallsKey } from "./calls.ts";
import { coverageIssuers, responseValue } from "./decisions.ts";
import { RootWork } from "./root.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of a produced item: exactly the 4.9 reader's (BASIS_LIMITS), which checks
 * it last. Read at call time: this module and ./basis.ts are in one import cycle.
 */
export type ProduceLimits = BasisLimits;
/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredProduce(limits: unknown): ProduceLimits {
  return limits === BASIS_LIMITS ? BASIS_LIMITS : loweredBasis(limits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    executions: 0, bases: 0,
    parameters: 0, arguments: 0, changed: 0, restrictions: 0,
    entries: 0, issuers: 0, nameOctets: 0, keyOctets: 0, tripleComparisons: 0, tripleOctets: 0,
    links: 0, lookups: 0, positions: 0,
    pairs: 0, pairNodes: 0, fractions: 0, sizedOctets: 0, writtenOctets: 0,
    commitmentChecks: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let rootOfMeter: (meter: ProduceWork) => RootWork;
let valueOfMeter: (meter: ProduceWork) => ValueWork;
let basisOfMeter: (meter: ProduceWork) => BasisWork;

/**
 * Counts of executions that produce a Basis. It only accumulates; every allowance belongs to one
 * execution. The binding, the root and the whole execution count on root (its program holds every
 * execution count of ./program.ts); key encoding and the sizing of the item on value; the final
 * check of each item by the default reader, its one whole-item hash and its commitments included,
 * on basis. Nothing a caller reads changes a check.
 */
export class ProduceWork {
  readonly #counts = counters();
  readonly #root = new RootWork();
  readonly #value = new ValueWork();
  readonly #basis = new BasisWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a ProduceWork");
      return (meter as ProduceWork).#counts;
    };
    rootOfMeter = (meter) => meter.#root;
    valueOfMeter = (meter) => meter.#value;
    basisOfMeter = (meter) => meter.#basis;
  }

  /** The root binding and, on its program, the binding walk and the execution. */
  get root() { return this.#root; }
  /** Typed work of encoding keys for ordering and of sizing and writing the item. */
  get value() { return this.#value; }
  /** The default reader's check of each assembled item, and the projections it performs. */
  get basis() { return this.#basis; }
  /** Executions begun after the meter, selection and batch flag passed; items sealed. */
  get executions() { return this.#counts.executions; }
  get bases() { return this.#counts.bases; }
  /** Root parameters and static value dependencies examined, then arguments kept. */
  get parameters() { return this.#counts.parameters; }
  get arguments() { return this.#counts.arguments; }
  /** Selection of restrictions: changed bindings examined and those kept at demanded calls. */
  get changed() { return this.#counts.changed; }
  get restrictions() { return this.#counts.restrictions; }
  /** Distinct entries, issuer appearances and the octets of the key pairs prepared once for ordering. */
  get entries() { return this.#counts.entries; }
  get issuers() { return this.#counts.issuers; }
  /** UTF-8 octets prepared for distinct requested columns. */
  get nameOctets() { return this.#counts.nameOctets; }
  get keyOctets() { return this.#counts.keyOctets; }
  /** Comparisons of two triples while ordering and the name, index and key octets they examined. */
  get tripleComparisons() { return this.#counts.tripleComparisons; }
  get tripleOctets() { return this.#counts.tripleOctets; }
  /** Link entries sealed (two per entry), position lookups and positions examined by them. */
  get links() { return this.#counts.links; }
  get lookups() { return this.#counts.lookups; }
  get positions() { return this.#counts.positions; }
  /** Embedded pairs sized, their expanded nodes and the fraction units a fresh reader spends. */
  get pairs() { return this.#counts.pairs; }
  get pairNodes() { return this.#counts.pairNodes; }
  get fractions() { return this.#counts.fractions; }
  /** Octets measured (up to a crossing) and written. */
  get sizedOctets() { return this.#counts.sizedOctets; }
  get writtenOctets() { return this.#counts.writtenOctets; }
  /** Entry forms and commitments compared with the agreed coverage after the final read, one per entry. */
  get commitmentChecks() { return this.#counts.commitmentChecks; }

  /** An independent snapshot of this meter's own counts; root, value and basis give theirs. */
  toJSON() {
    return { ...this.#counts };
  }
}

/** The meter's parts, for the driver alone: its counts are private to this module and ./calls.ts. */
export function produceMeter(key: unknown, meter: unknown): { readonly counts: Counters; readonly root: RootWork; readonly value: ValueWork; readonly basis: BasisWork } {
  requireCallsKey(key);
  const counts = countsOf(meter);
  const m = meter as ProduceWork;
  return { counts, root: rootOfMeter(m), value: valueOfMeter(m), basis: basisOfMeter(m) };
}

// ---------------------------------------------------------------------------------------------
// The links

interface LinkState {
  /** The run entry at each table position, and the table position of each run entry. */
  readonly entryAt: Int32Array;
  readonly positionOf: Int32Array;
}

const sealedLinks = Symbol("basis links");
let constructLinks: (state: LinkState) => BasisLinks;
let openLinks: (x: unknown) => LinkState | null;

/**
 * The local links of one produced Basis (docs/alg2/4-10-produce-basis.md): a permutation between
 * zero-based table positions and the distinct entries of the run, numbered by first use, and its
 * inverse. They belong to the local caller beside the run. Neither the Basis, the observation nor
 * a portable result refers to them. Immutable.
 */
export class BasisLinks {
  readonly #state: LinkState;
  private constructor(token: typeof sealedLinks, state: LinkState) {
    if (token !== sealedLinks) throw new TypeError("only a Basis production issues links");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructLinks = (state) => new BasisLinks(sealedLinks, state);
    openLinks = (x) => (typeof x === "object" && x !== null && #state in x ? (x as BasisLinks).#state : null);
  }
}

function linksOf(x: unknown): LinkState {
  const s = openLinks(x);
  if (s === null) throw new TypeError("expected BasisLinks");
  return s;
}
function lookup(links: unknown, i: unknown, meter: unknown, table: "entryAt" | "positionOf"): number {
  const counts = countsOf(meter);
  const s = linksOf(links);
  const a = s[table];
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= a.length) throw new RangeError("a position is within the table");
  counts.lookups++;
  counts.positions++;
  return a[i]!;
}

/** Whether x is a genuine link handle. Reads no caller-defined property. */
export function isBasisLinks(x: unknown): x is BasisLinks { return openLinks(x) !== null; }
/** The number of table positions, equal to the number of distinct run entries. */
export function linkCount(links: BasisLinks): number { return linksOf(links).entryAt.length; }
/** The run entry, numbered by first use, behind table position p. One position examined. */
export function linkEntry(links: BasisLinks, p: number, meter: ProduceWork = new ProduceWork()): number {
  return lookup(links, p, meter, "entryAt");
}
/** The table position of run entry e. One position examined. */
export function linkPosition(links: BasisLinks, e: number, meter: ProduceWork = new ProduceWork()): number {
  return lookup(links, e, meter, "positionOf");
}

// ---------------------------------------------------------------------------------------------
// The assembly

/** The parts of one successful run that a Basis keeps, selected by the driver. */
export interface BasisParts {
  readonly pin: Uint8Array;
  readonly publications: readonly { readonly path: readonly bigint[]; readonly ref: Uint8Array }[];
  readonly at: bigint | null;
  /** Demanded root parameters in strictly increasing ordinal order, each with its argument. */
  readonly args: readonly { readonly ordinal: number; readonly value: Value }[];
  readonly columns: readonly { readonly name: string; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions in declaration order. */
  readonly slots: readonly (readonly number[])[];
  /** The changed bindings at demanded calls, in call path then child slot order. */
  readonly restrictions: readonly {
    readonly path: readonly number[];
    readonly slot: number;
    readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  }[];
  /** The distinct run entries by number: the table column and the strict DemandEntry, or the probe one of a probe-only entry. */
  readonly entries: number;
  readonly entry: (e: number) => { readonly column: number; readonly demand: DemandEntry };
  /** The answer and designated fields of the Candidates observation, in any order. */
  readonly outputs: readonly RecordField[];
  readonly candidates: readonly RecordField[];
}

const utf8 = new TextEncoder();
/** The array head of a Basis, the domain, the generation and the profile. */
const ENVELOPE = new Writer().head(4, 12).text("rhizomatic.basis").head(0, 2).text("preview.1").finish();

/** One request entry, prepared once: its sort triple, its issuers and its response. */
export interface Prepared {
  readonly entry: number;
  readonly name: Uint8Array;
  readonly index: Uint8Array;
  readonly keyBytes: Uint8Array;
  readonly key: Value;
  readonly issuers: readonly { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: number;
  /** The agreed commitment, null for an unavailable report (only a probe-only entry can have one). */
  readonly digest: Uint8Array | null;
  /**
   * The response pair of an entry with any strict use; null for an entry used only by probes, which
   * retains exactly its digest or null (docs/alg2/3-64-ready.md, "Three response forms").
   */
  readonly response: Value | null;
}

/** Unsigned octet order of two byte strings, a proper prefix first. Charges the octets examined. */
function compareOctets(a: Uint8Array, b: Uint8Array, c: Counters): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i += 1;
  c.tripleOctets += i < n ? i + 1 : i;
  if (i < n) return a[i]! - b[i]!;
  return a.length - b.length;
}

/** 14 §2: name, then index, both in Text order (unsigned UTF-8), then the complete encoded key pair. */
function compareTriples(a: Prepared, b: Prepared, c: Counters): number {
  c.tripleComparisons++;
  return compareOctets(a.name, b.name, c) || compareOctets(a.index, b.index, c) || compareOctets(a.keyBytes, b.keyBytes, c);
}

/**
 * A bottom-up balanced merge sort of the prepared entries. Each comparison is charged to the entry
 * taken, so one round examines at most N + B octets, B the total triple octets, and there are
 * ceil(log2 N) rounds. Two equal triples at distinct run entries are a defect of this witness.
 */
function order(xs: Prepared[], c: Counters): Prepared[] {
  let a = xs;
  let b: Prepared[] = new Array(xs.length);
  for (let width = 1; width < a.length; width *= 2) {
    for (let lo = 0; lo < a.length; lo += 2 * width) {
      const mid = Math.min(lo + width, a.length);
      const hi = Math.min(lo + 2 * width, a.length);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        const s = compareTriples(a[i]!, a[j]!, c);
        if (s === 0) throw new Error("two distinct run entries have the same name, index and key");
        b[k++] = s < 0 ? a[i++]! : a[j++]!;
      }
      while (i < mid) b[k++] = a[i++]!;
      while (j < hi) b[k++] = a[j++]!;
    }
    [a, b] = [b, a];
  }
  return a;
}

/**
 * Prepare, order, bound, write and check one Basis (14 §§1–2). Request counts are checked before
 * any entry is prepared, issuer counts before each list; the whole item is sized against the
 * remaining ceilings before its buffer exists; the default reader then checks and seals the bytes
 * with its own fresh budget. A refusal of those bytes, or a strict commitment that differs from
 * the agreed coverage digest, is a defect of this witness and throws Error.
 */
export function assembleBasis(key: unknown, parts: BasisParts, limits: ProduceLimits, meter: unknown): {
  readonly basis: BasisItem; readonly links: BasisLinks;
  /** The prepared entries in table order, for the Replay producer of ./retain.ts behind the same key. */
  readonly order: readonly Prepared[];
} {
  requireCallsKey(key);
  const { counts: c, value: vm, basis: bm } = produceMeter(key, meter);
  const n = parts.entries;
  if (n > limits.requests) throw new ExecutionLimit(`a Basis exceeds ${limits.requests} request entries`);
  let appearances = 0;
  // A long name can recur on every key. Keep one encoding per requested column,
  // including when the repeated names alone would take the item over its limit.
  const names = new Map<number, Uint8Array>();
  const prepared: Prepared[] = [];
  for (let e = 0; e < n; e += 1) {
    const { column, demand } = parts.entry(e);
    // docs/alg2/3-64-ready.md: an entry with any strict use is strict, even after a probe; one used
    // only by probes keeps its probe DemandEntry. A delivery never promotes a probe.
    c.entries++;
    const cov = coverageIssuers(demand.coverage);
    if (cov.issuers.length > limits.issuers) throw new ExecutionLimit(`a Basis entry exceeds ${limits.issuers} issuers`);
    if (cov.issuers.length > limits.issuerAppearances - appearances) throw new ExecutionLimit(`a Basis exceeds ${limits.issuerAppearances} issuer appearances`);
    appearances += cov.issuers.length;
    c.issuers += cov.issuers.length;
    if (demand.mode === "strict" && cov.digest === null) throw new Error("a strict use has complete coverage");
    const q = requestQuestion(demand.request);
    const keyBytes = encodeValuePair(q.key, vm).bytes;
    c.keyOctets += keyBytes.length;
    let name = names.get(column);
    if (name === undefined) {
      name = utf8.encode(parts.columns[column]!.name);
      names.set(column, name);
      c.nameOctets += name.length;
    }
    prepared.push(Object.freeze({
      entry: e, name, index: utf8.encode(q.index), keyBytes, key: q.key,
      issuers: cov.issuers, qualification: cov.qualification, digest: cov.digest,
      response: demand.mode === "strict" ? responseValue(demand.response).value : null,
    }));
  }
  const ordered = order(prepared, c);

  // The item, in order: raw octets and typed pieces.
  const segments: Segment[] = [];
  let w = new Writer();
  const flush = () => {
    const bytes = w.finish();
    if (bytes.length > 0) segments.push(bytes);
    w = new Writer();
  };
  const raw = (b: Uint8Array) => {
    flush();
    segments.push(b);
  };
  const typed = (s: Segment) => {
    flush();
    segments.push(s);
  };
  raw(ENVELOPE);
  w.stableBstr(parts.pin);
  w.head(4, parts.publications.length);
  for (const p of parts.publications) {
    w.head(4, 2).head(4, p.path.length);
    for (const o of p.path) w.integer(o);
    w.stableBstr(p.ref);
  }
  w.optionalInteger(parts.at);
  w.head(4, parts.args.length);
  for (const a of parts.args) {
    w.head(4, 2).head(0, a.ordinal);
    typed({ pair: a.value, aggregate: 0 });
  }
  const scopes = new Map<number, { readonly source: Uint8Array; readonly scope: Uint8Array }>();
  const items = (j: number) => {
    let x = scopes.get(j);
    if (x === undefined) {
      const it = prefixItems(parts.columns[j]!.prefix);
      x = { source: it.source, scope: it.scope };
      scopes.set(j, x);
    }
    return x;
  };
  w.head(4, parts.slots.length);
  for (const slot of parts.slots) {
    w.head(4, slot.length);
    for (const j of slot) {
      const { source, scope } = items(j);
      w.head(4, 4).text(parts.columns[j]!.name);
      raw(source);
      raw(scope);
    }
  }
  w.head(4, parts.restrictions.length);
  for (const r of parts.restrictions) {
    w.head(4, 3).head(4, r.path.length);
    for (const k of r.path) w.head(0, k);
    w.head(0, r.slot).head(4, r.retained.length);
    for (const [i, j, narrowed] of r.retained) {
      if (!narrowed) {
        w.head(4, 1).head(0, i);
        continue;
      }
      w.head(4, 4).head(0, i).text(parts.columns[j]!.name);
      raw(items(j).scope);
    }
  }
  w.head(4, ordered.length);
  for (const q of ordered) {
    // Name and index as Text: the UTF-8 octets prepared for ordering.
    w.head(4, 6).head(3, q.name.length);
    raw(q.name);
    w.head(3, q.index.length);
    raw(q.index);
    typed({ pair: q.key, aggregate: 1 });
    w.head(4, q.issuers.length);
    for (const x of q.issuers) w.head(4, 2).stableBstr(x.key).simple(x.spoke ? 0xf5 : 0xf4);
    w.head(0, q.qualification);
    // 14 §2: the full pair for a strict use, a miss included; otherwise exactly the digest or null.
    if (q.response !== null) typed({ pair: q.response, aggregate: 1 });
    else if (q.digest !== null) w.stableBstr(q.digest);
    else w.simple(0xf6);
  }
  const sort = (fields: readonly RecordField[]) => {
    const out = fields.slice();
    out.sort((a, b) => labelOrder(a.label, b.label, vm));
    return out;
  };
  typed({ record: sort(parts.outputs) });
  typed({ record: sort(parts.candidates) });
  flush();

  const sized = sizeSegments(segments, {
    octets: limits.octets, levels: MAX_TYPE_LEVELS, pairNodes: MAX_NODES, aggregates: [limits.argumentNodes, limits.requestNodes],
  }, vm, {
    pair: (nodes) => {
      c.pairs++;
      c.pairNodes += nodes;
    },
    measured: (octets, units) => {
      c.sizedOctets += octets;
      c.fractions += units;
    },
  });
  const bytes = sized.write();
  c.writtenOctets += bytes.length;
  const read = decodeBasisWith(bytes, undefined, bm, limits);
  if (!read.ok) throw new Error(`an assembled Basis gave ${read.reason}`);
  ordered.forEach((q, i) => {
    c.commitmentChecks++;
    const r = basisRequest(read.basis, i).response;
    const form = q.response !== null ? "rows" : q.digest !== null ? "commitment" : "unavailable";
    if (r.form !== form) throw new Error("a request entry does not keep its form");
    if (r.form !== "unavailable" && !sameDigest(r.commitment, q.digest!)) throw new Error("a response does not restore the agreed commitment");
  });
  const entryAt = new Int32Array(n);
  const positionOf = new Int32Array(n);
  ordered.forEach((q, i) => {
    entryAt[i] = q.entry;
    positionOf[q.entry] = i;
  });
  c.links += 2 * n;
  c.bases++;
  return Object.freeze({ basis: read.basis, links: constructLinks(Object.freeze({ entryAt, positionOf })), order: Object.freeze(ordered) });
}

function sameDigest(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}
