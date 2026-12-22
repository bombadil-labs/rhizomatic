// Calculation inputs built from columns, and their traces.

import { createHash } from "node:crypto";
import {
  calculationEndpointUse, calculationIncomingUse, calculationSourceUse, calculationUse, calculationUseKind, calculationUses,
  type BasisCalculation,
} from "../../src/calculation.ts";
import { bindOf as connectBind, CASE, CONNECT, usesOf } from "../connect-fixture.ts";
import { arm, catalogStore, ctxColumn, directSelection, ECHO16, KEYS, LABELS, PAIR, SCAN, type PairCase } from "../entered-fixture.ts";
import { ar, hex } from "../hand.ts";
import { record } from "../inputs-fixture.ts";
import { R_ARG, R_T } from "../invocation-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "../loose-fixture.ts";
import { decl, I_T } from "../policy-fixture.ts";
import { R_PROGRAM, type Inputs } from "../produce-fixture.ts";
import { ONE as ONE_BYTES, TWO as TWO_BYTES } from "../publication-fixture.ts";
import { graphOf, lazyValue } from "../restrictions-helpers.ts";
import { col, pairValue, RELAY_LABELS, selectionOf } from "../root-fixture.ts";
import type { Call } from "./columns.ts";

/** A metadata column whose routes must never be called: Relay and Filter make no request. */
export const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};

/** By hand, the 4.11 decision of inputs-grids §14, repeated: catalog (A, M), A at 41 and M at 4d, both at 01. */
export function windowPasses(original: boolean, m: number, c: number, k: number): boolean {
  if (original) return m === 0 && c === 0 && k === 0;
  const scope = { A: { src: "41", b: "01" }, M: { src: "4d", b: "01" } } as const;
  const maps = m === 0 ? (["A", "M"] as const) : m === 1 ? (["A"] as const) : (["M"] as const);
  const ds: { src: string; b: string }[] = [];
  if (c > 0) ds.push({ src: scope[c === 1 ? "A" : "M"].src, b: "03" });
  if (k > 0) {
    const pos = k <= 3 ? 0 : 1;
    const b = ["03", "04", "01"][(k - 1) % 3]!;
    if (pos >= maps.length) return false;
    const from = scope[maps[pos]!];
    if (b === from.b) return false;
    ds.push({ src: from.src, b });
  }
  if (ds.length === 0) return false;
  return ds.every((x) => x.src === ds[0]!.src && x.b === ds[0]!.b);
}

/** Every use's kind and table position, in global use order. */
export function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry
      : kind === "endpoint" ? calculationEndpointUse(c, u).entry : calculationSourceUse(c, u).entry;
    return [kind, entry];
  });
}

/** Concatenate whole items without separators: octets and SHA-256. */
export function concatenation(items: readonly string[]): readonly [number, string] {
  const h = createHash("sha256");
  let octets = 0;
  for (const x of items) {
    const b = Buffer.from(x, "hex");
    octets += b.length;
    h.update(b);
  }
  return [octets, h.digest("hex")];
}
export const pairInputs = (k: PairCase): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: k.sel.map((i) => LABELS[i]!),
    level: k.level as "basis" | "replay",
    table: (log) => [ctxColumn("C", k.c, catalogStore("C", k.c), log as never, a), ctxColumn("D", k.d, catalogStore("D", k.d), log as never, a)],
    assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]],
  };
};
export const tool = (which: "connect01" | "connect05" | "loose01", withhold: ReadonlySet<string> = new Set()): Inputs => {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const root = which === "loose01" ? LOOSE : CONNECT;
  const uses = () => (which === "loose01" ? looseUses(c) : usesOf(c));
  return {
    selection: () => selectionOf(root, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
    table: (log) => looseTable(labFor(c, uses(), withhold), log as Call[]), assignments: connectBind(),
  };
};
export const BOTH_ROWS = ar(ar("f4"), ar("f5"));
export const TRUE_ROW = ar(ar("f5"));
export const relayRecord = (d: readonly number[], digit: number) => record(
  RELAY_LABELS.map((label, k) => [label, d[k]!] as const)
    .filter(([, x]) => x === digit)
    .map(([label]) => [label, R_T, label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
// Small roots: D, roles; slots changes (M, A), maps (M), archive (A); table M at 0, A at 1.
export const D_PARAM = decl.param("D", "relation", I_T);
export const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
export const ONE = hex(ONE_BYTES);
export const TWO = hex(TWO_BYTES);
export const R = () => pairValue(R_ARG);
