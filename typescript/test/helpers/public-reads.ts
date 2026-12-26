// Helpers to run read, probe, sequence and correction tests through the public program and replay APIs.

import assert from "node:assert/strict";
import type { IndexName, Lookup, RosterEntry, StrictAnswer } from "../../src/coverage.ts";
import type { Limits } from "../../src/limits.ts";
import {
  selectionGraph, selectPublications, type ContextColumn, type RootColumn, type Selection,
} from "../../src/program.ts";
import {
  calculateBasis, checkBasisInputs, runBasis, type BasisCalculation, type BasisItem,
} from "../../src/replay.ts";
import { observationField, type Observation } from "../../src/result.ts";
import type { Value } from "../../src/value.ts";
import { ar, HEADER_T, POINTER_T, PROOF_T, rec, sha, tx, unhex } from "../hand.ts";
import { responseT } from "../basis-fixture.ts";
import { decl, I_, opd, program } from "../policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, SEEDS_T } from "../handoff-fixture.ts";

export interface PublicColumn {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs?: readonly (readonly [number, bigint, boolean])[];
  readonly trust?: { readonly authority: Uint8Array; readonly choice: Uint8Array };
  readonly pins: (q: import("../../src/coverage.ts").Request) => readonly RosterEntry[];
  readonly lookup: Lookup;
  readonly answer?: (q: import("../../src/coverage.ts").Request) => StrictAnswer;
}

const DEFAULT_TRUST = Object.freeze({ authority: Uint8Array.of(0x54), choice: Uint8Array.of(0x01) });

function toRootColumn(c: PublicColumn): RootColumn & ContextColumn {
  return {
    name: c.name,
    generation: 2,
    profile: "preview.1",
    source: c.source,
    revision: c.revision,
    boundary: c.boundary,
    cutoffs: (c.cutoffs ?? []) as RootColumn["cutoffs"],
    trust: c.trust ?? DEFAULT_TRUST,
    pins: c.pins,
    lookup: c.lookup,
    answer: c.answer ?? (() => ({ response: null, candidates: [] })),
  } as RootColumn & ContextColumn;
}

const VALUE_T: Record<IndexName, string> = {
  all: HEADER_T,
  author: HEADER_T,
  body: HEADER_T,
  incoming: POINTER_T,
  location: POINTER_T,
  pointers: POINTER_T,
  proof: PROOF_T,
};

export const probeResultT = (keyT: string) =>
  ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", keyT], ["qualification", "02"]));

const selCache = new Map<string, Selection>();
function selectionOfHex(progHex: string): Selection {
  let s = selCache.get(progHex);
  if (s === undefined) {
    const bytes = unhex(progHex);
    const pin = unhex(sha(progHex));
    const r = selectPublications(pin, () => [bytes], []);
    assert.ok(r.ok, `program selects: ${r.ok ? "" : r.reason}`);
    s = r.selection;
    selCache.set(progHex, s);
  }
  return s;
}

export interface StepSpec {
  readonly mode: "read" | "probe";
  readonly access?: "indexed" | "batch";
  readonly index: IndexName;
  readonly keyT: string;
  readonly keys: Value;
  readonly slot: readonly number[];
}

export type PublicSequenceOutcome =
  | { readonly ok: true; readonly values: readonly Value[]; readonly observation: Observation; readonly basis: BasisItem; readonly calculation: BasisCalculation }
  | { readonly ok: false; readonly reason: string; readonly site: readonly (readonly [string, number])[] };

