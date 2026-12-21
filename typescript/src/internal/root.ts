// The authorized root of one bound question (spec/alg2/13-invocations.md §§1–2 and 4, 09 §4)
// under the local policy of docs/alg2/4-7-root.md. ../root.ts holds the public exports. The
// sealed binding, its constructor and the limits a test lowers never leave this module.
//
// A RootBinding is what one successful binding walk established: the caller's own selection, the
// canonical root item of 13 §1 reconstructed from that walk's snapshot, and its SHA-256. It grants
// no right to run, disclose or publish, and nothing here executes, routes or enters a call.

import { sha256 } from "../assertion.ts";
import { prefixItems } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS, sizeArgumentPairs, ValueWork, type SizedArguments } from "../value.ts";
import { INVOCATION_LIMITS, compareRootBytes } from "./invocation.ts";
import {
  bindRootWith, lowered, PROGRAM_LIMITS, type BoundRoot, type ProgramGraph, type ProgramLimits, type RootHook, type RootLevel, type Site,
} from "./program.ts";
import { requireCallsKey } from "./calls.ts";
import { requireExportKey } from "./export.ts";
import { ProgramWork } from "./program-work.ts";
import { selectionChoices, type Selection } from "./publication.ts";
import { headSize, ordinalSize } from "./result.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceilings of one emitted root, inclusive: the 4.5 item ceilings applied to the
 * emitted form, with the per-pair type levels and nodes. They bound work here and add no wire rule.
 */
export interface RootLimits {
  /** Octets of the whole item, envelope included. */
  readonly octets: number;
  readonly arguments: number;
  /** Type levels and expanded type plus payload nodes of one argument pair. */
  readonly pairLevels: number;
  readonly pairNodes: number;
  /** Expanded nodes across every argument, each appearance counted. */
  readonly argumentNodes: number;
  /** Outputs and candidates together. */
  readonly selections: number;
  readonly publications: number;
  readonly slots: number;
  /** Component appearances across all root slots. */
  readonly components: number;
  readonly restrictions: number;
  /** Ordinals across every publication path and restriction path together. */
  readonly pathOrdinals: number;
  /** Retained entries across all restrictions. */
  readonly retained: number;
  /** Cutoff triples across every component appearance and narrowing. */
  readonly cutoffs: number;
}

