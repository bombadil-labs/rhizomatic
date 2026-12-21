// The inputs a Basis needs before any calculation (spec/alg2/14-basis.md §3 step 1) under the
// local policy of docs/alg2/4-11-basis-inputs.md. ../inputs.ts holds the public exports and
// documents the entry. The sealed description, its constructor, the key that opens a graph's
// checked bodies and the limits a test lowers never leave this module.
//
// The check reads a sealed BasisItem through the 4.9 accessors and the checked bodies of a
// resolved ProgramGraph in place. It evaluates no expression, reaches no route, checks no
// signature, assembles no result and decodes or hashes nothing of the item.

import { ExecutionLimit } from "../restricted.ts";
import {
  hasField, matchesLocation, recordField, sameCanonical, scalarOctets, setElement, setSize, ValueWork, type Value,
} from "../value.ts";
import type { IndexName } from "../request.ts";
import {
  basisArgument, basisArguments, basisComponent, basisComponents, basisField, basisFields, basisPin, basisPublication, basisPublications,
  basisRequest, basisRequests, basisRestriction, basisRestrictions, basisSlots, isBasis, type BasisItem,
} from "./basis.ts";
import { graphBodies, type CheckedBody, type CheckedLink, type ProgramGraph } from "./program.ts";
import { requireCalculationKey } from "./calculation.ts";

// Only this module opens the checked bodies of a graph (./program.ts, graphBodies); it hands them
// on with a description to the Basis calculation alone (inputsStateFor, ./calculation.ts).
const inputsKey = Symbol("basis inputs");
export function requireInputsKey(key: unknown): void {
  if (key !== inputsKey) throw new TypeError("only the Basis input check reads a graph's checked bodies");
}

// ---------------------------------------------------------------------------------------------
// Limits

/**
 * The private ceiling of one check, inclusive: the program runner's declared call instances, the
 * root and idle sites included (PROGRAM_LIMITS.instances). The graph and reader keep their own.
 */
