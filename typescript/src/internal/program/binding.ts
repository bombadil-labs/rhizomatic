// Caller run inputs, assignments, restrictions and hooks: spec/alg2/09-programs.md §§3–5.

import { isUint8Array } from "node:util/types";
import {
  type ColumnPrefix, makePrefix, PrefixBudget, prefixOctets, type RequestWork,
} from "../../request.ts";
import { ExecutionLimit, Work } from "../../restricted.ts";
import type { Value } from "../../value.ts";
import { distinctNames } from "../acquire.ts";
import { DemandsWork } from "../demands.ts";
import { SequenceWork } from "../sequence-work.ts";
import { ProgramWork } from "../program-work.ts";
import type { ProgramLimits } from "./limits.ts";

export function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

/** Own entries of a host array, each read once. A hole or inherited entry throws TypeError. */
export function* ownEntries(array: unknown, limit: number, what: string): Generator<unknown> {
  if (!Array.isArray(array)) throw new TypeError(`${what} must be an array`);
  const n = arrayLength(array);
  if (n > limit) throw new ExecutionLimit(`${what} exceeds ${limit} entries`);
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
    yield array[i];
  }
}

/** A union: a nonempty array of zero-based table positions or further unions. [i] is a singleton. */
export type Union = readonly (number | Union)[];
/** One named root assignment: a root slot name and its ordered union. */
export type Assignment = readonly [slot: string, union: Union];

/** The root binding of one run: the old shorthand of one flattened slot, or a table and named assignments. */
export type Binding =
  | { readonly kind: "columns"; readonly columns: unknown }
  | { readonly kind: "table"; readonly table: unknown; readonly assignments: unknown }
  | {
    readonly kind: "context";
    readonly table: unknown;
    readonly assignments: unknown;
    readonly restrictions: unknown;
    readonly decide: unknown;
    readonly observe: { readonly candidates: unknown; readonly level: unknown } | null;
    readonly root?: RootHook;
  };

/** The requested level of an authorized root (13 §1). */
export type RootLevel = "answer" | "candidates" | "basis" | "replay";

export interface BoundRoot {
  /** An independent copy of the root pin. */
  readonly pin: Uint8Array;
  /** One checked argument per root parameter, in parameter order. */
  readonly args: readonly Value[];
  /** The selected and designated root output ordinals, each strictly increasing. */
  readonly outputs: readonly number[];
  readonly candidates: readonly number[];
  readonly level: RootLevel;
  readonly at: bigint | null;
  /** The owned metadata of every table column; positions below index it. */
  readonly columns: readonly { readonly name: string; readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array }; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions, in declaration order. */
  readonly slots: readonly (readonly number[])[];
  readonly changed: readonly {
    readonly path: readonly number[];
    readonly slot: number;
    readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  }[];
}

/** The root entry's additions to one execution decision and the point where it stops. */
export interface RootHook {
  readonly batch: boolean;
  /** The selected publications in path order: exact bigint ordinals and lowercase hex Refs, deeply frozen. */
  readonly publications: readonly { readonly path: readonly bigint[]; readonly ref: string }[];
  readonly emit: (bound: BoundRoot) => unknown;
}

export interface CallHook {
  readonly enter: (caller: number, instruction: number, child: number, path: readonly number[], args: readonly Value[]) => void;
}

/** A context run's clock: null for history, a bigint effective time for validity, or explicitly missing. */
export type Clock = bigint | null | "missing";

/** A retained member: [i] keeps immediate parent position i; [i, j] narrows it to table column j. */
export type Retained = readonly [parent: number] | readonly [parent: number, column: number];

export type Restriction =
  | readonly [path: readonly number[], slot: number, retained: readonly Retained[]]
  | readonly [path: readonly number[], slot: number, retained: readonly Retained[], override: bigint | null];

export type Decision =
  | {
    readonly kind: "execution"; readonly path: readonly number[]; readonly pin: string; readonly selection: readonly string[];
    readonly level?: RootLevel; readonly candidates?: readonly string[];
    readonly batch?: boolean; readonly publications?: readonly { readonly path: readonly bigint[]; readonly ref: string }[];
    readonly recordCalls?: boolean;
  }
  | {
    readonly kind: "slot"; readonly path: readonly number[]; readonly ordinal: number;
    readonly columns: readonly number[]; readonly parents: readonly number[] | null;
  }
  | { readonly kind: "argument"; readonly path: readonly number[]; readonly ordinal: number }
  | {
    readonly kind: "key" | "probe"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  }
  | {
    readonly kind: "correction"; readonly path: readonly number[]; readonly ordinal: number;
    /** S, H and P in that order, all three even when they coincide: each local slot and its effective columns. */
    readonly slots: readonly { readonly slot: number; readonly columns: readonly number[] }[];
  }
  | {
    readonly kind: "discovery"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  }
  | {
    /** Separate from "discovery" so a policy granting whole discovery alone does not grant whole-and-parts disclosure. */
    readonly kind: "parts"; readonly path: readonly number[]; readonly ordinal: number;
    readonly slot: number; readonly columns: readonly number[];
  };

