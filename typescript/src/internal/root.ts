// Authorized root binding of a question: spec/alg2/13-invocations.md §§1–2, 4 and 09-programs.md §4.

import { sha256 } from "./assertion.ts";
import { type Cutoff, prefixItems } from "./request.ts";
import { Budget } from "./budget.ts";
import { sizeArgumentPairs, type SizedArguments } from "./value/bytes.ts";
import { compareRootBytes } from "./invocation.ts";
import {
  bindRootIn as bindProgramRoot, type BoundRoot, type ProgramGraph, type RootHook, type RootLevel, type Site,
} from "./program.ts";
import { selectionChoices, type Selection } from "./publication.ts";
import { envelope, headSize, integerSize, ItemWriter, stringSize } from "./wire.ts";
import { hexOf } from "./octets.ts";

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

export function bindRootIn(
  selection: unknown, args: unknown, answers: unknown, candidates: unknown, level: unknown, batch: unknown, clock: unknown,
  table: unknown, assignments: unknown, restrictions: unknown, decide: unknown,
  budget: Budget = new Budget(),
): BindRootResult {
  const begun = beginRoot(selection, batch, budget);
  const r = bindProgramRoot(begun.graph, args, answers, candidates, level, clock, table, assignments, restrictions, decide, begun.hook, budget);
  if (!r.ok) return r;
  return Object.freeze({ ok: true, binding: r.bound as RootBinding });
}

interface BegunRoot {
  /** The caller's selection's own checked graph. */
  readonly graph: ProgramGraph;
  /** The batch flag, the publications in path order and the emitter of the root item. */
  readonly hook: RootHook;
  /** The root emitted by the hook, or null before emission. */
  readonly binding: () => RootBinding | null;
}

export function beginRoot(selection: unknown, batch: unknown, budget: Budget): BegunRoot {
  const chosen = selectionChoices(selection);
  if (typeof batch !== "boolean") throw new TypeError("the batch permission is a Boolean");
  const links = chosen.links;
  const publications = Object.freeze(links.map((l) => Object.freeze({ path: l.path, ref: hexOf(l.ref) })));
  let emitted: RootBinding | null = null;
  const hook: RootHook = Object.freeze({
    batch, publications,
    emit: (bound: BoundRoot) => {
      if (emitted !== null) throw new Error("a binding emits one root");
      emitted = emit(bound, selection as Selection, links, batch, budget);
      return emitted;
    },
  });
  return Object.freeze({
    graph: chosen.graph, hook,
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
  budget: Budget,
): RootBinding {
  let total = 0;
  const add = (n: number): void => {
    total += n;
    budget.checkItemOctets(total, "authorized root");
  };
  const columns = bound.columns;
  const measured = new Map<number, Measured>();
  /** One column measured once: its name bounded by its UTF-16 length before its UTF-8 is measured. */
  const measure = (j: number): Measured => {
    const known = measured.get(j);
    if (known !== undefined) return known;
    const col = columns[j]!;
    // UTF-8 never takes fewer octets than UTF-16 code units.
    budget.checkItemOctets(total + col.name.length, "authorized root");
    const items = prefixItems(col.prefix);
    const m: Measured = { name: Buffer.byteLength(col.name, "utf8"), source: items.source, scope: items.scope, cutoffs: items.cutoffs };
    measured.set(j, m);
    return m;
  };
  add(ENVELOPE.length + 34);
  // Publications: [path, Ref] in path order.
  budget.step(links.length);
  add(headSize(links.length));
  for (const l of links) {
    budget.step(l.path.length);
    add(1 + headSize(l.path.length));
    for (const o of l.path) add(integerSize(o));
    add(34);
  }
  // Arguments: one embedded pair per parameter.
  budget.step(bound.args.length);
  add(headSize(bound.args.length));
  const sized: SizedArguments = sizeArgumentPairs(bound.args, total, budget);
  total = sized.total;
  // Outputs, then candidates.
  budget.step(bound.outputs.length + bound.candidates.length);
  add(headSize(bound.outputs.length));
  for (const o of bound.outputs) add(headSize(o));
  add(headSize(bound.candidates.length));
  for (const o of bound.candidates) add(headSize(o));
  // Level, time and batch.
  add(1 + bound.level.length + (bound.at === null ? 1 : integerSize(bound.at)) + 1);
  // Root slots in declaration order, components in flattened order.
  budget.step(bound.slots.length);
  add(headSize(bound.slots.length));
  for (const slot of bound.slots) {
    budget.step(slot.length);
    add(headSize(slot.length));
    for (const j of slot) {
      const m = measure(j);
      budget.step(m.cutoffs);
      const t = columns[j]!.trust;
      add(1 + stringSize(m.name) + m.source.length + m.scope.length +
        1 + stringSize(t.authority.length) + stringSize(t.choice.length));
    }
  }
  // Changed bindings in call path order, then child slot order.
  budget.step(bound.changed.length);
  add(headSize(bound.changed.length));
  for (const r of bound.changed) {
    budget.step(r.path.length + r.retained.length);
    add(1 + headSize(r.path.length));
    for (const k of r.path) add(headSize(k));
    add(headSize(r.slot));
    add(headSize(r.retained.length));
    for (const [i, j, narrowed] of r.retained) {
      if (!narrowed) {
        add(1 + headSize(i));
        continue;
      }
      const m = measure(j);
      budget.step(m.cutoffs);
      add(1 + headSize(i) + stringSize(m.name) + m.scope.length);
    }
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
  const digest = sha256(out.bytes);
  return constructBinding(Object.freeze({ selection, bytes: out.bytes, digest }));
}

export function compareRootIn(binding: unknown, identity: unknown): boolean {
  const mine = bindingOf(binding).bytes;
  return compareRootBytes(identity, mine);
}

export type { RootLevel };

export interface RootColumn {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
