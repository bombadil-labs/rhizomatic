// Hand fixtures for slice 4.11 (docs/alg2/4-11-basis-inputs.md): the programs of the Basis cases
// resolved into graphs, the claims of vectors/alg2/basis.md §§13–16 assembled by the hand encoder of
// ./basis-fixture.ts, and a one-line verdict. Every expected decision in the tests is derived from
// the text of the cases before the witness runs; nothing here derives an expectation from it.

import assert from "node:assert/strict";
import { decodeBasis, type BasisItem } from "../src/basis.ts";
import { checkBasisInputs, InputsWork, type CheckInputs } from "../src/inputs.ts";
import { checkInputsWith, loweredInputs } from "../src/internal/inputs.ts";
import type { ProgramGraph, Restriction } from "../src/program.ts";
import { basisHex, type BasisSpec, pair } from "./basis-fixture.ts";
import { ar, hex, sha, tx, unhex } from "./hand.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";
import { BOTH_ROWS, R_T, TRUE_ROW } from "./invocation-fixture.ts";
import { RELAY_LABELS, selectionOf } from "./root-fixture.ts";
import type { Inputs } from "./produce-fixture.ts";

export { hex, sha, unhex };

/** A fresh decode of hand-built hex at its own digest. */
export function fresh(h: string): BasisItem {
  const d = decodeBasis(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `the claim decodes: ${d.ok ? "" : d.reason}`);
  return d.basis;
}
/** Whether a claim passes the prerequisites against a graph: "pass" or "fail". */
export function verdict(item: string | BasisItem, graph: ProgramGraph, meter: InputsWork = new InputsWork()): "pass" | "fail" {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph, meter);
  return r.ok ? "pass" : "fail";
}
/** The same check under a private lower instance ceiling. */
export function checkLowered(item: BasisItem, graph: ProgramGraph, instances: number, meter: InputsWork = new InputsWork()): CheckInputs {
  return checkInputsWith(item, graph, meter, loweredInputs({ instances }));
}
/** A successful description, asserted. */
export function described(item: string | BasisItem, graph: ProgramGraph, meter: InputsWork = new InputsWork()) {
  const r = checkBasisInputs(typeof item === "string" ? fresh(item) : item, graph, meter);
  assert.ok(r.ok, "the prerequisites hold");
  return r.inputs;
}

/** The encoded spec, as hex. */
export const item = (s: BasisSpec) => basisHex(s);

// ---------------------------------------------------------------------------------------------
// Result records by hand: [[14, [[label, T] ...]], [payload ...]] in label Text order

export const record = (fields: readonly (readonly [label: string, type: string, payload: string])[]) =>
  pair(ar("0e", ar(...fields.map(([l, t]) => ar(tx(l), t)))), ar(...fields.map(([, , p]) => p)));

// ---------------------------------------------------------------------------------------------
// Window (basis §9, program bytes §11): the three produced items' inputs

export const WINDOW_GRAPH = lazyValue(() => graphOf(WINDOW, [PARENT, COMPARE]));
export const windowInputs = (answers: readonly string[], restrictions: readonly Restriction[] = RESTRICT): Inputs => ({
  selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers, level: "replay",
  table: () => fiveTable(five(), []), assignments: WINDOW_BIND, restrictions,
});
export const WINDOW_ITEMS = {
  both: { answers: ["original", "limited"], octets: 2336, digest: "c5a37b72b67ff1a62cb57adeba717f6efadd4fd3237e6bab2663675c48776ca6" },
  limited: { answers: ["limited"], octets: 1983, digest: "7e9b29d1fbd98e56756f81d29c45da1cd4d8c8148658a5ef2ced6f827d3ef357" },
  original: { answers: ["original"], octets: 1566, digest: "4a27c2b73b3ad4319705f4664a16d28ff5e6e2cc14f70bf8ea02c79368f012c1" },
} as const;
export const relayRecord = (d: readonly number[], digit: number) => record(
  RELAY_LABELS.map((label, k) => [label, d[k]!] as const)
    .filter(([, x]) => x === digit)
    .map(([label]) => [label, R_T, label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
