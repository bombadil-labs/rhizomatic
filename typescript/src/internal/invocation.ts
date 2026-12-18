// Standalone invocation and call identities (spec/alg2/13-invocations.md §§1–4) under the local
// policy of docs/alg2/4-5-invocation-items.md. ../invocation.ts holds the public exports. The
// sealed state, its constructor and the limits a test lowers never leave this module.
//
// An InvocationIdentity is one checked item of either domain: its kind, its exact bytes, their
// SHA-256 and every decoded field. It is a claim about a run. Nothing here reconstructs, admits,
// authorizes or executes anything, and nothing makes an identity from host records.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { equal, ExecutionLimit, framed, Reader, Work } from "../restricted.ts";
import { readEmbeddedPair, ValueWork, type Value } from "../value.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceilings of one item, inclusive. They bound work here and add no wire rule. */
export interface InvocationLimits {
  /** Octets of the whole item, envelope included. */
  readonly octets: number;
  /** Arguments of one item. */
  readonly arguments: number;
  /** Expanded type plus payload nodes across all arguments of one item. */
  readonly argumentNodes: number;
  /** Outputs and candidates together. */
  readonly selections: number;
  readonly publications: number;
  /** Root slots. */
  readonly slots: number;
  /** Component appearances across all root slots. */
  readonly components: number;
  readonly restrictions: number;
  /** Ordinals across every publication path and restriction path. */
  readonly pathOrdinals: number;
  /** Retained entries across all restrictions. */
  readonly retained: number;
  /** Cutoff triples across every component and narrowing. */
  readonly cutoffs: number;
}

