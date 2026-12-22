// The two controlled inputs of slice 4.33 (docs/alg2/4-33-symbolic-refusals.md), local to one run
// inside the child of ./symbolic.test.ts. ./symbolic-encounters.ts and ./symbolic-standing.ts
// forward the two redirected imports here. Nothing in this module or in those two decides an
// outcome: the real comparison and the real standing algorithm do.

import assert from "node:assert/strict";
import { PAIR, REF, type Case } from "./symbolic-fixture.ts";

export interface Group { readonly target: string; readonly pairs: readonly (readonly [source: string, disposition: string | null])[] }
export interface StandingRecord { readonly groups: Group[]; extras: number; outcome: string | null }
/** The decided groups at Withdraw: n suppresses b, and nothing corrects a or n. */
const ORIGINAL: Readonly<Record<string, Group["pairs"]>> = { [REF.b]: [[REF.n, "suppress"]], [REF.a]: [], [REF.n]: [] };

/** One run's substitutions and what crossed each boundary. */
export class Experiment {
  /** Null for each body's own address. Otherwise files one body at the other's address. */
  readonly label: ((ref: Uint8Array) => Uint8Array) | null;
  readonly extra: boolean;
  comparisons = 0;
  /** The addresses actually returned to the continuing comparison, in encounter order. */
  readonly addresses: string[] = [];
  /** The actual Ref of every body reaching the continuing comparison, with its real decision. */
  readonly encounters: { readonly ref: string; readonly bytes: Uint8Array; readonly seen: string }[] = [];
  readonly standings: StandingRecord[] = [];

  constructor(c: Pick<Case, "comparison" | "extra">) {
    this.extra = c.extra;
    if (c.comparison === "own") this.label = null;
    else {
      const [filed, address] = PAIR[c.comparison];
      this.label = (ref) => (hexOf(ref) === REF[filed] ? new Uint8Array(Buffer.from(REF[address], "hex")) : ref);
    }
  }

  /** Check the original group, then add b → n as a dispute at n alone. */
  group<P extends { readonly source: Uint8Array; readonly disposition: string | null }>(target: Uint8Array, original: readonly P[] | null): readonly (P | Dispute)[] | null {
    const at = hexOf(target);
    const s = this.standings.at(-1)!;
    assert.ok(original !== null, "a complete correction supplies every group");
    const pairs = original.map((p) => [hexOf(p.source), p.disposition] as const);
    s.groups.push({ target: at, pairs });
    assert.deepEqual(pairs, ORIGINAL[at], "standing: the original decided group");
    if (!this.extra || at !== REF.n) return original;
    s.extras += 1;
    return [...original, { source: new Uint8Array(Buffer.from(REF.b, "hex")), disposition: "dispute" }];
  }
}
interface Dispute { readonly source: Uint8Array; readonly disposition: "dispute" }

export const hexOf = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

let current: Experiment | null = null;
/** The experiment of the run in progress. Neither substitution works outside one. */
export function armed(): Experiment {
  if (current === null) throw new Error("a substitution was used outside an experiment");
  return current;
}
/** One synchronous run under its own substitutions, dropped however it ends. */
export function during<R>(e: Experiment, run: () => R): R {
  if (current !== null) throw new Error("one experiment at a time");
  current = e;
  try {
    return run();
  } finally {
    current = null;
  }
}
