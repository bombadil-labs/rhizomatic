// The resolution of a root pin and its imports: spec/alg2/11-program-bytes.md §6 and 09-programs.md §4.

import { isUint8Array } from "node:util/types";
import { sha256 } from "../../assertion.ts";
import { compareBytes, ExecutionLimit, framed, itemEnd, Work } from "../../restricted.ts";
import { ProgramWork } from "../program-work.ts";
import { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./limits.ts";
import {
  type Body, constructGraph, constructPlan, type ResolveProgramResult, type Site,
} from "./state.ts";
import {
  at, checkTree, decodeTree, DOMAIN, Fault, GENERATION, type ImportHook, isName, isPin, prefixed,
  PROFILE, ROOT,
} from "./check.ts";
import { arrayLength } from "./binding.ts";

// ---------------------------------------------------------------------------------------------
// Resolving a root pin against a supplied table (11 §6, 09 §4 phases 1 and 2)

/** One reached pin: no resolution, or the single matching item, framed once and decoded once. */
interface Resolved {
  readonly pin: Uint8Array;
  readonly status: "missing" | "nonunique" | "mismatched" | "matching";
  readonly bytes: Uint8Array | null;
  /** Decoded after framing in the first pass. */
  tree: ReturnType<typeof decodeTree> | null;
  /** The child interface octets, extracted once on the first edge that compares it, or null when it has none. */
  iface: readonly Uint8Array[] | null | undefined;
  /** The checked body index, or -1 before its first structural visit. */
  body: number;
  active: boolean;
}

class EncodingFault {}

/** Own entries of a host array, each read once. A hole or inherited entry throws TypeError. */
function hostArray(array: unknown, what: string): { readonly n: number; readonly get: (i: number) => unknown } {
  if (!Array.isArray(array)) throw new TypeError(`${what} must be an array`);
  const n = arrayLength(array);
  return {
    n,
    get(i: number) {
      if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
      return array[i];
    },
  };
}

/**
 * Resolve a root pin against a supplied table, then check the closure. `lookup` is called once
 * per reached pin, on a fresh copy of the pin, and returns the candidate views for that pin. Only
 * tests supply `pinOf` for a symbolic experiment: it replaces SHA-256 when matching candidates,
 * and such a resolution never returns a graph.
 */
function resolve(
  rootPin: unknown,
  lookup: unknown,
  meter: unknown,
  limits: ProgramLimits,
  pinOf: ((bytes: Uint8Array) => Uint8Array) | null,
): ResolveProgramResult | { readonly ok: true; readonly graph: null } {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  if (!isUint8Array(rootPin) || Reflect.get(Uint8Array.prototype, "length", rootPin) !== 32) throw new TypeError("the root pin is a 32-octet Uint8Array");
  if (typeof lookup !== "function") throw new TypeError("the table is a lookup function");
  // Snapshot the root pin before any callback.
  const root = new Uint8Array(new Uint8Array(Reflect.get(Uint8Array.prototype, "buffer", rootPin), Reflect.get(Uint8Array.prototype, "byteOffset", rootPin), 32));
  ProgramWork.resolution(meter);
  const work = ProgramWork.budget(meter);
  const table = new Map<string, Resolved>();
  let views = 0;
  let supplied = 0;
  let framedItems = 0;
  const key = (pin: Uint8Array) => Buffer.from(pin.buffer, pin.byteOffset, 32).toString("latin1");

  /** One lookup per distinct pin, missing ones included. Counts before entries, extents before copies. */
  const fetch = (pin: Uint8Array): Resolved => {
    const k = key(pin);
    const known = table.get(k);
    if (known !== undefined) return known;
    if (table.size >= limits.lookups) throw new ExecutionLimit(`a resolution exceeds ${limits.lookups} pin lookups`);
    ProgramWork.lookup(meter);
    const answer: unknown = Reflect.apply(lookup as (pin: Uint8Array) => unknown, undefined, [pin.slice()]);
    const entries = hostArray(answer, "a lookup answer");
    if (entries.n > limits.views - views) throw new ExecutionLimit(`a resolution exceeds ${limits.views} candidate views`);
    views += entries.n;
    const copies: Uint8Array[] = [];
    for (let i = 0; i < entries.n; i += 1) {
      const view = entries.get(i);
      if (!isUint8Array(view)) throw new TypeError("a candidate is a Uint8Array");
      const length: number = Reflect.get(Uint8Array.prototype, "length", view);
      if (length > limits.supplied - supplied) throw new ExecutionLimit(`a resolution exceeds ${limits.supplied} supplied octets`);
      supplied += length;
      const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", view);
      const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", view);
      copies.push(new Uint8Array(new Uint8Array(buffer, offset, length)));
      Work.copy(work, length);
      ProgramWork.view(meter, length);
    }
    // Collapse equal copies; any unequal pair leaves the pin nonunique. Never pick a winner.
    let status: Resolved["status"] = copies.length === 0 ? "missing" : "matching";
    for (let i = 1; i < copies.length && status === "matching"; i += 1) {
      const a = copies[0]!;
      const b = copies[i]!;
      if (a.length !== b.length || compareBytes(a, b, work) !== 0) status = "nonunique";
    }
    if (status === "matching") {
      const bytes = copies[0]!;
      let digest: Uint8Array;
      if (pinOf === null) {
        Work.hash(work, bytes.length);
        digest = sha256(bytes);
      } else {
        digest = pinOf(bytes.slice());
      }
      if (digest.length !== 32 || compareBytes(digest, pin, work) !== 0) status = "mismatched";
    }
    const entry: Resolved = {
      pin, status, bytes: status === "matching" ? copies[0]! : null,
      tree: null, iface: undefined, body: -1, active: false,
    };
    table.set(k, entry);
    return entry;
  };

  // Pass 1: frame every uniquely matching reachable item, finding imports structurally, then
  // judge each profile. Descend only through supported prefixes, each pin once, in import order.
  let profileSite: Site | null = null;
  const visited = new Set<string>();
  const trail: number[] = [];
  const visit = (pin: Uint8Array): void => {
    const entry = fetch(pin);
    if (entry.status !== "matching") return;
    const bytes = entry.bytes!;
    if (bytes.length > limits.octets) throw new ExecutionLimit(`a program exceeds ${limits.octets} octets`);
    const before = Work.itemCount(work);
    const ok = framed(bytes, work);
    const items = Work.itemCount(work) - before;
    if (!ok) throw new EncodingFault();
    if (items > limits.items) throw new ExecutionLimit(`a program exceeds ${limits.items} framed items`);
    if (items > limits.framed - framedItems) throw new ExecutionLimit(`a resolution exceeds ${limits.framed} framed items`);
    framedItems += items;
    ProgramWork.framedBody(meter);
    const tree = decodeTree(bytes);
    ProgramWork.syntax(meter, tree.items);
    const top = tree.root;
    if (!Array.isArray(top) || top.length === 0 || top[0] !== DOMAIN) throw new EncodingFault();
    entry.tree = tree;
    if (top.length < 3 || top[1] !== GENERATION || top[2] !== PROFILE) {
      if (profileSite === null) profileSite = Object.freeze(trail.map((i) => Object.freeze(["imports", i] as const)));
      return;
    }
    const section: unknown = top[5];
    if (!Array.isArray(section)) return;
    for (let i = 0; i < section.length; i += 1) {
      const e: unknown = section[i];
      // Only the second item of an entry array can supply a pin, whatever the rest of the entry.
      if (!Array.isArray(e) || e.length < 2 || !isPin(e[1])) continue;
      const k = key(e[1]);
      if (visited.has(k)) continue;
      visited.add(k);
      trail.push(i);
      visit(e[1].slice());
      trail.pop();
    }
  };
  try {
    visited.add(key(root));
    visit(root);
  } catch (error) {
    if (error instanceof EncodingFault) {
      ProgramWork.resolutionRefusal(meter);
      return { ok: false, reason: "invalid-encoding" };
    }
    throw error;
  }
  if (profileSite !== null) {
    ProgramWork.resolutionRefusal(meter);
    return { ok: false, reason: "unsupported", site: profileSite };
  }

  // Pass 2: structure in declaration order, each body once at its first visit, each edge compared.
  // A body takes its position when first visited, so the root is 0.
  const bodies: (Body | null)[] = [];
  const checkBody = (entry: Resolved): void => {
    entry.active = true;
    entry.body = bodies.length;
    bodies.push(null);
    const tree = entry.tree!;
    const resolvedChildren: Resolved[] = [];
    const hook: ImportHook = {
      resolve(k, decl) {
        const child = fetch(decl.pin);
        ProgramWork.importEdge(meter);
        if (child.status !== "matching") throw new Fault(at("imports", k));
        const actual = childInterface(child, work);
        if (actual === null) throw new Fault(at("imports", k));
        const parentBytes = entry.bytes!;
        for (let s = 0; s < 3; s += 1) {
          const [a, b] = decl.iface.spans[s]!;
          const x = actual[s]!;
          // Lengths before octets.
          if (b - a !== x.length || compareBytes(parentBytes.subarray(a, b), x, work) !== 0) throw new Fault(at("imports", k));
        }
        resolvedChildren.push(child);
        return resolvedChildren.length - 1;
      },
      descend(k, target) {
        const child = resolvedChildren[target]!;
        // An import naming a program on the active path closes a cycle there.
        if (child.active) throw new Fault(at("imports", k));
        // A body checked earlier is not checked again, nor its subgraph expanded.
        if (child.body >= 0) return;
        try {
          checkBody(child);
        } catch (error) {
          if (error instanceof Fault) throw new Fault(prefixed("imports", k, error.site));
          throw error;
        }
      },
    };
    ProgramWork.bodyChecked(meter);
    const { state, targets } = checkTree(tree.root as unknown[], entry.bytes!, tree.spans, entry.pin, meter, limits, hook);
    entry.active = false;
    const plan = constructPlan(state);
    bodies[entry.body] = { plan, state, targets: Object.freeze(targets.map((t) => resolvedChildren[t]!.body)) };
  };
  try {
    const top = fetch(root);
    if (top.status !== "matching") throw new Fault(ROOT);
    checkBody(top);
  } catch (error) {
    if (error instanceof Fault) {
      ProgramWork.resolutionRefusal(meter);
      return { ok: false, reason: "invalid-program", site: error.site };
    }
    throw error;
  }
  if (pinOf !== null) return { ok: true, graph: null };
  const sealedBodies = bodies.map((b) => Object.freeze(b!));
  ProgramWork.resolved(meter, sealedBodies.length);
  return { ok: true, graph: constructGraph(Object.freeze({ bodies: Object.freeze(sealedBodies) })) };
}

/**
 * The actual interface of a child, extracted once per body: its parameter and slot sections and
 * the [name, type] of each output, or null when a section is not an array or an entry lacks the
 * exact form of 11 §1. Resolve names only after the interface matches.
 */
function childInterface(entry: Resolved, work: Work): readonly Uint8Array[] | null {
  if (entry.iface !== undefined) return entry.iface;
  const { root, spans } = entry.tree!;
  const bytes = entry.bytes!;
  const top = root as unknown[];
  const none = (): null => {
    entry.iface = null;
    return null;
  };
  if (top.length < 8) return none();
  const [ps, ss, os] = [top[3], top[4], top[7]];
  if (!Array.isArray(ps) || !Array.isArray(ss) || !Array.isArray(os)) return none();
  for (const e of ps) if (!Array.isArray(e) || e.length !== 3) return none();
  for (const e of ss) if (!Array.isArray(e) || e.length !== 2) return none();
  for (const e of os) {
    if (!Array.isArray(e) || e.length !== 3) return none();
    const operand: unknown = e[2];
    if (!Array.isArray(operand) || (operand.length !== 1 && operand.length !== 2) || !operand.every(isName)) return none();
  }
  const section = (x: object) => {
    const [a, b] = spans.get(x)!;
    return bytes.subarray(a, b);
  };
  // Each port is [name, type]: a two-item array header and the first two items of the output.
  const parts: Uint8Array[] = [];
  let length = 0;
  const head = arrayHead(os.length);
  parts.push(head);
  length += head.length;
  for (const e of os) {
    const [a] = spans.get(e as object)!;
    const first = a + 1; // a three-item array has a one-octet header
    const end = itemEnd(bytes, itemEnd(bytes, first)!)!;
    parts.push(Uint8Array.of(0x82), bytes.subarray(first, end));
    length += 1 + end - first;
  }
  const ports = new Uint8Array(length);
  let o = 0;
  for (const p of parts) {
    ports.set(p, o);
    o += p.length;
  }
  Work.copy(work, length);
  entry.iface = Object.freeze([section(ps), section(ss), ports]);
  return entry.iface;
}

/** The canonical head of a definite array of n items (02 §1). */
function arrayHead(n: number): Uint8Array {
  if (n < 24) return Uint8Array.of(0x80 | n);
  if (n < 0x100) return Uint8Array.of(0x98, n);
  if (n < 0x10000) return Uint8Array.of(0x99, n >> 8, n & 0xff);
  return Uint8Array.of(0x9a, n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
}

export function resolveProgramWith(rootPin: unknown, lookup: unknown, meter: unknown, limits: ProgramLimits): ResolveProgramResult {
  const r = resolve(rootPin, lookup, meter, limits, null);
  if (r.ok && r.graph === null) throw new Error("a nonsymbolic resolution returns its graph");
  return r as ResolveProgramResult;
}

/**
 * A resolution experiment of the tests only: `pinOf` stands in for SHA-256 when matching, so
 * symbolic pins can form an import cycle. It returns the outcome and never a graph.
 */
export function resolveSymbolic(
  rootPin: unknown,
  lookup: unknown,
  pinOf: (bytes: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): { readonly ok: true } | { readonly ok: false; readonly reason: "invalid-encoding" } | { readonly ok: false; readonly reason: "unsupported" | "invalid-program"; readonly site: Site } {
  if (typeof pinOf !== "function") throw new TypeError("a symbolic resolution needs a pin function");
  const r = resolve(rootPin, lookup, meter, PROGRAM_LIMITS, pinOf);
  return r.ok ? { ok: true } : r;
}
