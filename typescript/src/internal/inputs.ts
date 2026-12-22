// Input preparation for a received Basis: spec/alg2/14-basis.md §3 step 1.

import { ExecutionLimit } from "../restricted.ts";
import { setElement, setSize, type Value } from "../value.ts";
import { hasField, matchesLocation, recordField, sameCanonical, scalarOctets } from "./value/row-match.ts";
import type { IndexName } from "../request.ts";
import {
  basisArgument, basisArguments, basisComponent, basisComponents, basisField, basisFields, basisPin, basisPublication, basisPublications,
  basisRequest, basisRequests, basisRestriction, basisRestrictions, basisSlots, isBasis, type BasisItem,
} from "./basis.ts";
import { graphBodies, type CheckedBody, type CheckedLink, type ProgramGraph } from "./program.ts";
import { copy, sameOctets } from "./octets.ts";
import { lowerLimits, position } from "./host.ts";

export interface InputsLimits {
  readonly instances: number;
}
// Written out, not read from ./program.ts.
export const INPUTS_LIMITS: InputsLimits = Object.freeze({ instances: 256 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredInputs(limits: unknown): InputsLimits {
  return lowerLimits(INPUTS_LIMITS, limits);
}

/** Compressed radix tree over exact octets (max 256 branches per node) to avoid host string-map hash collisions. */
class TrieNode<T> {
  key: Uint8Array;
  start: number;
  readonly end: number;
  readonly children = new Map<number, TrieNode<T>>();
  value: T | undefined = undefined;
  constructor(key: Uint8Array, start: number, end: number) {
    this.key = key;
    this.start = start;
    this.end = end;
  }
}
const NO_OCTETS = new Uint8Array(0);
class Trie<T> {
  readonly #root = new TrieNode<T>(NO_OCTETS, 0, 0);
  /** The terminal node of the exact octets, inserted when absent if `insert`, otherwise null. */
  locate(bytes: Uint8Array, insert: boolean): TrieNode<T> | null {
    let node = this.#root;
    let at = 0;
    const end = bytes.length;
    while (at < end) {
      const b = bytes[at]!;
      const child = node.children.get(b);
      if (child === undefined) {
        if (!insert) return null;
        const leaf = new TrieNode<T>(bytes, at, end);
        node.children.set(b, leaf);
        return leaf;
      }
      let pos = child.start + 1;
      at++;
      while (pos < child.end && at < end) {
        if (child.key[pos] !== bytes[at]) break;
        pos++;
        at++;
      }
      if (pos === child.end) {
        node = child;
        continue;
      }
      if (!insert) return null;
      // Split the edge before the first disagreement, or at the end of a shorter key.
      const prefix = new TrieNode<T>(child.key, child.start, pos);
      node.children.set(b, prefix);
      child.start = pos;
      prefix.children.set(child.key[pos]!, child);
      if (at === end) return prefix;
      const leaf = new TrieNode<T>(bytes, at, end);
      prefix.children.set(bytes[at]!, leaf);
      return leaf;
    }
    return node;
  }
}

const utf8 = new TextEncoder();

type Cutoff = readonly [op: bigint, time: bigint, includeUntimed: boolean];

/** One projected component: its exact fields and where it first appears. */
interface ComponentState {
  readonly name: string;
  readonly nameBytes: Uint8Array;
  /** The source is shared with the component it was inherited from, never copied again. */
  readonly source: Uint8Array;
  /** One number per distinct source octets among the root components: inherited sources compare by it. */
  readonly sourceId: number;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly origin:
    | { readonly kind: "slot"; readonly slot: number; readonly position: number }
    | { readonly kind: "restriction"; readonly restriction: number; readonly retained: number };
}

/** The component of each position of one effective list; for a changed list, each immediate parent position. */
interface SlotList {
  readonly components: readonly number[];
  readonly parents: readonly number[] | null;
}

interface SlotState {
  /** Shared unchanged with the mapped parent slot, or owned by a root slot or a restriction. */
  readonly list: SlotList;
  /** The mapped slot of the immediate parent, or -1 at the root. */
  readonly caller: number;
  /** The Basis restriction position that changed this slot, or -1. */
  readonly restriction: number;
}

interface InstanceState {
  readonly body: number;
  readonly parent: number;
  readonly call: number;
  readonly path: readonly number[];
  /** The root's answer outputs, or the call's selected ports, ascending. */
  readonly requested: readonly number[];
  readonly marked: Uint8Array;
  /** The child instance of each demanded call instruction, or -1. */
  readonly children: Int32Array;
  /** One byte per parameter: a relation operand reached by demand, or a value parameter a marked instruction mentions. */
  readonly uses: Uint8Array;
  readonly slots: SlotState[];
}

interface InputsState {
  readonly basis: BasisItem;
  readonly graph: ProgramGraph;
  /** The graph's checked bodies, opened once by this check; only the calculation reads them. */
  readonly bodies: readonly CheckedBody[];
  readonly publications: readonly number[];
  readonly outputs: readonly number[];
  readonly candidates: readonly number[];
  readonly args: readonly number[];
  readonly instances: readonly InstanceState[];
  readonly components: readonly ComponentState[];
  readonly entries: readonly number[];
}

const sealedInputs = Symbol("basis inputs");
let constructInputs: (state: InputsState) => BasisInputs;
let openInputs: (x: unknown) => InputsState | null;

export class BasisInputs {
  readonly #state: InputsState;
  private constructor(token: typeof sealedInputs, state: InputsState) {
    if (token !== sealedInputs) throw new TypeError("only checkBasisInputs describes inputs");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructInputs = (state) => new BasisInputs(sealedInputs, state);
    openInputs = (x) => (typeof x === "object" && x !== null && #state in x ? (x as BasisInputs).#state : null);
  }
}

export type CheckInputs = { readonly ok: true; readonly inputs: BasisInputs } | { readonly ok: false };
const NEGATIVE: CheckInputs = Object.freeze({ ok: false });

/** A negative answer at the point the check stops. Never seen by a caller. */
class Negative {}
function no(): never {
  throw new Negative();
}

function sameCutoffs(a: readonly Cutoff[], b: readonly Cutoff[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x[0] !== y[0] || x[1] !== y[1] || x[2] !== y[2]) return false;
  }
  return true;
}

export function checkInputsWith(basis: unknown, graph: unknown, requested: InputsLimits): CheckInputs {
  if (!isBasis(basis)) throw new TypeError("expected a BasisItem from decodeBasis");
  const bodies = graphBodies(graph);
  const limits = loweredInputs(requested);
  try {
    const state = recover(basis, graph as ProgramGraph, bodies, limits);
    return Object.freeze({ ok: true, inputs: constructInputs(state) });
  } catch (e) {
    if (!(e instanceof Negative)) throw e;
    return NEGATIVE;
  }
}

function recover(
  basis: BasisItem, graph: ProgramGraph, bodies: readonly CheckedBody[], limits: InputsLimits,
): InputsState {
  const root = bodies[0]!.state;

  // 1. The root pin, then every publication path from the root by import ordinal.
  const pin = basisPin(basis);
  for (let i = 0; i < 32; i += 1) {
    if (pin[i] !== root.pin[i]) no();
  }
  const publications: number[] = [];
  for (let k = 0; k < basisPublications(basis); k += 1) {
    const p = basisPublication(basis, k);
    let body = 0;
    for (const o of p.importPath) {
      const b = bodies[body]!;
      if (o >= BigInt(b.state.imports.length)) no();
      body = b.targets[Number(o)]!;
    }
    publications.push(body);
  }

  // 2. Bound the declared instances, the root and idle sites included, before any expansion:
  // each body's subtree once, saturating one over the allowance, by call edges only.
  const ceiling = limits.instances;
  const sizes = new Int32Array(bodies.length).fill(-1);
  const size = (b: number): number => {
    const known = sizes[b]!;
    if (known >= 0) return known;
    const body = bodies[b]!;
    let n = 1;
    for (const ins of body.state.instructions) {
      if (ins.call === null) continue;
      n = Math.min(ceiling + 1, n + size(body.targets[ins.call.import]!));
    }
    sizes[b] = n;
    return n;
  };
  if (size(0) > ceiling) throw new ExecutionLimit(`a program exceeds ${ceiling} declared call instances`);

  // 3. Both selections by exact label and declared type, then demand from the answers alone.
  const labels = new Trie<number>();
  const indexLabel = (label: string, insert: boolean) => labels.locate(utf8.encode(label), insert);
  root.outputs.forEach((output, i) => { indexLabel(output.name, true)!.value = i; });
  const select = (record: "outputs" | "candidates"): number[] => {
    const out: number[] = [];
    for (let k = 0; k < basisFields(basis, record); k += 1) {
      const f = basisField(basis, record, k);
      const o = indexLabel(f.label, false)?.value;
      if (o === undefined) no();
      if (!root.outputs[o]!.checked.matches(f.value)) no();
      out.push(o);
    }
    return out;
  };
  const outputs = select("outputs");
  const candidates = select("candidates");
  const answer = new Uint8Array(root.outputs.length);
  for (const o of outputs) answer[o] = 1;
  const requestedRoot: number[] = [];
  for (let o = 0; o < answer.length; o += 1) if (answer[o] === 1) requestedRoot.push(o);

  const instances: InstanceState[] = [];
  let probed = false;
  const expand = (body: number, parent: number, call: number, path: readonly number[], requested: readonly number[]): number => {
    const id = instances.length;
    const st = bodies[body]!.state;
    const marked = new Uint8Array(st.instructions.length);
    const uses = new Uint8Array(st.parameters.length);
    const use = (p: number): void => {
      uses[p] = 1;
    };
    const touch = (link: CheckedLink): void => {
      if (link.kind === "instruction") marked[link.instruction] = 1;
      else use(link.parameter);
    };
    for (const o of requested) touch(st.outputs[o]!.operand);
    for (let k = marked.length - 1; k >= 0; k -= 1) {
      if (marked[k] !== 1) continue;
      const ins = st.instructions[k]!;
      if (ins.operation === "probe") probed = true;
      for (const link of ins.operands) touch(link);
      for (const p of ins.parameters) use(p);
    }
    const children = new Int32Array(st.instructions.length).fill(-1);
    instances.push({ body, parent, call, path, requested, marked, children, uses, slots: [] });
    for (let k = 0; k < marked.length; k += 1) {
      const ins = st.instructions[k]!;
      if (marked[k] !== 1 || ins.call === null) continue;
      children[k] = expand(bodies[body]!.targets[ins.call.import]!, id, k, Object.freeze([...path, k]), ins.call.selected);
    }
    return id;
  };
  expand(0, -1, -1, Object.freeze([]), Object.freeze(requestedRoot));
  const top = instances[0]!;
  for (const o of candidates) {
    const link = root.outputs[o]!.operand;
    if ((link.kind === "instruction" ? top.marked[link.instruction] : top.uses[link.parameter]) !== 1) no();
  }

  // 4. Exactly the demanded root arguments, at their own ordinals, with their declared types.
  const args: number[] = [];
  {
    let next = 0;
    const n = basisArguments(basis);
    for (let k = 0; k < n; k += 1) {
      const a = basisArgument(basis, k);
      if (a.ordinal >= BigInt(root.parameters.length)) no();
      const p = Number(a.ordinal);
      while (next < p && top.uses[next] !== 1) next += 1;
      if (next !== p || top.uses[p] !== 1) no();
      if (!root.parameters[p]!.checked.matches(a.value)) no();
      args.push(p);
      next = p + 1;
    }
    for (; next < root.parameters.length; next += 1) if (top.uses[next] === 1) no();
  }

  // 5. Every root slot in order, then each restriction at a demanded call, then the effective
  // slots of every demanded instance in preorder, each ancestor before its children.
  const names = new Trie<number>();
  const components: ComponentState[] = [];
  const sources = new Trie<number>();
  let sourceCount = 0;
  const seen: number[] = [];
  let stamp = 0;

  const slotCount = basisSlots(basis);
  if (slotCount !== root.slots.length) no();
  for (let j = 0; j < slotCount; j += 1) {
    const list: number[] = [];
    for (let p = 0; p < basisComponents(basis, j); p += 1) {
      const x = basisComponent(basis, j, p);
      const nameBytes = utf8.encode(x.name);
      const node = names.locate(nameBytes, true)!;
      if (node.value === undefined) {
        // Index the source octets once per distinct root name, so that a narrowing never compares
        // inherited source bytes again.
        const at = sources.locate(x.source, true)!;
        if (at.value === undefined) at.value = sourceCount++;
        node.value = components.length;
        components.push(Object.freeze({
          name: x.name, nameBytes, source: x.source, sourceId: at.value, boundary: x.boundary, cutoffs: x.cutoffs,
          origin: Object.freeze({ kind: "slot", slot: j, position: p }),
        }));
      }
      list.push(node.value);
    }
    top.slots.push(Object.freeze({ list: Object.freeze({ components: Object.freeze(list), parents: null }), caller: -1, restriction: -1 }));
  }

  // Place each restriction: its call path through demanded calls only, then a child slot in range.
  const placed = new Map<number, Int32Array>();
  const retainedOf: ReturnType<typeof basisRestriction>[] = [];
  for (let r = 0; r < basisRestrictions(basis); r += 1) {
    const x = basisRestriction(basis, r);
    retainedOf.push(x);
    let inst = 0;
    for (const o of x.callPath) {
      const here = instances[inst]!;
      const st = bodies[here.body]!.state;
      if (o >= BigInt(st.instructions.length)) no();
      const k = Number(o);
      if (st.instructions[k]!.call === null || here.marked[k] !== 1) no();
      inst = here.children[k]!;
    }
    const slots = bodies[instances[inst]!.body]!.state.slots.length;
    if (x.slot >= BigInt(slots)) no();
    let at = placed.get(inst);
    if (at === undefined) {
      at = new Int32Array(slots).fill(-1);
      placed.set(inst, at);
    }
    at[Number(x.slot)] = r;
  }

  const narrow = (parent: SlotList, r: number): SlotList => {
    const retained = retainedOf[r]!.retained;
    const n = parent.components.length;
    const list: number[] = [];
    const parents: number[] = [];
    stamp += 1;
    let unchanged = true;
    let previous = -1n;
    for (let i = 0; i < retained.length; i += 1) {
      const e = retained[i]!;
      if (e.parent <= previous || e.parent >= BigInt(n)) no();
      previous = e.parent;
      const p = Number(e.parent);
      const from = parent.components[p]!;
      let id = from;
      if ("name" in e) {
        unchanged = false;
        const f = components[from]!;
        const bytes = utf8.encode(e.name);
        const node = names.locate(bytes, true)!;
        // A narrowing changes the name and the boundary or the cutoffs; it inherits the source.
        if (sameOctets(bytes, f.nameBytes)) no();
        if (sameOctets(e.boundary, f.boundary) && sameCutoffs(e.cutoffs, f.cutoffs)) no();
        if (node.value === undefined) {
          node.value = components.length;
          components.push(Object.freeze({
            name: e.name, nameBytes: bytes, source: f.source, sourceId: f.sourceId, boundary: e.boundary, cutoffs: e.cutoffs,
            origin: Object.freeze({ kind: "restriction", restriction: r, retained: i }),
          }));
        } else {
          // Every occurrence of a name agrees on source, boundary and cutoffs.
          const rep = components[node.value]!;
          if (f.sourceId !== rep.sourceId || !sameOctets(e.boundary, rep.boundary) || !sameCutoffs(e.cutoffs, rep.cutoffs)) no();
        }
        id = node.value;
      }
      // Distinct resulting names within the slot, unchanged members included.
      if (seen[id] === stamp) no();
      seen[id] = stamp;
      list.push(id);
      parents.push(p);
    }
    if (unchanged && retained.length === n) no();
    return Object.freeze({ components: Object.freeze(list), parents: Object.freeze(parents) });
  };

  for (let x = 1; x < instances.length; x += 1) {
    const inst = instances[x]!;
    const up = instances[inst.parent]!;
    const sources = bodies[up.body]!.state.instructions[inst.call]!.call!.sources;
    const at = placed.get(x);
    for (let j = 0; j < sources.length; j += 1) {
      const caller = sources[j]!.caller;
      const from = up.slots[caller]!;
      const r = at === undefined ? -1 : at[j]!;
      if (r < 0) {
        inst.slots.push(Object.freeze({ list: from.list, caller, restriction: -1 }));
      } else {
        inst.slots.push(Object.freeze({ list: narrow(from.list, r), caller, restriction: r }));
      }
    }
  }
  for (const inst of instances) Object.freeze(inst.slots);

  // 6. The table in order: each name among the components, rows for every entry (or, with a
  // demanded probe, any of the three forms), each row's attached key and its index match, and one
  // complete Header per Ref across the table.
  const refs = new Trie<Value>();
  const entries: number[] = [];
  for (let e = 0; e < basisRequests(basis); e += 1) {
    const q = basisRequest(basis, e);
    const node = names.locate(utf8.encode(q.name), false);
    if (node === null || node.value === undefined) no();
    entries.push(node.value);
    // With a demanded probe all three response forms are admitted here and checked against uses during calculation; otherwise commitment or null fails here.
    if (q.response.form !== "rows") {
      if (!probed) no();
      continue;
    }
    const rows = q.response.rows;
    const index: IndexName = q.index;
    const key = q.key;
    const want = (name: string) => recordField(key, name);
    const n = setSize(rows);
    for (let i = 0; i < n; i += 1) {
      const row = setElement(rows, i);
      if (!sameCanonical(recordField(row, "key"), key)) no();
      const value = recordField(row, "value");
      const got = (name: string) => recordField(value, name);
      switch (index) {
        case "body":
        case "pointers":
        case "proof":
          if (!sameCanonical(got("ref"), want("ref"))) no();
          break;
        case "incoming":
          if (!sameCanonical(got("target"), want("target"))) no();
          if (hasField(key, "role") && !sameCanonical(got("role"), want("role"))) no();
          if (hasField(key, "context") && !sameCanonical(got("context"), want("context"))) no();
          break;
        case "location":
          if (!matchesLocation(got("target"), want("scheme"), want("locator"))) no();
          break;
        case "author":
          if (!sameCanonical(got("author"), want("author"))) no();
          break;
        case "all":
          break;
      }
      if (index === "body" || index === "author" || index === "all") {
        const ref = scalarOctets(got("ref"));
        const at = refs.locate(ref, true)!;
        if (at.value === undefined) {
          at.value = value;
        } else {
          if (!sameCanonical(value, at.value)) no();
        }
      }
    }
  }

  for (const inst of instances) Object.freeze(inst);
  return Object.freeze({
    basis, graph, bodies,
    publications: Object.freeze(publications),
    outputs: Object.freeze(outputs),
    candidates: Object.freeze(candidates),
    args: Object.freeze(args),
    instances: Object.freeze(instances),
    components: Object.freeze(components),
    entries: Object.freeze(entries),
  });
}

export function inputsState(x: unknown): InputsState {
  const s = openInputs(x);
  if (s === null) throw new TypeError("expected BasisInputs from checkBasisInputs");
  return s;
}

export type { InputsState, InstanceState as InputsInstanceState, SlotState as InputsSlotState, ComponentState as InputsComponentState };

export function isBasisInputs(x: unknown): x is BasisInputs {
  return openInputs(x) !== null;
}
/** The exact item described, shared. */
export function inputsBasis(i: BasisInputs): BasisItem { return inputsState(i).basis; }
/** The exact graph it was checked against, shared. */
export function inputsGraph(i: BasisInputs): ProgramGraph { return inputsState(i).graph; }
/** The destination body of publication k of the item, in its wire order. */
export function inputsPublication(i: BasisInputs, k: number): number {
  const s = inputsState(i).publications;
  return s[position(k, s.length)]!;
}
/** The root output ordinal of field k of one result record, in its Text order. */
export function inputsField(i: BasisInputs, record: "outputs" | "candidates", k: number): number {
  const s = inputsState(i);
  if (record !== "outputs" && record !== "candidates") throw new TypeError("a record is \"outputs\" or \"candidates\"");
  const list = record === "outputs" ? s.outputs : s.candidates;
  return list[position(k, list.length)]!;
}
/** The root parameter ordinal of argument entry k of the item. */
export function inputsArgument(i: BasisInputs, k: number): number {
  const s = inputsState(i).args;
  return s[position(k, s.length)]!;
}
/** Demanded instances in preorder, the root at 0. */
export function inputsInstances(i: BasisInputs): number { return inputsState(i).instances.length; }

export interface InputsInstanceFields {
  readonly body: number;
  /** The parent instance and its call instruction, or -1 at the root. */
  readonly parent: number;
  readonly call: number;
  readonly path: number[];
  /** The root's answer outputs or the call's selected ports, ascending. */
  readonly requested: number[];
  /** Marked instructions, ascending. */
  readonly marked: number[];
  /** Each demanded call instruction and its child instance, ascending. */
  readonly children: [instruction: number, child: number][];
  /** Parameters used: relation operands reached by demand and value parameters mentioned by a marked instruction, ascending. */
  readonly parameters: number[];
  readonly slots: number;
}
export function inputsInstance(i: BasisInputs, x: number): InputsInstanceFields {
  const s = inputsState(i).instances;
  const inst = s[position(x, s.length)]!;
  const marked: number[] = [];
  const children: [number, number][] = [];
  for (let k = 0; k < inst.marked.length; k += 1) {
    if (inst.marked[k] !== 1) continue;
    marked.push(k);
    if (inst.children[k]! >= 0) children.push([k, inst.children[k]!]);
  }
  const parameters: number[] = [];
  for (let p = 0; p < inst.uses.length; p += 1) if (inst.uses[p] === 1) parameters.push(p);
  return {
    body: inst.body, parent: inst.parent, call: inst.call, path: inst.path.slice(), requested: inst.requested.slice(), marked, children,
    parameters, slots: inst.slots.length,
  };
}
/** The child instance of instruction k of instance x, or -1 when k is not a demanded call. */
export function inputsChild(i: BasisInputs, x: number, k: number): number {
  const s = inputsState(i).instances;
  const inst = s[position(x, s.length)]!;
  return inst.children[position(k, inst.children.length)]!;
}
/** Effective slot j of instance x: its length, the mapped parent slot (-1 at the root) and the restriction position (-1 if unchanged). */
export function inputsSlot(i: BasisInputs, x: number, j: number): { readonly length: number; readonly caller: number; readonly restriction: number } {
  const s = inputsState(i).instances;
  const inst = s[position(x, s.length)]!;
  const slot = inst.slots[position(j, inst.slots.length)]!;
  return { length: slot.list.components.length, caller: slot.caller, restriction: slot.restriction };
}
/** Position p of effective slot j of instance x: its projected component and its immediate parent position (-1 at the root). */
export function inputsMember(i: BasisInputs, x: number, j: number, p: number): { readonly component: number; readonly parent: number } {
  const s = inputsState(i).instances;
  const inst = s[position(x, s.length)]!;
  const slot = inst.slots[position(j, inst.slots.length)]!;
  const at = position(p, slot.list.components.length);
  const parent = slot.caller < 0 ? -1 : slot.restriction < 0 ? at : slot.list.parents![at]!;
  return { component: slot.list.components[at]!, parent };
}
/** Distinct projected components, one per name. */
export function inputsComponents(i: BasisInputs): number { return inputsState(i).components.length; }
export interface InputsComponentFields {
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: (readonly [op: bigint, time: bigint, includeUntimed: boolean])[];
  /** Its first appearance: a root slot position, or a narrowing (restriction and retained positions). */
  readonly origin:
    | { readonly kind: "slot"; readonly slot: number; readonly position: number }
    | { readonly kind: "restriction"; readonly restriction: number; readonly retained: number };
}
export function inputsComponent(i: BasisInputs, k: number): InputsComponentFields {
  const s = inputsState(i).components;
  const x = s[position(k, s.length)]!;
  return {
    name: x.name, source: copy(x.source), boundary: copy(x.boundary), cutoffs: x.cutoffs.map(([o, t, u]) => [o, t, u] as const),
    origin: { ...x.origin },
  };
}
/** The one projected component named by table entry e. */
export function inputsEntry(i: BasisInputs, e: number): number {
  const s = inputsState(i).entries;
  return s[position(e, s.length)]!;
}