export const INVOCATION_LIMITS: InvocationLimits = Object.freeze({
  octets: 16_777_216,
  arguments: 64,
  argumentNodes: 262_144,
  selections: 64,
  publications: 1_024,
  slots: 64,
  components: 1_024,
  restrictions: 1_024,
  pathOrdinals: 16_384,
  retained: 16_384,
  cutoffs: 65_536,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredInvocation(limits: unknown): InvocationLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(INVOCATION_LIMITS) as (keyof InvocationLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > INVOCATION_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as InvocationLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

export function counters() {
  return {
    items: 0, roots: 0, calls: 0, inputOctets: 0, copiedOctets: 0,
    framedOctets: 0, framedItems: 0, pairScans: 0, pairScanOctets: 0, hashes: 0, hashedOctets: 0,
    arguments: 0, argumentNodes: 0,
    typeNodes: 0, valueNodes: 0, typeChecks: 0, valueComparisons: 0, valueComponents: 0, valueOctets: 0, valueWidths: 0, fractions: 0,
    publications: 0, importOrdinals: 0, callOrdinals: 0, selected: 0, designated: 0,
    slots: 0, components: 0, restrictions: 0, retained: 0, narrowings: 0, cutoffs: 0,
    integerOctets: 0, orderComparisons: 0, disjointSteps: 0,
    nameChecks: 0, nameOctets: 0, nameBranches: 0, nameComparedOctets: 0, componentComparisons: 0, comparedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;

/**
 * Counts of reading identities. It only accumulates. Each item gets its own Work and ValueWork,
 * hence a fresh fraction budget and fresh allowances, and their counts are added here when the
 * item ends, even when it stops at a fault or a limit. Nothing a caller reads changes a check.
 */
export class InvocationWork {
  readonly #counts = counters();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be an InvocationWork");
      return (meter as InvocationWork).#counts;
    };
  }

  /** Items begun, after the host arguments passed, and how many of each domain were asked for. */
  get items() { return this.#counts.items; }
  get roots() { return this.#counts.roots; }
  get calls() { return this.#counts.calls; }
  /** The true extent of each input within the octet ceiling. */
  get inputOctets() { return this.#counts.inputOctets; }
  /** Octets copied: each input snapshot, each expected digest and the byte strings inside checked
   * argument Values. Other byte fields are views into the owned snapshot. */
  get copiedOctets() { return this.#counts.copiedOctets; }
  /** Octets and items examined by framing, the whole item and each argument pair again. */
  get framedOctets() { return this.#counts.framedOctets; }
  get framedItems() { return this.#counts.framedItems; }
  /** The extra framing scans of argument pairs, and their octets, inside framedOctets. */
  get pairScans() { return this.#counts.pairScans; }
  get pairScanOctets() { return this.#counts.pairScanOctets; }
  /** SHA-256 calls and octets hashed. */
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** Argument pairs checked and their expanded nodes added to the aggregate. */
  get arguments() { return this.#counts.arguments; }
  get argumentNodes() { return this.#counts.argumentNodes; }
  /** Typed work of the pairs (ValueWork): nodes, type checks, element comparisons and components,
   * Text and byte octets, integer widths and fraction units. */
  get typeNodes() { return this.#counts.typeNodes; }
  get valueNodes() { return this.#counts.valueNodes; }
  get typeChecks() { return this.#counts.typeChecks; }
  get valueComparisons() { return this.#counts.valueComparisons; }
  get valueComponents() { return this.#counts.valueComponents; }
  get valueOctets() { return this.#counts.valueOctets; }
  get valueWidths() { return this.#counts.valueWidths; }
  get fractions() { return this.#counts.fractions; }
  /** Publication entries, and the ordinals of each kind of path read. */
  get publications() { return this.#counts.publications; }
  get importOrdinals() { return this.#counts.importOrdinals; }
  get callOrdinals() { return this.#counts.callOrdinals; }
  /** Output and candidate ordinals read. */
  get selected() { return this.#counts.selected; }
  get designated() { return this.#counts.designated; }
  /** Slots, component appearances, restrictions, retained entries, narrowings and cutoff triples read. */
  get slots() { return this.#counts.slots; }
  get components() { return this.#counts.components; }
  get restrictions() { return this.#counts.restrictions; }
  get retained() { return this.#counts.retained; }
  get narrowings() { return this.#counts.narrowings; }
  get cutoffs() { return this.#counts.cutoffs; }
  /** Encoded octets of every integer read: ordinals, instruction, time, ops and cutoff times. */
  get integerOctets() { return this.#counts.integerOctets; }
  /** Integer comparisons for strict order: ordinals, path elements, slots and cutoff fields. */
  get orderComparisons() { return this.#counts.orderComparisons; }
  /** Steps of the ordered pass that keeps candidates out of the outputs. */
  get disjointSteps() { return this.#counts.disjointSteps; }
  /** Name index operations, one per name occurrence, and the UTF-8 octets of those names. */
  get nameChecks() { return this.#counts.nameChecks; }
  get nameOctets() { return this.#counts.nameOctets; }
  /** Branch lookups by one octet, then octets compared within compressed edges. */
  get nameBranches() { return this.#counts.nameBranches; }
  get nameComparedOctets() { return this.#counts.nameComparedOctets; }
  /** Repeated root components compared with their representative, and the octets compared. */
  get componentComparisons() { return this.#counts.componentComparisons; }
  get comparedOctets() { return this.#counts.comparedOctets; }

  toJSON() {
    return { ...this.#counts };
  }
}

function meterOf(meter: unknown): Counters {
  return countsOf(meter);
}

// ---------------------------------------------------------------------------------------------
// The sealed identity

export type IdentityKind = "root" | "call";
export type InvocationLevel = "answer" | "candidates" | "basis" | "replay";
export type InvocationRefusal = "invalid-encoding" | "unsupported" | "invalid-invocation" | "address-mismatch";
export type DecodeInvocation =
  | { readonly ok: true; readonly identity: InvocationIdentity }
  | { readonly ok: false; readonly reason: InvocationRefusal };

/** One cutoff [op, time, includeUntimed] of 06 §1, exact. */
export type Cutoff = readonly [op: bigint, time: bigint, includeUntimed: boolean];

/** One root component. A Basis component (spec/alg2/14-basis.md §1) has no trust: both are null. */
export interface ComponentState {
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly authority: Uint8Array | null;
  readonly choice: Uint8Array | null;
}
interface RetainedState {
  readonly parent: bigint;
  /** Present for a narrowing [i, name, boundary, cutoffs]. */
  readonly narrowed: { readonly name: string; readonly boundary: Uint8Array; readonly cutoffs: readonly Cutoff[] } | null;
}
export interface RestrictionState {
  readonly callPath: readonly bigint[];
  readonly slot: bigint;
  readonly retained: readonly RetainedState[];
}
interface RootState {
  readonly pin: Uint8Array;
  readonly publications: readonly { readonly importPath: readonly bigint[]; readonly ref: Uint8Array }[];
  readonly outputs: readonly bigint[];
  readonly candidates: readonly bigint[];
  readonly level: InvocationLevel;
  readonly at: bigint | null;
  readonly batch: boolean;
  readonly slots: readonly (readonly ComponentState[])[];
  readonly restrictions: readonly RestrictionState[];
}
interface CallState {
  readonly parent: Uint8Array;
  readonly instruction: bigint;
}
interface IdentityState {
  readonly kind: IdentityKind;
  /** The owned snapshot, never handed out. Every byte field below is a view into it. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  readonly args: readonly Value[];
  readonly root: RootState | null;
  readonly call: CallState | null;
}

const sealedIdentity = Symbol("invocation identity");
let constructIdentity: (state: IdentityState) => InvocationIdentity;
let openIdentity: (x: unknown) => IdentityState | null;

/**
 * One checked root or call item (13 §§1–3): exact bytes, digest and decoded fields. A claim about
 * a run: it carries no verification, admission, authorization or run. Immutable.
 */
export class InvocationIdentity {
  readonly #state: IdentityState;
  private constructor(token: typeof sealedIdentity, state: IdentityState) {
    if (token !== sealedIdentity) throw new TypeError("only decoding produces an InvocationIdentity");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructIdentity = (state) => new InvocationIdentity(sealedIdentity, state);
    openIdentity = (x) => (typeof x === "object" && x !== null && #state in x ? (x as InvocationIdentity).#state : null);
  }
}

function stateOf(x: unknown): IdentityState {
  const s = openIdentity(x);
  if (s === null) throw new TypeError("expected an InvocationIdentity");
  return s;
}
function rootOf(x: unknown): RootState {
  const s = stateOf(x);
  if (s.root === null) throw new TypeError("a call identity has no root fields");
  return s.root;
}
function callOf(x: unknown): CallState {
  const s = stateOf(x);
  if (s.call === null) throw new TypeError("a root identity has no call fields");
  return s.call;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);
const cutoffsCopy = (cs: readonly Cutoff[]) => cs.map(([op, time, inc]) => [op, time, inc] as const);

/** Compare inside the identity module so that the received bytes always stay private. */
export function compareRootBytes(x: unknown, expected: Uint8Array): { equal: boolean; compared: number } {
  const s = stateOf(x);
  if (s.kind !== "root") throw new TypeError("a call identity is not a root");
  const n = s.bytes.length;
  if (expected.length !== n) return { equal: false, compared: 0 };
  for (let i = 0; i < n; i++) {
    if (expected[i] !== s.bytes[i]) return { equal: false, compared: i + 1 };
  }
  return { equal: true, compared: n };
}

/**
 * The same comparison for a call identity (docs/alg2/4-8-calls.md): lengths first, then octets up to
 * and including the first difference, or to the end. A root identity throws TypeError.
 */
export function compareCallBytes(x: unknown, expected: Uint8Array): { equal: boolean; compared: number } {
  const s = stateOf(x);
  if (s.kind !== "call") throw new TypeError("a root identity is not a call");
  const n = s.bytes.length;
  if (expected.length !== n) return { equal: false, compared: 0 };
  for (let i = 0; i < n; i++) {
    if (expected[i] !== s.bytes[i]) return { equal: false, compared: i + 1 };
  }
  return { equal: true, compared: n };
}

/** Whether x is a genuine identity. Reads no caller-defined property. */
export function isInvocationIdentity(x: unknown): x is InvocationIdentity {
  return openIdentity(x) !== null;
}
export function identityKind(id: InvocationIdentity): IdentityKind { return stateOf(id).kind; }
/** A fresh copy of the exact item. */
export function identityBytes(id: InvocationIdentity): Uint8Array { return copy(stateOf(id).bytes); }
export function identityLength(id: InvocationIdentity): number { return stateOf(id).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function identityDigest(id: InvocationIdentity): Uint8Array { return copy(stateOf(id).digest); }
/** The number of arguments, root or call. */
export function identityArguments(id: InvocationIdentity): number { return stateOf(id).args.length; }
/** Argument i in its original position: a checked Value with its full type. */
export function identityArgument(id: InvocationIdentity, i: number): Value {
  const args = stateOf(id).args;
  return args[position(i, args.length)]!;
}

/** Root fields. Each throws TypeError on a call identity. */
export function invocationPin(id: InvocationIdentity): Uint8Array { return copy(rootOf(id).pin); }
export function invocationPublications(id: InvocationIdentity): number { return rootOf(id).publications.length; }
/** Publication i in wire order: a fresh import path of exact ordinals and a fresh Ref. */
export function invocationPublication(id: InvocationIdentity, i: number): { readonly importPath: bigint[]; readonly ref: Uint8Array } {
  const ps = rootOf(id).publications;
  const p = ps[position(i, ps.length)]!;
  return { importPath: [...p.importPath], ref: copy(p.ref) };
}
export function invocationOutputs(id: InvocationIdentity): bigint[] { return [...rootOf(id).outputs]; }
export function invocationCandidates(id: InvocationIdentity): bigint[] { return [...rootOf(id).candidates]; }
export function invocationLevel(id: InvocationIdentity): InvocationLevel { return rootOf(id).level; }
/** null for history, or the exact effective time. */
export function invocationAt(id: InvocationIdentity): bigint | null { return rootOf(id).at; }
export function invocationBatch(id: InvocationIdentity): boolean { return rootOf(id).batch; }
export function invocationSlots(id: InvocationIdentity): number { return rootOf(id).slots.length; }
export function invocationComponents(id: InvocationIdentity, slot: number): number {
  const slots = rootOf(id).slots;
  return slots[position(slot, slots.length)]!.length;
}
/** Component j of root slot i in flattened order, every field fresh. */
export function invocationComponent(id: InvocationIdentity, slot: number, j: number): {
  readonly name: string; readonly source: Uint8Array; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[];
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
} {
  const slots = rootOf(id).slots;
  const cs = slots[position(slot, slots.length)]!;
  const c = cs[position(j, cs.length)]!;
  return {
    name: c.name, source: copy(c.source), boundary: copy(c.boundary), cutoffs: cutoffsCopy(c.cutoffs),
    trust: { authority: copy(c.authority!), choice: copy(c.choice!) },
  };
}
export function invocationRestrictions(id: InvocationIdentity): number { return rootOf(id).restrictions.length; }
/** Restriction i in wire order: a fresh call path of instruction ordinals, the child slot and each retained entry. */
export function invocationRestriction(id: InvocationIdentity, i: number): {
  readonly callPath: bigint[]; readonly slot: bigint;
  readonly retained: ({ readonly parent: bigint } | { readonly parent: bigint; readonly name: string; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[] })[];
} {
  const rs = rootOf(id).restrictions;
  const r = rs[position(i, rs.length)]!;
  return {
    callPath: [...r.callPath], slot: r.slot,
    retained: r.retained.map((e) => (e.narrowed === null
      ? { parent: e.parent }
      : { parent: e.parent, name: e.narrowed.name, boundary: copy(e.narrowed.boundary), cutoffs: cutoffsCopy(e.narrowed.cutoffs) })),
  };
}

/** Call fields. Each throws TypeError on a root identity. */
export function callParent(id: InvocationIdentity): Uint8Array { return copy(callOf(id).parent); }
export function callInstruction(id: InvocationIdentity): bigint { return callOf(id).instruction; }

// ---------------------------------------------------------------------------------------------
// Decoding

const DOMAINS: Readonly<Record<IdentityKind, string>> = Object.freeze({ root: "rhizomatic.invocation", call: "rhizomatic.call" });
const PROFILE = "preview.1";
const LEVELS: readonly string[] = ["answer", "candidates", "basis", "replay"];

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/**
 * Checks one item of the expected domain with an optional expected SHA-256 (13 §4). Host
 * arguments first (TypeError): the meter, the domain, the input and a 32-octet digest. Then the
 * input's true extent against the octet ceiling (ExecutionLimit) before both are copied once.
 * The snapshot is framed, read, hashed and retained. Then in order: one restricted array with the
 * domain first (invalid-encoding), generation and profile (unsupported), the exact shape with the
 * structural ceilings (invalid-invocation or ExecutionLimit, the first met in item order), then
 * the hash of the whole item, once, and the expected digest (address-mismatch).
 */
export function decodeInvocationWith(domain: unknown, bytes: unknown, expected: unknown, meter: unknown, requested: InvocationLimits): DecodeInvocation {
  const counts = meterOf(meter);
  const limits = requested === INVOCATION_LIMITS ? requested : loweredInvocation(requested);
  if (domain !== "root" && domain !== "call") throw new TypeError("the domain is \"root\" or \"call\"");
  const input = extent(bytes, "the input");
  const want = expected === undefined ? null : extent(expected, "an expected digest");
  if (want !== null && want.length !== 32) throw new TypeError("an expected digest has exactly 32 octets");
  counts.items++;
  counts[domain === "root" ? "roots" : "calls"]++;
  if (input.length > limits.octets) throw new ExecutionLimit(`an invocation item exceeds ${limits.octets} octets`);
  const work = new Work();
  const vm = new ValueWork(work);
  const local = counters();
  try {
    const item = new Uint8Array(new Uint8Array(input.buffer, input.offset, input.length));
    Work.copy(work, item.length);
    local.inputOctets += item.length;
    const digestWanted = want === null ? null : new Uint8Array(new Uint8Array(want.buffer, want.offset, 32));
    if (digestWanted !== null) Work.copy(work, 32);
    const read = readItem(domain, item, vm, local, limits);
    if (read.ok === false) return read;
    Work.hash(work, item.length);
    const digest = sha256(item);
    if (digestWanted !== null && !equal(digest, digestWanted)) return { ok: false, reason: "address-mismatch" };
    return { ok: true, identity: constructIdentity(Object.freeze({ kind: domain, bytes: item, digest, ...read.fields })) };
  } finally {
    settle(counts, local, work, vm);
  }
}

/** Adds one item's counts, and its Work and ValueWork, to the meter. */
function settle(into: Counters, local: Counters, work: Work, vm: ValueWork): void {
  const w = work.toJSON();
  const v = vm.toJSON();
  local.copiedOctets += w.copied;
  local.framedOctets += w.framed;
  local.framedItems += w.items;
  local.hashes += Work.hashCount(work);
  local.hashedOctets += w.hashed;
  local.typeNodes += v.typeNodes;
  local.valueNodes += v.valueNodes;
  local.typeChecks += v.typeChecks;
  local.valueComparisons += v.comparisons;
  local.valueComponents += v.components;
  local.valueOctets += v.octets;
  local.valueWidths += v.widths;
  local.fractions += w.fractions;
  for (const k of Object.keys(local) as (keyof Counters)[]) {
    if (k === "items" || k === "roots" || k === "calls") continue;
    into[k] += local[k];
  }
}

type Fields = Pick<IdentityState, "args" | "root" | "call">;
type Read =
  | { readonly ok: true; readonly fields: Fields }
  | { readonly ok: false; readonly reason: Exclude<InvocationRefusal, "address-mismatch"> };

const ENCODING: Read = Object.freeze({ ok: false, reason: "invalid-encoding" });
const UNSUPPORTED: Read = Object.freeze({ ok: false, reason: "unsupported" });
const INVALID: Read = Object.freeze({ ok: false, reason: "invalid-invocation" });

/** A shape fault, thrown inside the shape check and caught at its boundary. */
export class Shape {}
export function fault(): never {
  throw new Shape();
}

function readItem(domain: IdentityKind, item: Uint8Array, vm: ValueWork, c: Counters, limits: InvocationLimits): Read {
  if (item.length === 0 || !framed(item, ValueWork.budget(vm))) return ENCODING;
  const r = new Reader(item);
  const count = r.arrayHead();
  if (count === null || count === 0 || r.textOrNull() !== DOMAINS[domain]) return ENCODING;
  if (count < 2 || r.smallUint() !== 2) return UNSUPPORTED;
  if (count < 3 || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  try {
    const shape = new ShapeReader(item, r, vm, c, limits);
    const fields = domain === "root" ? shape.root(count) : shape.call(count);
    if (r.position !== item.length) throw new Error("a framed invocation item was not fully consumed");
    return { ok: true, fields };
  } catch (error) {
    if (error instanceof Shape) return INVALID;
    throw error;
  }
}

/** A field's span in the owned item, for comparing a repeated component with its representative. */
type Span = readonly [start: number, end: number];
interface Representative {
  /** The last root slot holding this name. */
  slot: number;
  /** Spans of source, boundary, cutoffs and trust of the first occurrence. */
  readonly spans: readonly Span[];
}

/**
 * Compressed radix tree over the exact UTF-8 in the framed snapshot. Long strings of
 * equal length can collide in a host string map. Here each branch has at most 256 keys.
 * A non-root node labels its incoming edge with bytes [start, end). A value marks the
 * end of a name, including the empty name at the root. Insertion adds at most two nodes.
 */
class NameNode<T> {
  start: number;
  readonly end: number;
  readonly children = new Map<number, NameNode<T>>();
  value?: T;

  constructor(start = 0, end = 0) {
    this.start = start;
    this.end = end;
  }

  /** Locate or insert a terminal. Each input octet is a branch key or a comparison, once at most. */
  locate(bytes: Uint8Array, at: number, end: number, counts: Counters): NameNode<T> {
    let node: NameNode<T> = this;
    while (at < end) {
      const key = bytes[at]!;
      counts.nameBranches++;
      const child = node.children.get(key);
      if (child === undefined) {
        const leaf = new NameNode<T>(at, end);
        node.children.set(key, leaf);
        return leaf;
      }
      // The first octet matched by construction. Continue through the shared prefix.
      let pos = child.start + 1;
      at++;
      while (pos < child.end && at < end) {
        counts.nameComparedOctets++;
        if (bytes[pos] !== bytes[at]) break;
        pos++;
        at++;
      }
      if (pos === child.end) {
        node = child;
        continue;
      }
      // Split before the first disagreement or at the end of a shorter new name.
      const prefix = new NameNode<T>(child.start, pos);
      node.children.set(key, prefix);
      child.start = pos;
      prefix.children.set(bytes[pos]!, child);
      if (at === end) return prefix;
      const leaf = new NameNode<T>(at, end);
      prefix.children.set(bytes[at]!, leaf);
      return leaf;
    }
    return node;
  }
}

/**
 * The shape check of one item after the profile (13 §4 step 3). It visits the fields in item
 * order and the entries of each sequence in order. On reaching a sequence it checks the count
 * against the remaining allowance before reading any entry. The first fault (Shape) or crossing
 * (ExecutionLimit) decides. Byte fields are views into the owned snapshot.
 *
 * The Basis reader of ./basis.ts reuses the publications, slots and restrictions here unchanged,
 * with components of four fields and no trust (spec/alg2/14-basis.md §1). It builds no identity.
 */
class ShapeReader {
  readonly #item: Uint8Array;
  readonly #r: Reader;
  readonly #vm: ValueWork;
  readonly #c: Counters;
  readonly #limits: InvocationLimits;
  #pathOrdinals = 0;
  #cutoffs = 0;
  #components = 0;
  #retained = 0;
  /** A Basis omits trust and counts the sequences read, including empty ones. */
  readonly #basis: { sequences: number } | undefined;

  constructor(item: Uint8Array, r: Reader, vm: ValueWork, c: Counters, limits: InvocationLimits, basis?: { sequences: number }) {
    this.#item = item;
    this.#r = r;
    this.#vm = vm;
    this.#c = c;
    this.#limits = limits;
    this.#basis = basis;
  }

  root(count: number): Fields {
    if (count !== 13) fault();
    const pin = this.ref();
    const publications = this.publications();
    const args = this.#arguments();
    const outputs = this.#outputs();
    const candidates = this.#candidates(outputs);
    const level = this.#r.textOrNull();
    if (level === null || !LEVELS.includes(level)) fault();
    const at = this.#r.peekNull() ? null : this.integer();
    const batch = this.#r.bool();
    if (batch === null) fault();
    const slots = this.slots();
    const restrictions = this.restrictions();
    return {
      args, call: null,
      root: Object.freeze({ pin, publications, outputs, candidates, level: level as InvocationLevel, at, batch: batch!, slots, restrictions }),
    };
  }

  call(count: number): Fields {
    if (count !== 6) fault();
    const parent = this.ref();
    const instruction = this.ordinal("instruction");
    const args = this.#arguments();
    return { args, root: null, call: Object.freeze({ parent, instruction }) };
  }

  /** A sequence head: an array whose count fits the remaining allowance, checked before any entry. */
  sequence(remaining: number, what: string): number {
    const n = this.#r.arrayHead();
    if (n === null) fault();
    if (this.#basis) this.#basis.sequences++;
    if (n! > remaining) throw new ExecutionLimit(`an item exceeds its allowance of ${what}`);
    return n!;
  }

  ref(): Uint8Array {
    const v = this.#r.bstrView();
    if (v === null || v.length !== 32) fault();
    return v!;
  }

  #nonempty(): Uint8Array {
    const v = this.#r.bstrView();
    if (v === null || v.length === 0) fault();
    return v!;
  }

  integer(): bigint {
    const start = this.#r.position;
    const z = this.#r.integer();
    if (z === null) fault();
    this.#c.integerOctets += this.#r.position - start;
    return z!;
  }

  /** A nonnegative integer of any size, charged to its role. */
  ordinal(role: "import" | "call" | "selected" | "designated" | "instruction" | "slot" | "parent" | "parameter"): bigint {
    const z = this.integer();
    if (z < 0n) fault();
    if (role === "import") this.#c.importOrdinals++;
    else if (role === "call") this.#c.callOrdinals++;
    else if (role === "selected") this.#c.selected++;
    else if (role === "designated") this.#c.designated++;
    return z;
  }

  /** a < b by mathematical value, counted. */
  less(a: bigint, b: bigint): boolean {
    this.#c.orderComparisons++;
    return a < b;
  }

  /** A path of import or call ordinals: its count fits the shared path allowance before any ordinal is read. */
  #path(role: "import" | "call", nonempty: boolean): readonly bigint[] {
    const n = this.sequence(this.#limits.pathOrdinals - this.#pathOrdinals, "path ordinals");
    if (nonempty && n === 0) fault();
    this.#pathOrdinals += n;
    const out: bigint[] = [];
    for (let i = 0; i < n; i += 1) out.push(this.ordinal(role));
    return Object.freeze(out);
  }

  /** Lexicographic order by mathematical ordinals, a proper prefix first: negative, zero or positive. */
  #comparePaths(a: readonly bigint[], b: readonly bigint[]): number {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i += 1) {
      this.#c.orderComparisons++;
      if (a[i]! !== b[i]!) return a[i]! < b[i]! ? -1 : 1;
    }
    return a.length - b.length;
  }

  publications(): RootState["publications"] {
    const n = this.sequence(this.#limits.publications, "publications");
    const out: { readonly importPath: readonly bigint[]; readonly ref: Uint8Array }[] = [];
    for (let i = 0; i < n; i += 1) {
      this.#c.publications++;
      if (this.#r.arrayHead() !== 2) fault();
      const importPath = this.#path("import", false);
      if (i > 0 && this.#comparePaths(out[i - 1]!.importPath, importPath) >= 0) fault();
      out.push(Object.freeze({ importPath, ref: this.ref() }));
    }
    return Object.freeze(out);
  }

  /** Each argument is one complete embedded pair, read and checked before its nodes join the aggregate. */
  #arguments(): readonly Value[] {
    const n = this.sequence(this.#limits.arguments, "arguments");
    const out: Value[] = [];
    let nodes = 0;
    for (let i = 0; i < n; i += 1) {
      const at = this.#r.position;
      const work = ValueWork.budget(this.#vm);
      const framedBefore = work.framed;
      let pair;
      try {
        pair = readEmbeddedPair(this.#item, at, this.#vm);
      } finally {
        // The scan completes even if a type, node or fraction limit stops construction.
        this.#c.pairScans++;
        this.#c.pairScanOctets += work.framed - framedBefore;
      }
      if (pair === null) fault();
      this.#c.arguments++;
      if (pair!.nodes > this.#limits.argumentNodes - nodes) throw new ExecutionLimit(`invocation arguments exceed ${this.#limits.argumentNodes} expanded nodes`);
      nodes += pair!.nodes;
      this.#c.argumentNodes += pair!.nodes;
      out.push(pair!.value);
      this.#r.seek(pair!.end);
    }
    return Object.freeze(out);
  }

  #outputs(): readonly bigint[] {
    const n = this.sequence(this.#limits.selections, "selections");
    if (n === 0) fault();
    const out: bigint[] = [];
    for (let i = 0; i < n; i += 1) {
      const z = this.ordinal("selected");
      if (i > 0 && !this.less(out[i - 1]!, z)) fault();
      out.push(z);
    }
    return Object.freeze(out);
  }

  /** Strictly increasing, and disjoint from the outputs by one ordered pass as they arrive. */
  #candidates(outputs: readonly bigint[]): readonly bigint[] {
    const n = this.sequence(this.#limits.selections - outputs.length, "selections");
    const out: bigint[] = [];
    let j = 0;
    for (let i = 0; i < n; i += 1) {
      const z = this.ordinal("designated");
      if (i > 0 && !this.less(out[i - 1]!, z)) fault();
      while (j < outputs.length) {
        this.#c.disjointSteps++;
        if (!this.less(outputs[j]!, z)) break;
        j += 1;
      }
      if (j < outputs.length && outputs[j]! === z) fault();
      out.push(z);
    }
    return Object.freeze(out);
  }

  /** A cutoff list in strict order: op, then signed time, then false before true. */
  #cutoffList(): readonly Cutoff[] {
    const n = this.sequence(this.#limits.cutoffs - this.#cutoffs, "cutoffs");
    this.#cutoffs += n;
    const out: Cutoff[] = [];
    for (let i = 0; i < n; i += 1) {
      this.#c.cutoffs++;
      if (this.#r.arrayHead() !== 3) fault();
      const op = this.integer();
      if (op < 0n || op > 4n) fault();
      const time = this.integer();
      const inc = this.#r.bool();
      if (inc === null) fault();
      const t = Object.freeze([op, time, inc!] as const);
      if (i > 0 && !this.#cutoffLess(out[i - 1]!, t)) fault();
      out.push(t);
    }
    return Object.freeze(out);
  }

  #cutoffLess(a: Cutoff, b: Cutoff): boolean {
    this.#c.orderComparisons++;
    if (a[0] !== b[0]) return a[0] < b[0];
    this.#c.orderComparisons++;
    if (a[1] !== b[1]) return a[1] < b[1];
    this.#c.orderComparisons++;
    return !a[2] && b[2];
  }

  /** A Text name, its UTF-8 octets charged once per occurrence. */
  #name<T>(index: NameNode<T>): { name: string; node: NameNode<T> } {
    const start = this.#r.position;
    const s = this.#r.textOrNull();
    if (s === null) fault();
    this.#c.nameChecks++;
    // Exclude the CBOR head without re-encoding the name.
    const info = this.#item[start]! & 31;
    const head = info < 24 ? 1 : 1 + (1 << (info - 24));
    this.#c.nameOctets += this.#r.position - start - head;
    return { name: s!, node: index.locate(this.#item, start + head, this.#r.position, this.#c) };
  }

  /** Field k of a repeated component against its representative, by exact bytes. */
  #same(rep: Representative | undefined, k: number, start: number): void {
    if (rep === undefined) return;
    const [a, b] = rep.spans[k]!;
    const end = this.#r.position;
    const n = end - start;
    let i = 0;
    const limit = Math.min(n, b - a);
    while (i < limit && this.#item[a + i] === this.#item[start + i]) i += 1;
    this.#c.comparedOctets += i < limit ? i + 1 : i;
    if (i < limit || n !== b - a) fault();
  }

  slots(): RootState["slots"] {
    const n = this.sequence(this.#limits.slots, "slots");
    const names = new NameNode<Representative>();
    const out: (readonly ComponentState[])[] = [];
    for (let s = 0; s < n; s += 1) {
      this.#c.slots++;
      const m = this.sequence(this.#limits.components - this.#components, "component appearances");
      if (m === 0) fault();
      this.#components += m;
      const slot: ComponentState[] = [];
      for (let j = 0; j < m; j += 1) {
        this.#c.components++;
        if (this.#r.arrayHead() !== (this.#basis ? 4 : 5)) fault();
        const { name, node } = this.#name(names);
        const rep = node.value;
        if (rep !== undefined && rep.slot === s) fault();
        if (rep !== undefined) this.#c.componentComparisons++;
        const spans: Span[] = [];
        const field = <T>(k: number, read: () => T): T => {
          const start = this.#r.position;
          const v = read();
          this.#same(rep, k, start);
          spans.push([start, this.#r.position]);
          return v;
        };
        const source = field(0, () => this.#nonempty());
        const boundary = field(1, () => this.#nonempty());
        const cutoffs = field(2, () => this.#cutoffList());
        const [authority, choice] = this.#basis ? [null, null] : field(3, () => {
          if (this.#r.arrayHead() !== 2) fault();
          return [this.#nonempty(), this.#nonempty()] as const;
        });
        if (rep === undefined) node.value = { slot: s, spans };
        else rep.slot = s;
        slot.push(Object.freeze({ name, source, boundary, cutoffs, authority, choice }));
      }
      out.push(Object.freeze(slot));
    }
    return Object.freeze(out);
  }

  restrictions(): RootState["restrictions"] {
    const n = this.sequence(this.#limits.restrictions, "restrictions");
    const out: RestrictionState[] = [];
    for (let i = 0; i < n; i += 1) {
      this.#c.restrictions++;
      if (this.#r.arrayHead() !== 3) fault();
      const callPath = this.#path("call", true);
      const slot = this.ordinal("slot");
      if (i > 0) {
        const prev = out[i - 1]!;
        const order = this.#comparePaths(prev.callPath, callPath);
        if (order > 0 || (order === 0 && !this.less(prev.slot, slot))) fault();
      }
      out.push(Object.freeze({ callPath, slot, retained: this.#retainedList() }));
    }
    return Object.freeze(out);
  }

  /** Nonempty, parent ordinals strictly increasing, explicit narrowing names distinct within this list. */
  #retainedList(): readonly RetainedState[] {
    const n = this.sequence(this.#limits.retained - this.#retained, "retained entries");
    if (n === 0) fault();
    this.#retained += n;
    const names = new NameNode<true>();
    const out: RetainedState[] = [];
    for (let i = 0; i < n; i += 1) {
      this.#c.retained++;
      const k = this.#r.arrayHead();
      if (k !== 1 && k !== 4) fault();
      const parent = this.ordinal("parent");
      if (i > 0 && !this.less(out[i - 1]!.parent, parent)) fault();
      if (k === 1) {
        out.push(Object.freeze({ parent, narrowed: null }));
        continue;
      }
      this.#c.narrowings++;
      const { name, node } = this.#name(names);
      if (node.value) fault();
      node.value = true;
      const boundary = this.#nonempty();
      const cutoffs = this.#cutoffList();
      out.push(Object.freeze({ parent, narrowed: Object.freeze({ name, boundary, cutoffs }) }));
    }
    return Object.freeze(out);
  }
}

/**
 * Read the retained chapter 13 fields of a Basis. Lend only operations bound to this
 * input. The parser prototype and the methods for whole invocations stay private.
 */
export function basisShape(
  item: Uint8Array, r: Reader, vm: ValueWork, c: Counters & { sequences: number }, limits: Omit<InvocationLimits, "selections">,
) {
  const reader = new ShapeReader(item, r, vm, c, { ...limits, selections: 0 }, c);
  return Object.freeze({
    ref: reader.ref.bind(reader),
    publications: reader.publications.bind(reader),
    integer: reader.integer.bind(reader),
    ordinal: reader.ordinal.bind(reader),
    less: reader.less.bind(reader),
    sequence: reader.sequence.bind(reader),
    slots: reader.slots.bind(reader),
    restrictions: reader.restrictions.bind(reader),
  });
}