/** Any of the four requested levels of an authorized root (13 §1); anything else throws TypeError. */
export function rootLevel(level: unknown): RootLevel {
  if (level === "answer" || level === "candidates" || level === "basis" || level === "replay") return level;
  throw new TypeError("a level is \"answer\", \"candidates\", \"basis\" or \"replay\"");
}

export function basisLevel(level: unknown): RootLevel {
  if (level === "basis" || level === "replay") return level;
  throw new TypeError("a Basis is produced for a \"basis\" or \"replay\" request");
}

export function replayLevel(level: unknown): RootLevel {
  if (level === "replay") return level;
  throw new TypeError("a Replay is retained for a \"replay\" request only");
}

export interface Assigned {
  readonly name: string;
  readonly invalid: boolean;
  readonly columns: readonly number[];
}

export function snapshotAssignments(assignments: unknown, width: number, meter: ProgramWork, limits: ProgramLimits): Assigned[] {
  if (!Array.isArray(assignments)) throw new TypeError("the assignments must be an array");
  const n = arrayLength(assignments);
  if (n > limits.assignments) throw new ExecutionLimit(`a run exceeds ${limits.assignments} root assignments`);
  let members = 0;
  const out: Assigned[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(assignments, i)) throw new TypeError("the assignments have a missing entry");
    const entry: unknown = assignments[i];
    ProgramWork.assignment(meter);
    if (!Array.isArray(entry) || arrayLength(entry) !== 2) throw new TypeError("an assignment is a [slot, union] pair");
    if (!Object.hasOwn(entry, 0)) throw new TypeError("an assignment is missing its slot name");
    const name: unknown = entry[0];
    if (!Object.hasOwn(entry, 1)) throw new TypeError("an assignment is missing its union");
    const union: unknown = entry[1];
    if (typeof name !== "string") throw new TypeError("an assignment names its slot by Text");
    if (!Array.isArray(union)) throw new TypeError("a union is an array");
    let invalid = false;
    const seen = new Set<number>();
    const flat: number[] = [];
    const active = new Set<object>();
    const walk = (array: readonly unknown[], level: number): void => {
      if (level > limits.depth) throw new ExecutionLimit(`a union exceeds ${limits.depth} levels`);
      const length = arrayLength(array);
      if (length > limits.members - members) throw new ExecutionLimit(`a run exceeds ${limits.members} union members`);
      members += length;
      ProgramWork.members(meter, length);
      if (length === 0) invalid = true;
      active.add(array);
      for (let j = 0; j < length; j += 1) {
        if (!Object.hasOwn(array, j)) throw new TypeError("a union has a missing entry");
        const x: unknown = array[j];
        if (Array.isArray(x)) {
          // A back edge closes an active cycle: no descent. A completed subtree can recur.
          if (active.has(x)) invalid = true;
          else walk(x, level + 1);
        } else if (typeof x === "number" && Number.isSafeInteger(x)) {
          const c = x === 0 ? 0 : x;
          if (c < 0 || c >= width) invalid = true;
          else if (!seen.has(c)) {
            seen.add(c);
            flat.push(c);
          }
        } else {
          throw new TypeError("a union member is a safe integer position or a union");
        }
      }
      active.delete(array);
    };
    walk(union, 1);
    ProgramWork.flattened(meter, flat.length);
    out.push({ name, invalid, columns: Object.freeze(flat) });
  }
  return out;
}

/** A column's trust pair, owned copies. */
interface Trust {
  readonly authority: Uint8Array;
  readonly choice: Uint8Array;
}

/** One column of a context table, its metadata read once and owned before binding. */
export interface ContextColumn {
  readonly name: string;
  readonly generation: number;
  readonly profile: string;
  readonly trust: Trust;
  readonly prefix: ColumnPrefix;
}

export interface Restricted {
  readonly index: number;
  readonly path: readonly number[];
  readonly slot: number;
  /** [i, j, true] narrows parent position i to table column j; [i, 0, false] keeps i. */
  readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  readonly override: boolean;
}

/** A safe integer position read from the host; negative zero is 0. Anything else throws TypeError. */
function safePosition(x: unknown, what: string): number {
  if (typeof x !== "number" || !Number.isSafeInteger(x)) throw new TypeError(`${what} must be a safe integer`);
  return x === 0 ? 0 : x;
}

/** The own entries of a host array of a known, already bounded length, each read once. */
function ownList(array: readonly unknown[], n: number, what: string): unknown[] {
  const out: unknown[] = [];
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
    out.push(array[i]);
  }
  return out;
}