export interface InputsLimits {
  readonly instances: number;
}
// Written out, not read from ./program.ts: the two modules are in one import cycle.
export const INPUTS_LIMITS: InputsLimits = Object.freeze({ instances: 256 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredInputs(limits: unknown): InputsLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const n: unknown = (limits as Record<string, unknown>).instances;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > INPUTS_LIMITS.instances) {
    throw new TypeError("a private limit can only be lowered");
  }
  return Object.freeze({ instances: n });
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    checks: 0, described: 0, negatives: 0,
    pinOctets: 0, publications: 0, pathSteps: 0,
    bodiesSized: 0, sizeEdges: 0,
    fields: 0, labelOctets: 0, declaredLabelOctets: 0, labelBranches: 0, labelComparedOctets: 0,
    instances: 0, marks: 0, edges: 0, parameterUses: 0,
    arguments: 0,
    slots: 0, components: 0, restrictions: 0, pathOrdinals: 0, retained: 0, narrowings: 0, effectiveSlots: 0, sharedSlots: 0,
    names: 0, nameOctets: 0, nameBranches: 0, nameComparedOctets: 0, sourceBranches: 0, sourceComparedOctets: 0,
    componentComparisons: 0, comparedOctets: 0, cutoffComparisons: 0,
    entries: 0, rows: 0, headers: 0, headerBranches: 0, headerComparedOctets: 0, headerComparisons: 0,
    copiedOctets: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let valueOf: (meter: InputsWork) => ValueWork;

/**
 * Counts of Basis input checks. It only accumulates: every allowance belongs to one check, so a
 * reused meter carries counts and never a limit. Counts are kept through negative answers, local
 * stops and exceptions. Typed work (output and parameter type checks, canonical comparisons of
 * keys, fields and Headers) counts on `value`. Nothing a caller reads changes a check.
 */
export class InputsWork {
  readonly #counts = counters();
  readonly #value = new ValueWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be an InputsWork");
      return (meter as InputsWork).#counts;
    };
    valueOf = (meter) => meter.#value;
  }

  /** Typed work: type checks, canonical comparisons and their components, octets and widths. */
  get value() { return this.#value; }
  /** Checks begun after the handles passed; descriptions sealed; negative answers. */
  get checks() { return this.#counts.checks; }
  get described() { return this.#counts.described; }
  get negatives() { return this.#counts.negatives; }
  /** Pin octets compared, through the first difference inclusive. */
  get pinOctets() { return this.#counts.pinOctets; }
  /** Publication paths walked and import steps attempted, the failing step included. */
  get publications() { return this.#counts.publications; }
  get pathSteps() { return this.#counts.pathSteps; }
  /** Expansion bound: bodies sized once each and call edges followed while sizing. */
  get bodiesSized() { return this.#counts.bodiesSized; }
  get sizeEdges() { return this.#counts.sizeEdges; }
  /** Result fields, UTF-8 label octets on each side and work indexing and matching the labels. */
  get fields() { return this.#counts.fields; }
  get labelOctets() { return this.#counts.labelOctets; }
  get declaredLabelOctets() { return this.#counts.declaredLabelOctets; }
  get labelBranches() { return this.#counts.labelBranches; }
  get labelComparedOctets() { return this.#counts.labelComparedOctets; }
  /** Demanded instances, marked instructions, operand edges and distinct parameter uses. */
  get instances() { return this.#counts.instances; }
  get marks() { return this.#counts.marks; }
  get edges() { return this.#counts.edges; }
  get parameterUses() { return this.#counts.parameterUses; }
  /** Argument entries matched. */
  get arguments() { return this.#counts.arguments; }
  /** Root slots matched, root component appearances, restrictions placed, their call ordinals,
   * retained positions, narrowings, effective slots recovered and those shared unchanged. */
  get slots() { return this.#counts.slots; }
  get components() { return this.#counts.components; }
  get restrictions() { return this.#counts.restrictions; }
  get pathOrdinals() { return this.#counts.pathOrdinals; }
  get retained() { return this.#counts.retained; }
  get narrowings() { return this.#counts.narrowings; }
  get effectiveSlots() { return this.#counts.effectiveSlots; }
  get sharedSlots() { return this.#counts.sharedSlots; }
  /** Name index operations, the UTF-8 octets encoded for them, branch lookups and edge octets compared. */
  get names() { return this.#counts.names; }
  get nameOctets() { return this.#counts.nameOctets; }
  get nameBranches() { return this.#counts.nameBranches; }
  get nameComparedOctets() { return this.#counts.nameComparedOctets; }
  /** Source index branch lookups and edge octets: once per distinct root name, never per narrowing. */
  get sourceBranches() { return this.#counts.sourceBranches; }
  get sourceComparedOctets() { return this.#counts.sourceComparedOctets; }
  /** Narrowings compared with the representative of their name (sources by index number), and the
   * name, boundary and cutoff entries compared in those and in the change test against the parent. */
  get componentComparisons() { return this.#counts.componentComparisons; }
  get comparedOctets() { return this.#counts.comparedOctets; }
  get cutoffComparisons() { return this.#counts.cutoffComparisons; }
  /** Table entries checked, rows checked, Header rows indexed, their Ref branch lookups and edge
   * octets, and Headers compared with the representative of their Ref. */
  get entries() { return this.#counts.entries; }
  get rows() { return this.#counts.rows; }
  get headers() { return this.#counts.headers; }
  get headerBranches() { return this.#counts.headerBranches; }
  get headerComparedOctets() { return this.#counts.headerComparedOctets; }
  get headerComparisons() { return this.#counts.headerComparisons; }
  /** Octets copied in preparation through the 4.9 accessors: the pin, paths' Refs, component and
   * narrowing scopes, issuer keys and response commitments, and each Header Ref. */
  get copiedOctets() { return this.#counts.copiedOctets; }

  toJSON() {
    return { ...this.#counts, value: this.#value.toJSON() };
  }
}

// ---------------------------------------------------------------------------------------------
// Exact byte indexes

interface Steps { branches: number; compared: number }

/**
 * A compressed radix tree over exact octets. Each node labels its incoming edge with [start, end)
 * of its own key array; a branch has at most 256 keys. Each input octet costs at most one branch
 * lookup or one edge comparison, and an insertion adds at most two nodes. No host string hash.
 */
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
  locate(bytes: Uint8Array, insert: boolean, steps: Steps): TrieNode<T> | null {
    let node = this.#root;
    let at = 0;
    const end = bytes.length;
    while (at < end) {
      const b = bytes[at]!;
      steps.branches++;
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
        steps.compared++;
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

// ---------------------------------------------------------------------------------------------
// The sealed description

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

/**
 * The recovered inputs of one Basis under one resolved graph, before calculation. A private
 * description: no verified flag, run, read, entered call or permission. Immutable.
 */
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

// ---------------------------------------------------------------------------------------------
// The check

/** A negative answer at the point the check stops. Never seen by a caller. */
class Negative {}
function no(): never {
  throw new Negative();
}

function sameOctets(a: Uint8Array, b: Uint8Array, c: Counters): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    c.comparedOctets++;
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameCutoffs(a: readonly Cutoff[], b: readonly Cutoff[], c: Counters): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    c.cutoffComparisons++;
    const x = a[i]!;
    const y = b[i]!;
    if (x[0] !== y[0] || x[1] !== y[1] || x[2] !== y[2]) return false;
  }
  return true;
}

export function checkInputsWith(basis: unknown, graph: unknown, meter: unknown, requested: InputsLimits): CheckInputs {
  const c = countsOf(meter);
  if (!isBasis(basis)) throw new TypeError("expected a BasisItem from decodeBasis");
  const bodies = graphBodies(graph, inputsKey);
  const limits = requested === INPUTS_LIMITS ? requested : loweredInputs(requested);
  const vm = valueOf(meter as InputsWork);
  c.checks++;
  try {
    const state = recover(basis, graph as ProgramGraph, bodies, c, vm, limits);
    c.described++;
    return Object.freeze({ ok: true, inputs: constructInputs(state) });
  } catch (e) {
    if (!(e instanceof Negative)) throw e;
    c.negatives++;
    return NEGATIVE;
  }
}

function recover(
  basis: BasisItem, graph: ProgramGraph, bodies: readonly CheckedBody[], c: Counters, vm: ValueWork, limits: InputsLimits,
): InputsState {
  const root = bodies[0]!.state;

  // 1. The root pin, then every publication path from the root by import ordinal.
  const pin = basisPin(basis);
  c.copiedOctets += pin.length;
  for (let i = 0; i < 32; i += 1) {
    c.pinOctets++;
    if (pin[i] !== root.pin[i]) no();
  }
  const publications: number[] = [];
  for (let k = 0; k < basisPublications(basis); k += 1) {
    const p = basisPublication(basis, k);
    c.publications++;
    c.copiedOctets += p.ref.length;
    let body = 0;
    for (const o of p.importPath) {
      c.pathSteps++;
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
    c.bodiesSized++;
    const body = bodies[b]!;
    let n = 1;
    for (const ins of body.state.instructions) {
      if (ins.call === null) continue;
      c.sizeEdges++;
      n = Math.min(ceiling + 1, n + size(body.targets[ins.call.import]!));
    }
    sizes[b] = n;
    return n;
  };
  if (size(0) > ceiling) throw new ExecutionLimit(`a program exceeds ${ceiling} declared call instances`);

  // 3. Both selections by exact label and declared type, then demand from the answers alone.
  const labels = new Trie<number>();
  const indexLabel = (label: string, insert: boolean) => {
    const bytes = utf8.encode(label);
    if (insert) c.declaredLabelOctets += bytes.length;
    else c.labelOctets += bytes.length;
    const steps = { branches: 0, compared: 0 };
    const node = labels.locate(bytes, insert, steps);
    c.labelBranches += steps.branches;
    c.labelComparedOctets += steps.compared;
    return node;
  };
  root.outputs.forEach((output, i) => { indexLabel(output.name, true)!.value = i; });
  const select = (record: "outputs" | "candidates"): number[] => {
    const out: number[] = [];
    for (let k = 0; k < basisFields(basis, record); k += 1) {
      const f = basisField(basis, record, k);
      c.fields++;
      const o = indexLabel(f.label, false)?.value;
      if (o === undefined) no();
      if (!root.outputs[o]!.checked.matches(f.value, vm)) no();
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
  /** Whether any demanded instance marks a probe (docs/alg2/3-64-ready.md, "Three response forms"). */
  let probed = false;
  const expand = (body: number, parent: number, call: number, path: readonly number[], requested: readonly number[]): number => {
    const id = instances.length;
    const st = bodies[body]!.state;
    const marked = new Uint8Array(st.instructions.length);
    const uses = new Uint8Array(st.parameters.length);
    const use = (p: number): void => {
      if (uses[p] === 1) return;
      uses[p] = 1;
      c.parameterUses++;
    };
    const touch = (link: CheckedLink): void => {
      c.edges++;
      if (link.kind === "instruction") marked[link.instruction] = 1;
      else use(link.parameter);
    };
    for (const o of requested) touch(st.outputs[o]!.operand);
    for (let k = marked.length - 1; k >= 0; k -= 1) {
      if (marked[k] !== 1) continue;
      c.marks++;
      const ins = st.instructions[k]!;
      if (ins.operation === "probe") probed = true;
      for (const link of ins.operands) touch(link);
      for (const p of ins.parameters) use(p);
    }
    const children = new Int32Array(st.instructions.length).fill(-1);
    instances.push({ body, parent, call, path, requested, marked, children, uses, slots: [] });
    c.instances++;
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
      c.arguments++;
      if (a.ordinal >= BigInt(root.parameters.length)) no();
      const p = Number(a.ordinal);
      while (next < p && top.uses[next] !== 1) next += 1;
      if (next !== p || top.uses[p] !== 1) no();
      if (!root.parameters[p]!.checked.matches(a.value, vm)) no();
      args.push(p);
      next = p + 1;
    }
    for (; next < root.parameters.length; next += 1) if (top.uses[next] === 1) no();
  }

  // 5. Every root slot in order, then each restriction at a demanded call, then the effective
  // slots of every demanded instance in preorder, each ancestor before its children.
  const names = new Trie<number>();
  const nameSteps: Steps = { branches: 0, compared: 0 };
  const locateName = (bytes: Uint8Array, insert: boolean): TrieNode<number> | null => {
    c.names++;
    c.nameOctets += bytes.length;
    const before = [nameSteps.branches, nameSteps.compared] as const;
    const node = names.locate(bytes, insert, nameSteps);
    c.nameBranches += nameSteps.branches - before[0];
    c.nameComparedOctets += nameSteps.compared - before[1];
    return node;
  };
  const components: ComponentState[] = [];
  const sources = new Trie<number>();
  const sourceSteps: Steps = { branches: 0, compared: 0 };
  let sourceCount = 0;
  const seen: number[] = [];
  let stamp = 0;

  const slotCount = basisSlots(basis);
  if (slotCount !== root.slots.length) no();
  for (let j = 0; j < slotCount; j += 1) {
    c.slots++;
    const list: number[] = [];
    for (let p = 0; p < basisComponents(basis, j); p += 1) {
      const x = basisComponent(basis, j, p);
      c.components++;
      c.copiedOctets += x.source.length + x.boundary.length;
      const nameBytes = utf8.encode(x.name);
      const node = locateName(nameBytes, true)!;
      // The 4.9 reader already requires one projected component per root name.
      if (node.value === undefined) {
        // Index the source octets once per distinct root name, so that a narrowing never compares
        // inherited source bytes again.
        const before = [sourceSteps.branches, sourceSteps.compared] as const;
        const at = sources.locate(x.source, true, sourceSteps)!;
        c.sourceBranches += sourceSteps.branches - before[0];
        c.sourceComparedOctets += sourceSteps.compared - before[1];
        if (at.value === undefined) at.value = sourceCount++;
        node.value = components.length;
        components.push(Object.freeze({
          name: x.name, nameBytes, source: x.source, sourceId: at.value, boundary: x.boundary, cutoffs: x.cutoffs,
          origin: Object.freeze({ kind: "slot", slot: j, position: p }),
        }));
      }
      list.push(node.value);
    }
    c.effectiveSlots++;
    top.slots.push(Object.freeze({ list: Object.freeze({ components: Object.freeze(list), parents: null }), caller: -1, restriction: -1 }));
  }

  // Place each restriction: its call path through demanded calls only, then a child slot in range.
  const placed = new Map<number, Int32Array>();
  const retainedOf: ReturnType<typeof basisRestriction>[] = [];
  for (let r = 0; r < basisRestrictions(basis); r += 1) {
    const x = basisRestriction(basis, r);
    for (const e of x.retained) if ("name" in e) c.copiedOctets += e.boundary.length;
    retainedOf.push(x);
    c.restrictions++;
    let inst = 0;
    for (const o of x.callPath) {
      c.pathOrdinals++;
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
      c.retained++;
      if (e.parent <= previous || e.parent >= BigInt(n)) no();
      previous = e.parent;
      const p = Number(e.parent);
      const from = parent.components[p]!;
      let id = from;
      if ("name" in e) {
        c.narrowings++;
        unchanged = false;
        const f = components[from]!;
        const bytes = utf8.encode(e.name);
        const node = locateName(bytes, true)!;
        // A narrowing changes the name and the boundary or the cutoffs; it inherits the source.
        c.componentComparisons++;
        if (sameOctets(bytes, f.nameBytes, c)) no();
        if (sameOctets(e.boundary, f.boundary, c) && sameCutoffs(e.cutoffs, f.cutoffs, c)) no();
        if (node.value === undefined) {
          node.value = components.length;
          components.push(Object.freeze({
            name: e.name, nameBytes: bytes, source: f.source, sourceId: f.sourceId, boundary: e.boundary, cutoffs: e.cutoffs,
            origin: Object.freeze({ kind: "restriction", restriction: r, retained: i }),
          }));
        } else {
          // Every occurrence of a name agrees on source, boundary and cutoffs.
          const rep = components[node.value]!;
          c.componentComparisons++;
          if (f.sourceId !== rep.sourceId || !sameOctets(e.boundary, rep.boundary, c) || !sameCutoffs(e.cutoffs, rep.cutoffs, c)) no();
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
      c.effectiveSlots++;
      if (r < 0) {
        c.sharedSlots++;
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
  const refSteps: Steps = { branches: 0, compared: 0 };
  const entries: number[] = [];
  for (let e = 0; e < basisRequests(basis); e += 1) {
    const q = basisRequest(basis, e);
    c.entries++;
    for (const i of q.issuers) c.copiedOctets += i.key.length;
    if (q.response.form !== "unavailable") c.copiedOctets += q.response.commitment.length;
    const node = locateName(utf8.encode(q.name), false);
    if (node === null || node.value === undefined) no();
    entries.push(node.value);
    // docs/alg2/3-64-ready.md: when a probe is demanded, all three forms are admitted here and the
    // calculation decides each entry's form against its uses; when every demand is strict, a digest
    // or null still fails here. Every supplied pair is checked below, even an unused one.
    if (q.response.form !== "rows") {
      if (!probed) no();
      continue;
    }
    const rows = q.response.rows;
    const index: IndexName = q.index;
    const key = q.key;
    const want = (name: string) => recordField(key, name, vm);
    const n = setSize(rows);
    for (let i = 0; i < n; i += 1) {
      const row = setElement(rows, i);
      c.rows++;
      if (!sameCanonical(recordField(row, "key", vm), key, vm)) no();
      const value = recordField(row, "value", vm);
      const got = (name: string) => recordField(value, name, vm);
      switch (index) {
        case "body":
        case "pointers":
        case "proof":
          if (!sameCanonical(got("ref"), want("ref"), vm)) no();
          break;
        case "incoming":
          if (!sameCanonical(got("target"), want("target"), vm)) no();
          if (hasField(key, "role", vm) && !sameCanonical(got("role"), want("role"), vm)) no();
          if (hasField(key, "context", vm) && !sameCanonical(got("context"), want("context"), vm)) no();
          break;
        case "location":
          if (!matchesLocation(got("target"), want("scheme"), want("locator"), vm)) no();
          break;
        case "author":
          if (!sameCanonical(got("author"), want("author"), vm)) no();
          break;
        case "all":
          break;
      }
      if (index === "body" || index === "author" || index === "all") {
        const ref = scalarOctets(got("ref"));
        c.copiedOctets += ref.length;
        c.headers++;
        const before = [refSteps.branches, refSteps.compared] as const;
        const at = refs.locate(ref, true, refSteps)!;
        c.headerBranches += refSteps.branches - before[0];
        c.headerComparedOctets += refSteps.compared - before[1];
        if (at.value === undefined) {
          at.value = value;
        } else {
          c.headerComparisons++;
          if (!sameCanonical(value, at.value, vm)) no();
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

// ---------------------------------------------------------------------------------------------
// Inspection: direct positional access, fresh copies, sealed handles shared

function stateOf(x: unknown): InputsState {
  const s = openInputs(x);
  if (s === null) throw new TypeError("expected BasisInputs from checkBasisInputs");
  return s;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);

/**
 * The sealed state of a description and its checked bodies, for the Basis calculation alone
 * (docs/alg2/4-12-calculation.md). A forged or proxied handle throws TypeError.
 */
export function inputsStateFor(key: unknown, x: unknown): InputsState {
  requireCalculationKey(key);
  return stateOf(x);
}
export type { InputsState, InstanceState as InputsInstanceState, SlotState as InputsSlotState, ComponentState as InputsComponentState };

export function isBasisInputs(x: unknown): x is BasisInputs {
  return openInputs(x) !== null;
}
/** The exact item described, shared. */
export function inputsBasis(i: BasisInputs): BasisItem { return stateOf(i).basis; }
/** The exact graph it was checked against, shared. */
export function inputsGraph(i: BasisInputs): ProgramGraph { return stateOf(i).graph; }
/** The destination body of publication k of the item, in its wire order. */
export function inputsPublication(i: BasisInputs, k: number): number {
  const s = stateOf(i).publications;
  return s[position(k, s.length)]!;
}
/** The root output ordinal of field k of one result record, in its Text order. */
export function inputsField(i: BasisInputs, record: "outputs" | "candidates", k: number): number {
  const s = stateOf(i);
  if (record !== "outputs" && record !== "candidates") throw new TypeError("a record is \"outputs\" or \"candidates\"");
  const list = record === "outputs" ? s.outputs : s.candidates;
  return list[position(k, list.length)]!;
}
/** The root parameter ordinal of argument entry k of the item. */
export function inputsArgument(i: BasisInputs, k: number): number {
  const s = stateOf(i).args;
  return s[position(k, s.length)]!;
}
/** Demanded instances in preorder, the root at 0. */
export function inputsInstances(i: BasisInputs): number { return stateOf(i).instances.length; }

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
  const s = stateOf(i).instances;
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
  const s = stateOf(i).instances;
  const inst = s[position(x, s.length)]!;
  return inst.children[position(k, inst.children.length)]!;
}
/** Effective slot j of instance x: its length, the mapped parent slot (-1 at the root) and the restriction position (-1 if unchanged). */
export function inputsSlot(i: BasisInputs, x: number, j: number): { readonly length: number; readonly caller: number; readonly restriction: number } {
  const s = stateOf(i).instances;
  const inst = s[position(x, s.length)]!;
  const slot = inst.slots[position(j, inst.slots.length)]!;
  return { length: slot.list.components.length, caller: slot.caller, restriction: slot.restriction };
}
/** Position p of effective slot j of instance x: its projected component and its immediate parent position (-1 at the root). */
export function inputsMember(i: BasisInputs, x: number, j: number, p: number): { readonly component: number; readonly parent: number } {
  const s = stateOf(i).instances;
  const inst = s[position(x, s.length)]!;
  const slot = inst.slots[position(j, inst.slots.length)]!;
  const at = position(p, slot.list.components.length);
  const parent = slot.caller < 0 ? -1 : slot.restriction < 0 ? at : slot.list.parents![at]!;
  return { component: slot.list.components[at]!, parent };
}
/** Distinct projected components, one per name. */
export function inputsComponents(i: BasisInputs): number { return stateOf(i).components.length; }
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
  const s = stateOf(i).components;
  const x = s[position(k, s.length)]!;
  return {
    name: x.name, source: copy(x.source), boundary: copy(x.boundary), cutoffs: x.cutoffs.map(([o, t, u]) => [o, t, u] as const),
    origin: { ...x.origin },
  };
}
/** The one projected component named by table entry e. */
export function inputsEntry(i: BasisInputs, e: number): number {
  const s = stateOf(i).entries;
  return s[position(e, s.length)]!;
}