export const ROOT_LIMITS: RootLimits = Object.freeze({
  octets: INVOCATION_LIMITS.octets,
  arguments: INVOCATION_LIMITS.arguments,
  pairLevels: MAX_TYPE_LEVELS,
  pairNodes: MAX_NODES,
  argumentNodes: INVOCATION_LIMITS.argumentNodes,
  selections: INVOCATION_LIMITS.selections,
  publications: INVOCATION_LIMITS.publications,
  slots: INVOCATION_LIMITS.slots,
  components: INVOCATION_LIMITS.components,
  restrictions: INVOCATION_LIMITS.restrictions,
  pathOrdinals: INVOCATION_LIMITS.pathOrdinals,
  retained: INVOCATION_LIMITS.retained,
  cutoffs: INVOCATION_LIMITS.cutoffs,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredRoot(limits: unknown): RootLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(ROOT_LIMITS) as (keyof RootLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > ROOT_LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    out[k] = n;
  }
  return Object.freeze(out as unknown as RootLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    bindings: 0, refusals: 0, roots: 0,
    publications: 0, importOrdinals: 0, callOrdinals: 0,
    arguments: 0, argumentNodes: 0, fractions: 0,
    selected: 0, designated: 0,
    slots: 0, components: 0, distinctComponents: 0, restrictions: 0, retained: 0, narrowings: 0, cutoffs: 0,
    sizedOctets: 0, writtenOctets: 0, hashes: 0, hashedOctets: 0,
    comparisons: 0, matches: 0, comparedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let programOf: (meter: RootWork) => ProgramWork;
let valueOfMeter: (meter: RootWork) => ValueWork;

/**
 * Counts of binding authorized roots and comparing them with claims. It only accumulates; every
 * allowance belongs to one call. The binding walk counts on its ProgramWork (program), the typed
 * work of sizing the arguments on its own ValueWork (value). Nothing a caller reads changes a check.
 */
export class RootWork {
  readonly #counts = counters();
  readonly #program = new ProgramWork();
  readonly #value = new ValueWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a RootWork");
      return (meter as RootWork).#counts;
    };
    programOf = (meter) => meter.#program;
    valueOfMeter = (meter) => meter.#value;
  }

  /** The binding walk: preflight, visits, decisions, marks, edges; execution work stays zero. */
  get program() { return this.#program; }
  /** Typed work of sizing the argument pairs: nodes, comparisons of the Number guard, octets. */
  get value() { return this.#value; }
  /** Entries begun after the meter, selection and batch flag passed; invalid-binding refusals. */
  get bindings() { return this.#counts.bindings; }
  get refusals() { return this.#counts.refusals; }
  /** Roots emitted, each hashed once. */
  get roots() { return this.#counts.roots; }
  /** Selected publication paths sized, and the ordinals of each kind of path. */
  get publications() { return this.#counts.publications; }
  get importOrdinals() { return this.#counts.importOrdinals; }
  get callOrdinals() { return this.#counts.callOrdinals; }
  /** Argument pairs sized and their expanded nodes, each appearance; fraction units a fresh reader spends. */
  get arguments() { return this.#counts.arguments; }
  get argumentNodes() { return this.#counts.argumentNodes; }
  get fractions() { return this.#counts.fractions; }
  /** Output and candidate ordinals sized. */
  get selected() { return this.#counts.selected; }
  get designated() { return this.#counts.designated; }
  /** Root slots, component appearances, distinct columns measured, changed bindings, retained entries, narrowings and cutoffs. */
  get slots() { return this.#counts.slots; }
  get components() { return this.#counts.components; }
  get distinctComponents() { return this.#counts.distinctComponents; }
  get restrictions() { return this.#counts.restrictions; }
  get retained() { return this.#counts.retained; }
  get narrowings() { return this.#counts.narrowings; }
  get cutoffs() { return this.#counts.cutoffs; }
  /** Octets measured (up to a crossing), written and hashed; SHA-256 calls. */
  get sizedOctets() { return this.#counts.sizedOctets; }
  get writtenOctets() { return this.#counts.writtenOctets; }
  get hashes() { return this.#counts.hashes; }
  get hashedOctets() { return this.#counts.hashedOctets; }
  /** Comparisons with a claim, those that were equal, and the exact octets compared. */
  get comparisons() { return this.#counts.comparisons; }
  get matches() { return this.#counts.matches; }
  get comparedOctets() { return this.#counts.comparedOctets; }

  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed binding

interface BindingState {
  readonly selection: Selection;
  /** The owned root item, never handed out. */
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
}

const sealedBinding = Symbol("root binding");
let constructBinding: (state: BindingState) => RootBinding;
let openBinding: (x: unknown) => BindingState | null;

/**
 * One authorized root (13 §1) reconstructed from a successful binding, with the selection it was
 * bound under. Only a successful binding issues one. It proves no execution, revision,
 * evaluation, result or right of access. Immutable.
 */
export class RootBinding {
  readonly #state: BindingState;
  private constructor(token: typeof sealedBinding, state: BindingState) {
    if (token !== sealedBinding) throw new TypeError("only a successful binding produces a RootBinding");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructBinding = (state) => new RootBinding(sealedBinding, state);
    openBinding = (x) => (typeof x === "object" && x !== null && #state in x ? (x as RootBinding).#state : null);
  }
}

function bindingOf(x: unknown): BindingState {
  const s = openBinding(x);
  if (s === null) throw new TypeError("expected a RootBinding");
  return s;
}

/**
 * The exact owned root item and the selection of a genuine binding: borrowed, never copied, for the
 * Replay sender of ./export.ts alone, which holds the key (TypeError otherwise). A forged binding
 * throws TypeError.
 */
export function rootBorrowed(key: unknown, b: unknown): { readonly bytes: Uint8Array; readonly selection: Selection } {
  requireExportKey(key);
  const s = bindingOf(b);
  return { bytes: s.bytes, selection: s.selection };
}

/** Whether x is a genuine binding. Reads no caller-defined property. */
export function isRootBinding(x: unknown): x is RootBinding { return openBinding(x) !== null; }
/** The caller's own selection the root was bound under, a shared sealed handle. */
export function rootBindingSelection(b: RootBinding): Selection { return bindingOf(b).selection; }
/** A fresh copy of the exact root item. */
export function rootBindingBytes(b: RootBinding): Uint8Array { return new Uint8Array(bindingOf(b).bytes); }
export function rootBindingLength(b: RootBinding): number { return bindingOf(b).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function rootBindingDigest(b: RootBinding): Uint8Array { return new Uint8Array(bindingOf(b).digest); }

// ---------------------------------------------------------------------------------------------
// Binding

export type BindRootResult =
  | { readonly ok: true; readonly binding: RootBinding }
  | { readonly ok: false; readonly reason: "invalid-binding"; readonly site: Site };

const hexOf = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("hex");

/**
 * Bind one authorized root (docs/alg2/4-7-root.md). The meter, the selection handle and the
 * batch flag first (TypeError); then the observed context preflight and its one binding walk,
 * whose execution decision also carries the batch flag and every selected publication; then,
 * only after the last binding decision, the root item: measured against the limits in item order
 * before its buffer exists, written once and hashed once.
 */
export function bindRootFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: RootLimits, programLimits: ProgramLimits = PROGRAM_LIMITS,
): BindRootResult {
  const begun = startRoot(selection, batch, meter, requested);
  const r = bindRootWith(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, begun.hook,
    begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits));
  if (!r.ok) {
    begun.refused();
    return r;
  }
  return Object.freeze({ ok: true, binding: r.bound as RootBinding });
}

/** The emitter seals its input as a binding. Keep it private to the two trusted entry points. */
export function beginRoot(selection: unknown, batch: unknown, meter: unknown, requested: RootLimits, key: unknown): BegunRoot {
  requireCallsKey(key);
  return startRoot(selection, batch, meter, requested);
}

/** The start one authorized binding shares between the 4.7 and 4.8 entries. */
export interface BegunRoot {
  /** The caller's selection's own checked graph. */
  readonly graph: ProgramGraph;
  /** The meter's ProgramWork, for the binding walk and any execution. */
  readonly program: ProgramWork;
  /** The batch flag, the publications in path order and the emitter of the root item. */
  readonly hook: RootHook;
  /** Count an invalid-binding refusal. */
  readonly refused: () => void;
  /** The root emitted by the hook, or null before emission. */
  readonly binding: () => RootBinding | null;
}

/**
 * Check the meter, the selection handle and the batch flag in that order (TypeError), count one
 * binding and prepare the hook whose execution decision carries the batch flag and every selected
 * publication, and whose emitter builds the root from the binding walk's snapshot
 * (docs/alg2/4-7-root.md). Nothing is read from the selection beyond its sealed choices.
 */
function startRoot(selection: unknown, batch: unknown, meter: unknown, requested: RootLimits): BegunRoot {
  const c = countsOf(meter);
  const limits = requested === ROOT_LIMITS ? requested : loweredRoot(requested);
  const chosen = selectionChoices(selection);
  if (typeof batch !== "boolean") throw new TypeError("the batch permission is a Boolean");
  const work = meter as RootWork;
  c.bindings++;
  const links = chosen.links;
  const publications = Object.freeze(links.map((l) => Object.freeze({ path: l.path, ref: hexOf(l.ref) })));
  let emitted: RootBinding | null = null;
  const hook: RootHook = Object.freeze({
    batch, publications,
    emit: (bound: BoundRoot) => {
      if (emitted !== null) throw new Error("a binding emits one root");
      emitted = emit(bound, selection as Selection, links, batch, limits, c, valueOfMeter(work));
      return emitted;
    },
  });
  return Object.freeze({
    graph: chosen.graph, program: programOf(work), hook,
    refused: () => {
      c.refusals++;
    },
    binding: () => emitted,
  });
}

// ---------------------------------------------------------------------------------------------
// The root item (13 §1)

const utf8 = new TextEncoder();
const DOMAIN = "rhizomatic.invocation";
const PROFILE = "preview.1";
/** The array head of 13 items, the domain, the generation and the profile. */
const ENVELOPE: Uint8Array = (() => {
  const d = utf8.encode(DOMAIN);
  const p = utf8.encode(PROFILE);
  return Uint8Array.of(0x8d, 0x60 | d.length, ...d, 0x02, 0x60 | p.length, ...p);
})();
const TWO_64 = 1n << 64n;

/** Octets of a signed integer item. */
function integerSize(z: bigint): number {
  return ordinalSize(z < 0n ? -1n - z : z);
}

/** One column's measured component fields, once per binding. */
interface Measured {
  /** UTF-8 octets of the name. */
  readonly name: number;
  readonly source: Uint8Array;
  /** The boundary item and the cutoff array. */
  readonly scope: Uint8Array;
  readonly cutoffs: number;
}

/** Writes into storage of the exact size measured. */
class Out {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  raw(b: Uint8Array): void {
    this.bytes.set(b, this.at);
    this.at += b.length;
  }
  head(major: number, argument: number | bigint): void {
    const top = major << 5;
    if (argument < 24) {
      this.bytes[this.at++] = top | Number(argument);
      return;
    }
    const w = argument < 0x100 ? 1 : argument < 0x10000 ? 2 : argument < 0x100000000 ? 4 : 8;
    this.bytes[this.at++] = top | (24 + Math.log2(w));
    let a = BigInt(argument);
    for (let i = w - 1; i >= 0; i -= 1, a >>= 8n) this.bytes[this.at + i] = Number(a & 0xffn);
    this.at += w;
  }
  /** Text of an already measured UTF-8 length. */
  text(s: string, n: number): void {
    this.head(3, n);
    const { written } = utf8.encodeInto(s, this.bytes.subarray(this.at, this.at + n));
    if (written !== n) throw new Error("a name's encoding disagrees with its measured size");
    this.at += n;
  }
  bstr(b: Uint8Array): void {
    this.head(2, b.length);
    this.raw(b);
  }
  integer(z: bigint): void {
    const negative = z < 0n;
    const a = negative ? -1n - z : z;
    if (a < TWO_64) return this.head(negative ? 1 : 0, a);
    this.bytes[this.at++] = negative ? 0xc3 : 0xc2;
    let hex = a.toString(16);
    if (hex.length % 2 === 1) hex = `0${hex}`;
    this.head(2, hex.length / 2);
    this.at += Buffer.from(this.bytes.buffer, this.bytes.byteOffset + this.at, hex.length / 2).write(hex, "hex");
  }
}

/**
 * Measure, bound, write and hash the root of one binding. Every ceiling is checked in item order
 * as its count or size is reached, before any entry beyond it is measured; the first crossing
 * throws ExecutionLimit before the buffer exists. A column measures once and counts per appearance.
 */
function emit(
  bound: BoundRoot, selection: Selection, links: readonly { readonly path: readonly bigint[]; readonly ref: Uint8Array }[], batch: boolean,
  limits: RootLimits, c: Counters, vm: ValueWork,
): RootBinding {
  let total = 0;
  const add = (n: number): void => {
    total += n;
    if (total > limits.octets) throw new ExecutionLimit(`an authorized root exceeds ${limits.octets} octets`);
  };
  let paths = limits.pathOrdinals;
  let cutoffs = limits.cutoffs;
  const columns = bound.columns;
  const measured = new Map<number, Measured>();
  /** One column measured once: its name bounded by its UTF-16 length before its UTF-8 is measured. */
  const measure = (j: number): Measured => {
    const known = measured.get(j);
    if (known !== undefined) return known;
    const col = columns[j]!;
    // UTF-8 never takes fewer octets than UTF-16 code units.
    if (col.name.length > limits.octets - total) throw new ExecutionLimit(`an authorized root exceeds ${limits.octets} octets`);
    const items = prefixItems(col.prefix);
    const m: Measured = { name: Buffer.byteLength(col.name, "utf8"), source: items.source, scope: items.scope, cutoffs: items.cutoffs };
    measured.set(j, m);
    c.distinctComponents++;
    return m;
  };
  const takeCutoffs = (n: number): void => {
    if (n > cutoffs) throw new ExecutionLimit(`an authorized root exceeds ${limits.cutoffs} cutoffs`);
    cutoffs -= n;
    c.cutoffs += n;
  };
  const takePath = (n: number): void => {
    if (n > paths) throw new ExecutionLimit(`an authorized root exceeds ${limits.pathOrdinals} path ordinals`);
    paths -= n;
  };
  let sized!: SizedArguments;
  try {
    add(ENVELOPE.length + 34);
    // Publications: [path, Ref] in path order.
    if (links.length > limits.publications) throw new ExecutionLimit(`an authorized root exceeds ${limits.publications} publications`);
    add(headSize(links.length));
    for (const l of links) {
      c.publications++;
      takePath(l.path.length);
      add(1 + headSize(l.path.length));
      for (const o of l.path) {
        c.importOrdinals++;
        add(ordinalSize(o));
      }
      add(34);
    }
    // Arguments: one embedded pair per parameter.
    if (bound.args.length > limits.arguments) throw new ExecutionLimit(`an authorized root exceeds ${limits.arguments} arguments`);
    add(headSize(bound.args.length));
    sized = sizeArgumentPairs(bound.args, total, {
      levels: limits.pairLevels, pairNodes: limits.pairNodes, nodes: limits.argumentNodes, octets: limits.octets,
    }, vm, {
      pair: (nodes) => {
        c.arguments++;
        c.argumentNodes += nodes;
      },
      measured: (octets, units) => {
        total = octets;
        c.fractions += units;
      },
    });
    // Outputs, then candidates, one allowance for both.
    if (bound.outputs.length > limits.selections) throw new ExecutionLimit(`an authorized root exceeds ${limits.selections} selections`);
    add(headSize(bound.outputs.length));
    for (const o of bound.outputs) {
      c.selected++;
      add(headSize(o));
    }
    if (bound.candidates.length > limits.selections - bound.outputs.length) {
      throw new ExecutionLimit(`an authorized root exceeds ${limits.selections} selections`);
    }
    add(headSize(bound.candidates.length));
    for (const o of bound.candidates) {
      c.designated++;
      add(headSize(o));
    }
    // Level, time and batch.
    add(1 + bound.level.length + (bound.at === null ? 1 : integerSize(bound.at)) + 1);
    // Root slots in declaration order, components in flattened order.
    if (bound.slots.length > limits.slots) throw new ExecutionLimit(`an authorized root exceeds ${limits.slots} slots`);
    add(headSize(bound.slots.length));
    let components = limits.components;
    for (const slot of bound.slots) {
      c.slots++;
      if (slot.length > components) throw new ExecutionLimit(`an authorized root exceeds ${limits.components} component appearances`);
      components -= slot.length;
      add(headSize(slot.length));
      for (const j of slot) {
        c.components++;
        const m = measure(j);
        takeCutoffs(m.cutoffs);
        const t = columns[j]!.trust;
        add(1 + headSize(m.name) + m.name + m.source.length + m.scope.length +
          1 + headSize(t.authority.length) + t.authority.length + headSize(t.choice.length) + t.choice.length);
      }
    }
    // Changed bindings in call path order, then child slot order.
    if (bound.changed.length > limits.restrictions) throw new ExecutionLimit(`an authorized root exceeds ${limits.restrictions} restrictions`);
    add(headSize(bound.changed.length));
    let retained = limits.retained;
    for (const r of bound.changed) {
      c.restrictions++;
      takePath(r.path.length);
      add(1 + headSize(r.path.length));
      for (const k of r.path) {
        c.callOrdinals++;
        add(headSize(k));
      }
      add(headSize(r.slot));
      if (r.retained.length > retained) throw new ExecutionLimit(`an authorized root exceeds ${limits.retained} retained entries`);
      retained -= r.retained.length;
      add(headSize(r.retained.length));
      for (const [i, j, narrowed] of r.retained) {
        c.retained++;
        if (!narrowed) {
          add(1 + headSize(i));
          continue;
        }
        c.narrowings++;
        const m = measure(j);
        takeCutoffs(m.cutoffs);
        add(1 + headSize(i) + headSize(m.name) + m.name + m.scope.length);
      }
    }
  } finally {
    c.sizedOctets += total;
  }

  // Write once into storage of the exact size, then hash once.
  const out = new Out(new Uint8Array(total));
  out.raw(ENVELOPE);
  out.bstr(bound.pin);
  out.head(4, links.length);
  for (const l of links) {
    out.head(4, 2);
    out.head(4, l.path.length);
    for (const o of l.path) out.integer(o);
    out.bstr(l.ref);
  }
  out.head(4, bound.args.length);
  out.at = sized.write(out.bytes, out.at);
  out.head(4, bound.outputs.length);
  for (const o of bound.outputs) out.head(0, o);
  out.head(4, bound.candidates.length);
  for (const o of bound.candidates) out.head(0, o);
  out.text(bound.level, bound.level.length);
  if (bound.at === null) out.head(7, 22);
  else out.integer(bound.at);
  out.head(7, batch ? 21 : 20);
  out.head(4, bound.slots.length);
  for (const slot of bound.slots) {
    out.head(4, slot.length);
    for (const j of slot) {
      const m = measured.get(j)!;
      const col = columns[j]!;
      out.head(4, 5);
      out.text(col.name, m.name);
      out.raw(m.source);
      out.raw(m.scope);
      out.head(4, 2);
      out.bstr(col.trust.authority);
      out.bstr(col.trust.choice);
    }
  }
  out.head(4, bound.changed.length);
  for (const r of bound.changed) {
    out.head(4, 3);
    out.head(4, r.path.length);
    for (const k of r.path) out.head(0, k);
    out.head(0, r.slot);
    out.head(4, r.retained.length);
    for (const [i, j, narrowed] of r.retained) {
      if (!narrowed) {
        out.head(4, 1);
        out.head(0, i);
        continue;
      }
      const m = measured.get(j)!;
      out.head(4, 4);
      out.head(0, i);
      out.text(columns[j]!.name, m.name);
      out.raw(m.scope);
    }
  }
  if (out.at !== total) throw new Error("an authorized root's size disagrees with its encoding");
  c.writtenOctets += total;
  c.hashes++;
  c.hashedOctets += total;
  const digest = sha256(out.bytes);
  c.roots++;
  return constructBinding(Object.freeze({ selection, bytes: out.bytes, digest }));
}

// ---------------------------------------------------------------------------------------------
// Comparing a binding with a claim (13 §4)

/**
 * Exact byte equality of an authorized root and a decoded root claim: lengths first, then octets
 * up to and including the first difference, or to the end. No digest shortcut, lookup, decision,
 * re-encoding or run. A forged handle, the arguments in reverse or a call identity throws TypeError.
 */
export function compareRootWith(binding: unknown, identity: unknown, meter: unknown): boolean {
  const c = countsOf(meter);
  const mine = bindingOf(binding).bytes;
  const { equal, compared } = compareRootBytes(identity, mine);
  c.comparisons++;
  c.comparedOctets += compared;
  if (equal) c.matches++;
  return equal;
}

export type { RootLevel };