export function snapshotRestrictions(input: unknown, meter: ProgramWork, limits: ProgramLimits): Restricted[] {
  if (!Array.isArray(input)) throw new TypeError("the restrictions must be an array");
  const n = arrayLength(input);
  if (n > limits.restrictions) throw new ExecutionLimit(`a run exceeds ${limits.restrictions} restrictions`);
  let ordinals = 0;
  let members = 0;
  const out: Restricted[] = [];
  for (let r = 0; r < n; r += 1) {
    if (!Object.hasOwn(input, r)) throw new TypeError("the restrictions have a missing entry");
    const entry: unknown = input[r];
    ProgramWork.restriction(meter);
    if (!Array.isArray(entry)) throw new TypeError("a restriction is a [path, slot, retained] array");
    const length = arrayLength(entry);
    if (length !== 3 && length !== 4) throw new TypeError("a restriction has three items and an optional override");
    const [path, slot, retained, override] = ownList(entry, length, "a restriction");
    if (!Array.isArray(path)) throw new TypeError("a restriction path is an array of call ordinals");
    const p = arrayLength(path);
    if (p > limits.pathOrdinals - ordinals) throw new ExecutionLimit(`a run exceeds ${limits.pathOrdinals} path ordinals`);
    ordinals += p;
    ProgramWork.pathOrdinals(meter, p);
    const steps = ownList(path, p, "a restriction path").map((k) => safePosition(k, "a call ordinal"));
    const child = safePosition(slot, "a slot ordinal");
    if (!Array.isArray(retained)) throw new TypeError("a retained list is an array");
    const m = arrayLength(retained);
    if (m > limits.retained - members) throw new ExecutionLimit(`a run exceeds ${limits.retained} retained members`);
    members += m;
    ProgramWork.retainedMembers(meter, m);
    const kept = ownList(retained, m, "a retained list").map((x) => {
      if (!Array.isArray(x)) throw new TypeError("a retained member is [i] or [i, j]");
      const w = arrayLength(x);
      if (w !== 1 && w !== 2) throw new TypeError("a retained member is [i] or [i, j]");
      const items = ownList(x, w, "a retained member");
      const i = safePosition(items[0], "a parent position");
      const j = w === 2 ? safePosition(items[1], "a table position") : 0;
      return Object.freeze([i, j, w === 2] as const);
    });
    if (length === 4 && override !== null && typeof override !== "bigint") throw new TypeError("an override is null or a bigint Time");
    out.push(Object.freeze({ index: r, path: Object.freeze(steps), slot: child, retained: Object.freeze(kept), override: length === 4 }));
  }
  return out;
}

const isWellFormed = String.prototype.isWellFormed;

export function snapshotContextColumns(
  columns: readonly unknown[], width: number, clock: bigint | null, meter: ProgramWork, limits: ProgramLimits, requests: RequestWork,
): { readonly columns: readonly ContextColumn[]; readonly objects: readonly object[] } {
  const sw = DemandsWork.sequenceMeter(ProgramWork.demandMeter(meter));
  const work = ProgramWork.budget(meter);
  const budget = new PrefixBudget();
  let trust = 0;
  // The choice getter may overwrite or resize the authority view. Own each field immediately.
  const trustBytes = (x: unknown, field: "authority" | "choice"): Uint8Array => {
    if (!isUint8Array(x)) throw new TypeError(`a trust ${field} is a Uint8Array`);
    const n: number = Reflect.get(Uint8Array.prototype, "length", x);
    if (n === 0) throw new TypeError(`a trust ${field} is nonempty`);
    // Even the shortest choice needs one more octet.
    if (n + (field === "authority" ? 1 : 0) > limits.trustOctets - trust) {
      throw new ExecutionLimit(`a table exceeds ${limits.trustOctets} trust octets`);
    }
    trust += n;
    ProgramWork.trustOctets(meter, n);
    Work.copy(work, n);
    const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
    const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
    return new Uint8Array(new Uint8Array(buffer, offset, n));
  };
  const out: ContextColumn[] = [];
  const objects: object[] = [];
  for (let j = 0; j < width; j += 1) {
    if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
    const raw: unknown = columns[j];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each column must be an object");
    const column = raw as Record<string, unknown>;
    const name: unknown = column.name;
    if (typeof name !== "string" || !isWellFormed.call(name)) throw new TypeError("a column name must be well-formed Text");
    const generation: unknown = column.generation;
    if (typeof generation !== "number" || !Number.isSafeInteger(generation)) throw new TypeError("a column generation is a safe integer");
    const profile: unknown = column.profile;
    if (typeof profile !== "string") throw new TypeError("a column profile is Text");
    const pair: unknown = column.trust;
    if (typeof pair !== "object" || pair === null) throw new TypeError("a column trust is an object with authority and choice");
    const fields = pair as Record<string, unknown>;
    const authority = trustBytes(fields.authority, "authority");
    const choice = trustBytes(fields.choice, "choice");
    const owned = Object.freeze({ authority, choice });
    const cutoffsBefore = budget.cutoffs;
    const prefix = makePrefix(column, clock, budget, requests);
    SequenceWork.column(sw, budget.cutoffs - cutoffsBefore, prefixOctets(prefix));
    out.push(Object.freeze({ name, generation, profile, trust: owned, prefix }));
    objects.push(raw);
  }
  distinctNames(out.map((x) => x.name));
  return { columns: Object.freeze(out), objects: Object.freeze(objects) };
}
