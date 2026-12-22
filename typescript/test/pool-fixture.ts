import { readFileSync } from "node:fs";
import { ar, clean, sha, tx } from "./hand.ts";
import { decl, opd, program, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import type { Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { Value } from "../src/value.ts";
import {
  ALPHA_T, alphabetModel, CLIPS, CLIPS_T, clipOrder, clipsAt, clipsHex, expand, OCTETS_E, OUTPUTS, SITES_T, USED_E, type AlphabetModel, type Clip,
} from "./alphabet-fixture.ts";
import { verifyAlone } from "./reproduce-fixture.ts";

export const union = (a: string, b: string) => ar(tx("union"), a, b);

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
  return verifyAlone(claim, r);
}

export { SITES_T as POOL_SITES_T };
