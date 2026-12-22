// The inputs of one successful run that a Basis projects: spec/alg2/14-basis.md.

import type { ColumnPrefix } from "../../request.ts";
import type { Value } from "../../value.ts";
import { sharedEntries, sharedEntryFields } from "../../shared.ts";
import type { DemandEntry } from "../../demands.ts";
import { openRun, type ProgramRun } from "./state.ts";

/** The inputs of one successful run that a Basis projects (docs/alg2/4-10-produce-basis.md). */
export interface BasisInputs {
  /** The demanded root parameter ordinals, strictly increasing, and the root's argument values. */
  readonly parameters: readonly number[];
  readonly args: readonly Value[];
  /** Root parameters examined and checked value dependencies visited. */
  readonly examined: number;
  /** Changed bindings at demanded calls, in call path then child slot order, and the changed bindings examined. */
  readonly restrictions: readonly {
    readonly path: readonly number[];
    readonly slot: number;
    readonly retained: readonly (readonly [parent: number, column: number, narrowed: boolean])[];
  }[];
  readonly changed: number;
  /** The table column of each distinct entry by number, and its strict DemandEntry. */
  readonly entries: number;
  readonly entry: (e: number) => { readonly column: number; readonly demand: DemandEntry };
  /** The name and owned prefix of each column. */
  readonly columns: readonly { readonly name: string; readonly prefix: ColumnPrefix }[];
  /** Each root slot's flattened column positions, in declaration order. */
  readonly slots: readonly (readonly number[])[];
}

// Only the producer borrows the original relation marks and the first demand of each
// ordinary entry. A run with a correction or discovery already keeps its own shared entry index.
export interface BasisCapture {
  relations: Uint8Array | null;
  readonly demands: DemandEntry[];
  /** A retained Replay: the level must be "replay" at its usual position. */
  readonly replay: boolean;
  /** A verification (docs/alg2/4-20-verify-replay.md): any original level, and the supply that replaces every route. */
  readonly verify: VerifySupply | null;
}

/**
 * The private evidence supply of one verification (docs/alg2/4-20-verify-replay.md): one frozen
 * route object per table column, set by the verifier's root hook after its checks on the very
 * snapshot that binding emitted, before any route is read. Only ../calls.ts creates one.
 */
export interface VerifySupply {
  objects: readonly object[] | null;
}

export function runBasisInputs(run: ProgramRun, capture: BasisCapture): BasisInputs {
  const r = openRun(run);
  const c = r.context;
  const marks = capture.relations;
  if (c === null || marks === null) throw new Error("a Basis requires a successful observed binding");
  const top = r.instances[0]!;
  let examined = 0;
  // Add the static value dependencies to the finished 4.1 marks. No second operand walk.
  for (let k = 0; k < top.instructions.length; k += 1) {
    if (top.instructions[k] === null) continue;
    const ins = top.state.instructions[k]!;
    for (const p of ins.parameters) {
      examined += 1;
      marks[p] = 1;
    }
  }
  const parameters: number[] = [];
  for (let i = 0; i < marks.length; i += 1) {
    examined += 1;
    if (marks[i] === 1) parameters.push(i);
  }
  const restrictions: BasisInputs["restrictions"][number][] = [];
  let changed = 0;
  // Declared records are in preorder: lexicographic call path order, a proper prefix first.
  for (let d = 1; d < c.declared.length; d += 1) {
    const rec = c.declared[d]!;
    for (let j = 0; j < rec.slots.length; j += 1) {
      const b = rec.slots[j]!;
      if (b.restriction < 0) continue;
      changed += 1;
      if (rec.executed < 0) continue;
      restrictions.push(Object.freeze({ path: rec.path, slot: j, retained: c.restrictions[b.restriction]!.retained }));
    }
  }
  const shared = r.shared;
  const entries = shared === null ? r.entries.length : sharedEntries(shared);
  const entry = (e: number) => {
    if (shared !== null) {
      const f = sharedEntryFields(shared, e);
      return { column: f.column, demand: f.demand };
    }
    return { column: r.entries[e]!.column, demand: capture.demands[e]! };
  };
  return Object.freeze({
    parameters: Object.freeze(parameters), args: top.arguments, examined, restrictions: Object.freeze(restrictions), changed,
    entries, entry, columns: c.columns, slots: Object.freeze(c.declared[0]!.slots.map((x) => x.columns)),
  });
}
