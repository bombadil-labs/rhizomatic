// Hand fixtures for slice 3.59 (docs/alg2/3-59-union.md), evidence 1: Pool of
// vectors/alg2/replay.md §42, its 1,024 runs and an independent hand model of every clips row and
// role link. Every program item is assembled here by the hand encoders of ./hand.ts and
// ./policy-fixture.ts from the notation that §42 prints, on top of §40's Alphabet fixture. The model
// merges the two masked sides by its own clip order (./alphabet-fixture.ts, Buffer.compare) and never
// calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - Pool declares west then east, both Set({data Bytes, id Text}), then clips =
//   ["union", ["west"], ["east"]] before §40's opened (now on clips.rows) and used. 403 octets.
// - Each side is §40's table masked by its own five bits and kept in typed order (e, a, b, c, d is
//   already the typed order). clips is the set union in that order: a clip on both sides appears
//   once with both roles, left before right. Its length is popcount(west | east).
// - (11,22): west = {e, a, c} (bits 0, 1, 3), east = {a, b, d} (bits 1, 2, 4). The merge compares
//   e/a (e first: contents empty < 00ff00), a/a (equal: one row, both roles), c/b (b first: ff00ff >
//   00ff00), c/d (c first: media aa < z) and appends the tail d with no comparison: 4 comparisons,
//   6 links, 5 rows e, a, b, c, d with roles (L0), (L1,R0), (R1), (L2), (R2). Stream:
//   03 03 05 | 01 00 00 | 02 00 01 01 00 | 01 01 01 | 01 00 02 | 01 01 02 (20 octets).
// - Component visits of those comparisons: e/a root + data = 2, a/a root + data + id = 3,
//   c/b root + data = 2, c/d root + data = 2; 9 in all.
// - clips at (w, e) equals §40's clips at mask w | e, so opened, used, the Answer and Candidates equal
//   §40 at w | e. For each bit b, w | e has it in 3 × 256 = 768 of the 1,024 pairs and both sides in
//   256: clips rows = 5 × 768 = 3,840 and links = 5 × (512 + 512) = 5,120. opened positions =
//   4 clips × 3 octets × 768 = 9,216.
// - (11,22) work: operand rows 3 + 3 (union) + 5 (expand) + 12 (project) = 23; occurrences 15 + 84 =
//   99 as in §40 at 31; shared result nodes 80 (opened); union nodes 4 type + 1 Set + 5 × 3 = 20.
// - Positions stream per run: |west|, |east|, |clips|, then per clips row its role count and
//   (ordinal, position) pairs. 3 + 5,120 × 2 + 3,840 octets = 3 × 1,024 + 10,240 + 3,840 = 17,152.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, clean, sha, tx } from "./hand.ts";
import { decl, opd, program, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { Value } from "../src/value.ts";
import {
  ALPHA_T, alphabetModel, CLIPS, CLIPS_T, clipOrder, clipsAt, clipsHex, expand, OCTETS_E, OUTPUTS, SITES_T, USED_E, type AlphabetModel, type Clip,
} from "./alphabet-fixture.ts";

export const union = (a: string, b: string) => ar(tx("union"), a, b);

// ---------------------------------------------------------------------------------------------
// Pool (§42)

export interface PoolOptions {
  /** The operation of clips; the original union by default. */
  readonly clips?: string;
  readonly params?: readonly string[];
  readonly after?: readonly string[];
  readonly outputs?: readonly string[];
}
export const POOL_PARAMS = [decl.param("west", "relation", CLIPS_T), decl.param("east", "relation", CLIPS_T)];
export const CLIPS_OP = union(opd("west"), opd("east"));
export function pool(o: PoolOptions = {}): string {
  return clean(program({
    params: o.params ?? POOL_PARAMS, imports: [],
    instructions: [
      decl.ins("clips", o.clips ?? CLIPS_OP),
      decl.ins("opened", expand(opd("clips", "rows"), OCTETS_E)),
      decl.ins("used", I_.project(opd("opened", "rows"), USED_E)),
      ...(o.after ?? []),
    ],
    outputs: o.outputs ?? OUTPUTS,
  }));
}
export const POOL = pool();
export const POOL_PIN = [403, "f943246dce3a0f6618463a14e59abaefb72ef8df88edc3da50f8ac6b0783556e"] as const;
export const POOL_FILE = readFileSync(new URL("../../vectors/alg2/pool.cbor", import.meta.url)).toString("hex");
export const REVERSED = pool({ clips: union(opd("east"), opd("west")) });
export const REVERSED_PIN = "5a14224e38530d6629886f683ebd7cffddeb96b0474e7544578bfddf913dbe87";
export const WEST_TWICE = pool({ clips: union(opd("west"), opd("west")) });

export { ALPHA_T, CLIPS, CLIPS_T, SITES_T, clipsAt, clipsHex };

// ---------------------------------------------------------------------------------------------
// The hand model of one pair

/** One clips row: the clip and its roles, left before right. */
export interface PoolRow { readonly clip: Clip; readonly roles: [ordinal: 0 | 1, position: number][] }
export interface PoolModel {
  readonly west: Clip[];
  readonly east: Clip[];
  readonly clips: PoolRow[];
  /** §40's model at west | east. */
  readonly alphabet: AlphabetModel;
  /** §42's position octets. */
  readonly positions: number[];
  /** Whole-row comparisons of the merge. */
  readonly comparisons: number;
}
/** By the model's own order: a merge of two sorted lists, written independently of the witness. */
export function poolModel(w: number, e: number, left: Clip[] = clipsAt(w), right: Clip[] = clipsAt(e)): PoolModel {
  const clips: PoolRow[] = [];
  let i = 0;
  let j = 0;
  let comparisons = 0;
  while (i < left.length && j < right.length) {
    comparisons += 1;
    const c = clipOrder(left[i]!, right[j]!);
    if (c < 0) clips.push({ clip: left[i]!, roles: [[0, i++]] });
    else if (c > 0) clips.push({ clip: right[j]!, roles: [[1, j++]] });
    else clips.push({ clip: left[i]!, roles: [[0, i++], [1, j++]] });
  }
  while (i < left.length) clips.push({ clip: left[i]!, roles: [[0, i++]] });
  while (j < right.length) clips.push({ clip: right[j]!, roles: [[1, j++]] });
  const positions = [left.length, right.length, clips.length];
  for (const r of clips) {
    positions.push(r.roles.length);
    for (const [o, p] of r.roles) positions.push(o, p);
  }
  return { west: left, east: right, clips, alphabet: alphabetModel(w | e, clips.map((r) => r.clip)), positions, comparisons };
}

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export interface PoolRun {
  readonly west?: number;
  readonly east?: number;
  readonly westClips?: readonly Clip[];
  readonly eastClips?: readonly Clip[];
  readonly program?: string;
  /** Leave out one argument (the Invocation still names both unless the program declares one). */
  readonly without?: "west" | "east";
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const sideOf = (o: PoolRun, side: "west" | "east"): Clip[] =>
  [...(side === "west" ? o.westClips ?? clipsAt(o.west ?? 11) : o.eastClips ?? clipsAt(o.east ?? 22))];
export const argsOf = (o: PoolRun = {}): [string, Value][] => {
  const out: [string, Value][] = [];
  for (const side of ["west", "east"] as const) if (o.without !== side) out.push([side, valueOf(clipsHex(sideOf(o, side)))]);
  return out;
};
/** Pool has no slots: a table that any route touch would fail. */
export function poolInputs(o: PoolRun = {}): RetainInputs {
  const program = o.program ?? POOL;
  return {
    selection: () => selectionOf(program, []),
    args: () => argsOf(o),
    answers: o.answers ?? ["alphabet"],
    candidates: o.candidates ?? ["sites"],
    table: () => [],
    assignments: [],
  };
}
export const poolRun = (o: PoolRun = {}): Retained => retain(poolInputs(o));

/** The root invocation by the hand root encoder: west, east, alphabet (output 0), sites (1), no slots. */
export const handInvocation = (o: PoolRun = {}) => handRoot({
  program: o.program ?? POOL, args: argsOf(o).map(([, v]) => v), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** The evaluation by hand: no revisions, the empty context, no requests and no authentications. */
export const handEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));

/** Offline verification: no roster, body or answer may be asked for. */
export function verifyPool(claim: Claim, o: PoolRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...poolInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}

export { SITES_T as POOL_SITES_T };
