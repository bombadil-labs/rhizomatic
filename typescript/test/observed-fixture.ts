// Hand fixtures for slice 4.1 (docs/alg2/4-1-observed-outputs.md): Twin of observation cases §9,
// the parents of §10, the filter pair of result bytes §1 and the hand model of static demand used
// to derive every expected designation outcome. Everything is assembled with the hand encoder of
// ./hand.ts and ./policy-fixture.ts; no witness code builds an expected value.

import assert from "node:assert/strict";
import { decodeValue, type Value } from "../src/value.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, OK_FIELD, OK_T, opd, program, standalone, X } from "./policy-fixture.ts";

export { ar, clean, hex, sha, tx, unhex };

export const value = (h: string): Value => {
  const d = decodeValue(unhex(h));
  assert.ok(d.ok, "a hand value decodes");
  return d.value;
};

// ---------------------------------------------------------------------------------------------
// §9 Twin: T of program bytes §1, two parameters, three instructions, six or seven outputs.

export const T = OK_T;
const WHERE = I_.where(opd("r"), OK_FIELD);
export const TWIN_PARAMS = [decl.param("r", "relation", T), decl.param("t", "relation", T)];
export const TWIN_INS = [decl.ins("f", WHERE), decl.ins("g", WHERE), decl.ins("h", I_.project(opd("f", "rows"), X.row))];
export const TWIN_OUTS = [
  decl.out("keep", T, opd("f", "rows")), decl.out("copy", T, opd("g", "rows")), decl.out("also", T, opd("f", "rows")),
  decl.out("input", T, opd("r")), decl.out("other", T, opd("t")), decl.out("pass", T, opd("h", "rows")),
];
export const TWIN = clean(program({ params: TWIN_PARAMS, instructions: TWIN_INS, outputs: TWIN_OUTS }));
/** The seventh label: r exposed again. */
export const TWIN7 = clean(program({ params: TWIN_PARAMS, instructions: TWIN_INS, outputs: [...TWIN_OUTS, decl.out("direct", T, opd("r"))] }));
export const TWIN_LABELS = ["keep", "copy", "also", "input", "other", "pass"] as const;
export const TWIN7_LABELS = [...TWIN_LABELS, "direct"] as const;

/** One row with ok = true, and the empty relation, of type T. */
export const ONE_ROW = standalone(T, ar(ar("f5")));
export const NO_ROWS = standalone(T, ar());
export const FALSE_ROW = standalone(T, ar(ar("f4")));

/**
 * The hand model of 09 §5 and 10 §1 for Twin: each label's operand, each instruction's operands,
 * marks from the answers only, and whether a candidate's operand is marked.
 */
export const TWIN_OPERAND: Record<string, string> = { keep: "f", copy: "g", also: "f", input: "r", other: "t", pass: "h", direct: "r" };
export const TWIN_FEEDS: Record<string, readonly string[]> = { f: ["r"], g: ["r"], h: ["f"] };
export function twinMarks(answers: readonly string[]): Set<string> {
  const marked = new Set<string>();
  const visit = (x: string) => {
    if (marked.has(x)) return;
    marked.add(x);
    for (const y of TWIN_FEEDS[x] ?? []) visit(y);
  };
  for (const a of answers) visit(TWIN_OPERAND[a]!);
  return marked;
}
/** Instructions, in declaration order, a set of marks runs. */
export const twinInstructions = (marks: ReadonlySet<string>) => ["f", "g", "h"].filter((k) => marks.has(k));

/** Every assignment of answer (a), candidate (c) or neither (-) to the labels, in base-3 order. */
export function assignments(labels: readonly string[]): { answers: string[]; candidates: string[] }[] {
  const out: { answers: string[]; candidates: string[] }[] = [];
  const n = labels.length;
  for (let code = 0; code < 3 ** n; code += 1) {
    const answers: string[] = [];
    const candidates: string[] = [];
    let c = code;
    for (let i = 0; i < n; i += 1) {
      const d = c % 3;
      c = Math.floor(c / 3);
      if (d === 1) answers.push(labels[i]!);
      if (d === 2) candidates.push(labels[i]!);
    }
    out.push({ answers, candidates });
  }
  return out;
}