/** Run one or more read/probe steps through public runBasis + calculateBasis. */
export function runPublicSteps(
  at: bigint | null,
  columns: readonly PublicColumn[],
  steps: readonly StepSpec[],
  limits?: Limits,
): PublicSequenceOutcome {
  const params = steps.map((s, i) => decl.param(`k${i}`, "relation", ar("0d", s.keyT)));
  const slots = steps.map((s, i) => decl.slot(`s${i}`, s.access ?? (s.index === "all" ? "batch" : "indexed")));
  const instructions = steps.map((s, i) =>
    decl.ins(`r${i}`, s.mode === "read" ? I_.read(`s${i}`, s.index, opd(`k${i}`)) : ar(tx("probe"), tx(`s${i}`), tx(s.index), opd(`k${i}`))));
  const outputs = steps.map((s, i) =>
    decl.out(`o${i}`, s.mode === "read" ? responseT(s.keyT, VALUE_T[s.index]) : probeResultT(s.keyT), opd(`r${i}`, "rows")));
  const progHex = program({ params, slots, instructions, outputs });
  const selection = selectionOfHex(progHex);
  const args = steps.map((s, i) => [`k${i}`, s.keys] as const);
  const answers = steps.map((_, i) => `o${i}`);
  const assignments = steps.map((s, i) => [`s${i}`, s.slot] as const);
  const batch = steps.some((s) => (s.access ?? (s.index === "all" ? "batch" : "indexed")) === "batch");
  const table = columns.map(toRootColumn);
  const res = runBasis(selection, args, answers, [], "basis", batch, at, table, assignments, [], () => true, limits);
  if (!res.outcome.ok) {
    return { ok: false, reason: res.outcome.reason, site: res.outcome.site };
  }
  const basis = res.basis!;
  const inputs = checkBasisInputs(basis, selectionGraph(selection));
  assert.ok(inputs.ok, "checkBasisInputs on produced Basis");
  const calc = calculateBasis(inputs.inputs, limits);
  assert.ok(calc.ok, "calculateBasis on produced Basis");
  const values = answers.map((_, i) => observationField(res.outcome.observation, "answer", i).value);
  return { ok: true, values, observation: res.outcome.observation, basis, calculation: calc.calculation };
}

export type PublicCorrectOutcome =
  | { readonly ok: true; readonly survivors: Value; readonly causes: Value; readonly decisions: Value; readonly basis: BasisItem; readonly calculation: BasisCalculation }
  | { readonly ok: false; readonly reason: string; readonly site: readonly (readonly [string, number])[] };

/** Run one correction instruction through public runBasis + calculateBasis. */
export function runPublicCorrect(opts: {
  readonly ruleHex: string;
  readonly extraParams?: readonly (readonly [name: string, kind: "value" | "relation", typeHex: string, value: Value])[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly at: bigint | null;
  readonly columns: readonly PublicColumn[];
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  readonly limits?: Limits;
}): PublicCorrectOutcome {
  const extra = opts.extraParams ?? [];
  const allParams: [string, "value" | "relation", string, Value][] = [
    ["D", "relation", SEEDS_T, opts.seeds],
    ["roles", "relation", ROLES_T, opts.roles],
    ...extra.map(([n, k, t, v]): [string, "value" | "relation", string, Value] => [n, k, t, v]),
  ];
  allParams.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const params = allParams.map(([n, k, t]) => decl.param(n, k, t));
  const slots = [decl.slot("s"), decl.slot("h"), decl.slot("p")];
  const instructions = [decl.ins("c", correctOp(opd("D"), "s", opd("roles"), "h", "p", opts.ruleHex))];
  const outputs = [
    decl.out("survivors", SEEDS_T, opd("c", "survivors")),
    decl.out("causes", CAUSES_T, opd("c", "causes")),
    decl.out("decisions", DECISIONS_T, opd("c", "decisions")),
  ];
  const progHex = program({ params, slots, instructions, outputs });
  const selection = selectionOfHex(progHex);
  const args: [string, Value][] = allParams.map(([n, , , v]) => [n, v]);
  const table = opts.columns.map(toRootColumn);
  const res = runBasis(selection, args, ["survivors", "causes", "decisions"], [], "basis", false, opts.at, table,
    [["s", opts.S], ["h", opts.H], ["p", opts.P]], [], () => true, opts.limits);
  if (!res.outcome.ok) return { ok: false, reason: res.outcome.reason, site: res.outcome.site };
  const basis = res.basis!;
  const inputs = checkBasisInputs(basis, selectionGraph(selection));
  assert.ok(inputs.ok, "checkBasisInputs");
  const calc = calculateBasis(inputs.inputs, opts.limits);
  assert.ok(calc.ok, "calculateBasis");
  return {
    ok: true,
    survivors: observationField(res.outcome.observation, "answer", 0).value,
    causes: observationField(res.outcome.observation, "answer", 1).value,
    decisions: observationField(res.outcome.observation, "answer", 2).value,
    basis,
    calculation: calc.calculation,
  };
}
