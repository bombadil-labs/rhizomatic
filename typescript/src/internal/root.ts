// Authorized root binding of a question: spec/alg2/13-invocations.md §§1–2, 4 and 09-programs.md §4.

import { sha256 } from "../assertion.ts";
import { prefixItems } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS, ValueWork } from "../value.ts";
import { sizeArgumentPairs, type SizedArguments } from "./value/bytes.ts";
import { INVOCATION_LIMITS, compareRootBytes } from "./invocation.ts";
import {
  bindRootWith, lowered, PROGRAM_LIMITS, type BoundRoot, type ProgramGraph, type ProgramLimits, type RootHook, type RootLevel, type Site,
} from "./program.ts";
import { ProgramWork } from "./program-work.ts";
import { selectionChoices, type Selection } from "./publication.ts";
import { envelope, headSize, integerSize, ItemWriter, stringSize } from "./wire.ts";
import { hexOf } from "./octets.ts";
import { exposeCounts } from "./counts.ts";
import { lowerLimits } from "./host.ts";

export interface RootLimits {
  readonly octets: number;
  readonly arguments: number;
  readonly pairLevels: number;
  readonly pairNodes: number;
  readonly argumentNodes: number;
  readonly selections: number;
  readonly publications: number;
  readonly slots: number;
  readonly components: number;
  readonly restrictions: number;
  readonly pathOrdinals: number;
  readonly retained: number;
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
  return lowerLimits(ROOT_LIMITS, limits);
}

function counters() {
  return {
    bindings: 0, refusals: 0,
    roots: 0,
    publications: 0, importOrdinals: 0, callOrdinals: 0,
    arguments: 0, argumentNodes: 0, fractions: 0,
    selected: 0, designated: 0,
    slots: 0, components: 0, distinctComponents: 0, restrictions: 0, retained: 0, narrowings: 0, cutoffs: 0,
    sizedOctets: 0, writtenOctets: 0, hashes: 0, hashedOctets: 0,
    comparisons: 0, matches: 0, comparedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
export interface RootWork extends Readonly<Counters> {}
let countsOf: (meter: unknown) => Counters;
let programOf: (meter: RootWork) => ProgramWork;
let valueOfMeter: (meter: RootWork) => ValueWork;

export class RootWork {
  readonly #counts = counters();
  readonly #program = new ProgramWork();
  readonly #value = new ValueWork();

  static {
    exposeCounts(RootWork, counters(), (m: RootWork) => m.#counts);
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a RootWork");
      return (meter as RootWork).#counts;
    };
    programOf = (meter) => meter.#program;
    valueOfMeter = (meter) => meter.#value;
  }

  get program() { return this.#program; }
  get value() { return this.#value; }

  toJSON() {
    return { ...this.#counts };
  }
}

interface BindingState {
  readonly selection: Selection;
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
}

const sealedBinding = Symbol("root binding");
let constructBinding: (state: BindingState) => RootBinding;
let openBinding: (x: unknown) => BindingState | null;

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

/** The exact owned root item and the selection, borrowed for the Replay sender of ./export.ts. */
export function rootBorrowed(b: unknown): { readonly bytes: Uint8Array; readonly selection: Selection } {
  const s = bindingOf(b);
  return { bytes: s.bytes, selection: s.selection };
}

export function isRootBinding(x: unknown): x is RootBinding { return openBinding(x) !== null; }
export function rootBindingSelection(b: RootBinding): Selection { return bindingOf(b).selection; }
/** A fresh copy of the exact root item. */
export function rootBindingBytes(b: RootBinding): Uint8Array { return new Uint8Array(bindingOf(b).bytes); }
export function rootBindingLength(b: RootBinding): number { return bindingOf(b).bytes.length; }
/** A fresh copy of the 32 raw SHA-256 octets of the whole item. */
export function rootBindingDigest(b: RootBinding): Uint8Array { return new Uint8Array(bindingOf(b).digest); }

export type BindRootResult =
  | { readonly ok: true; readonly binding: RootBinding }
  | { readonly ok: false; readonly reason: "invalid-binding"; readonly site: Site };

export function bindRootFor(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown, meter: unknown,
  requested: RootLimits, programLimits: ProgramLimits = PROGRAM_LIMITS,
): BindRootResult {
  const begun = beginRoot(selection, batch, meter, requested);
  const r = bindRootWith(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, begun.hook,
    begun.program, programLimits === PROGRAM_LIMITS ? programLimits : lowered(programLimits));
  if (!r.ok) {
    begun.refused();
    return r;
  }
  return Object.freeze({ ok: true, binding: r.bound as RootBinding });
}

export interface BegunRoot {
  /** The caller's selection's own checked graph. */
  readonly graph: ProgramGraph;
  readonly program: ProgramWork;
  /** The batch flag, the publications in path order and the emitter of the root item. */
  readonly hook: RootHook;
  /** Count an invalid-binding refusal. */
  readonly refused: () => void;
  /** The root emitted by the hook, or null before emission. */
  readonly binding: () => RootBinding | null;
}

export function beginRoot(selection: unknown, batch: unknown, meter: unknown, requested: RootLimits): BegunRoot {
  const c = countsOf(meter);
  const limits = loweredRoot(requested);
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

/** The array head of 13 items, the domain, the generation and the profile. */
const ENVELOPE = envelope(13, "rhizomatic.invocation");

/** One column's measured component fields, once per binding. */
interface Measured {
  /** UTF-8 octets of the name. */
  readonly name: number;
  readonly source: Uint8Array;
  /** The boundary item and the cutoff array. */
  readonly scope: Uint8Array;
  readonly cutoffs: number;
}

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
        add(integerSize(o));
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
        add(1 + stringSize(m.name) + m.source.length + m.scope.length +
          1 + stringSize(t.authority.length) + stringSize(t.choice.length));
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
        add(1 + headSize(i) + stringSize(m.name) + m.scope.length);
      }
    }
  } finally {
    c.sizedOctets += total;
  }

  // Write once into storage of the exact size, then hash once.
  const out = new ItemWriter(new Uint8Array(total));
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
