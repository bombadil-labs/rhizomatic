// Hand fixtures for slice 4.30 (docs/alg2/4-30-inventory.md): the changed evidence of
// vectors/alg2/replay.md §58 over the Census (§54) and Survey (§55) fixtures. Everything here follows
// from fixture data and the hand encoders. Nothing calls the witness.
//
// Derivations recorded for the isolated Rust export:
//
// - Qualification (04 §2, 06 §1) is one octet of the receipt: 0 other-profiles-observed, 1 none-observed.
//   K restates only it, so the new receipt keeps q, the response digest and its 198 octets. J's
//   observation names just that receipt, so its Ref changes and its 237 octets do not. Two author
//   proofs change, one by K and one by J. No other body, response, pin or proof changes.
// - other-profiles-observed is 23 octets of Text and none-observed 13. Both take a one-octet head, so
//   each selected copy of the report adds 10: Answer 357 + 10 = 367, Candidates 905 + 10 = 915, Basis
//   1,687 + 10 = 1,697. The Basis table qualification is one octet either way. Evaluation keeps 996:
//   it replaces a Ref by a Ref and two proofs by two proofs.
// - Proof order (15 §2) is by octets. All author proofs share one layout and differ first in the
//   signer Key (octets 35 to 66), then in the Ref (69 to 100). J's Key is 3d… and K's d7…, so J's two
//   observation proofs come first, each signer's proofs in Ref order. proofOrder below does that
//   without comparing whole proofs; the tests compare it with the sort of whole proofs.
// - An inventory is domain, generation, profile, source, revision and boundary: items 0 to 5 of q
//   (06 §1). Column names, trust, cutoffs, clock, index and key are outside it. So R's all question
//   and R2's pointers questions name one inventory, and L's another.
// - Delivery costs of Census on L,R: see COST below.

import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import { arrayItems, type RetainInputs } from "./retain-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { author, hd, hex, J, K, sha, unhex } from "./hand.ts";
import { offer, stipulated, column as keyedColumn, type Call, type Store, type Vary } from "./rows-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import {
  allBodies, allResp, censusModel, evidenceOf, heldInOrder, holdAt, qAll, qPtr, storeAt, unavailableAt,
  type CensusModel, type CensusRun, type Comp, type Statement, type TableEntry,
} from "./census-fixture.ts";
import { surveyInputs, surveyModel, type SurveyModel, type SurveyRun } from "./survey-fixture.ts";
import { W } from "./inside-fixture.ts";
import type { ContextColumn, Restriction } from "../src/program.ts";

export const OTHER_TEXT = "other-profiles-observed";
/** §58's two changes: R's all receipt with identifier 60, or R's unavailable pointers(f) receipt with 61. */
export const ALL_CHANGED: Statement = { qual: "00", token: "60" };
export const F_CHANGED: Statement = { qual: "00", token: "61" };
export type Change = "all" | "f";
export const CHANGES: readonly Change[] = ["all", "f"];

const H = holdAt("04");
export const Q_ALL = { L: qAll(H.L), R: qAll(H.R) } as const;
export const Q_F = qPtr(H.R, "f");
/** R's all evidence before and after change 1, and R's pointers(f) evidence after change 2. */
export const OLD_ALL = stipulated(Q_ALL.R, allResp(H.R));
export const NEW_ALL = stipulated(Q_ALL.R, allResp(H.R), ALL_CHANGED.token, ALL_CHANGED.qual);
export const OLD_F = stipulated(Q_F, null);
export const NEW_F = stipulated(Q_F, null, F_CHANGED.token, F_CHANGED.qual);

const changeAt = (name: string, c: Change): Vary => (s) => {
  const r = s[name]!;
  if (c === "all") offer(r, Q_ALL.R, NEW_ALL, allResp(H.R), allBodies(H.R));
  else offer(r, Q_F, NEW_F, null, []);
};
/** The store that states the change: only the one question's pin, bodies and proofs differ. */
export const changed = (c: Change): Vary => changeAt("R", c);
/** The body store of `vary` with both evidence sets for R's all question. Pins and answers stay. */
export const bothHeld = (vary?: Vary): Vary => (s) => {
  vary?.(s);
  for (const b of [OLD_ALL.o, OLD_ALL.z, NEW_ALL.o, NEW_ALL.z]) s.R!.held.set(sha(b), () => ({ bodies: [b], proofs: [author(b)] }));
};

// ---------------------------------------------------------------------------------------------
// The models under each change

const restateTable = (table: readonly TableEntry[], c: Change): TableEntry[] => table.map((e) =>
  (e.comp === "R" && (c === "all" ? e.index === "all" : e.key === "f") ? { ...e, statement: c === "all" ? ALL_CHANGED : F_CHANGED } : e));
/** Restate the reports, the table or both. A fault keeps one of them. */
export interface Restated { readonly reports?: boolean; readonly table?: boolean }
export function restateCensus(m: CensusModel, x: Restated = {}): CensusModel {
  return {
    ...m,
    reports: x.reports === false ? m.reports : m.reports.map((r) => (r.comp === "R" ? { ...r, qualification: OTHER_TEXT } : r)),
    table: x.table === false ? m.table : restateTable(m.table, "all"),
  };
}
export const newCensus = (o: CensusRun = {}) => restateCensus(censusModel(o));
/** Change 1 restates R's availability report, change 2 R's reports row at f. */
export function newSurvey(c: Change, o: SurveyRun = {}, x: Restated = {}): SurveyModel {
  const m = surveyModel(o);
  const table = x.table === false ? m.table : restateTable(m.table, c);
  if (c === "all") return { ...m, table, scan: x.reports === false ? m.scan : restateCensus(m.scan, { table: false }) };
  const d = m.detail!;
  const reports = x.reports === false ? d.reports : d.reports.map((r) => (r.comp === "R" && r.key === "f" ? { ...r, qualification: OTHER_TEXT } : r));
  return { ...m, table, detail: { ...d, reports } };
}
/** Every accepted proof by signer (J, then K), then Ref: the 15 §2 order without comparing proofs. */
export function proofOrder(table: readonly TableEntry[]): string[] {
  const ev = table.map(evidenceOf);
  const by = (bodies: readonly Uint8Array[]) => [...new Map(bodies.map((b) => [sha(b), hex(author(b))])).entries()]
    .sort(([x], [y]) => Buffer.compare(unhex(x), unhex(y))).map(([, p]) => p);
  return [...by(ev.map((e) => e.o)), ...by(ev.map((e) => e.z))];
}

/** Items 0 to 5 of a q, the authorized inventory, as octets under the ten-item array head. */
export const inventoryOf = (q: string) => hd(4, 10) + arrayItems(q).slice(0, 6).join("");
export const INVENTORY = { L: inventoryOf(Q_ALL.L), R: inventoryOf(Q_ALL.R) } as const;

// ---------------------------------------------------------------------------------------------
// R and R2 (§58): one inventory under two names

/** Scan keeps position 0 (R) and detail position 1 (R2), each at slot 0. */
export const SCAN_R: Restriction = [[0], 0, [[0]]] as unknown as Restriction;
export const DETAIL_R2: Restriction = [[1], 0, [[1]]] as unknown as Restriction;
/** R states change 1 unless `original`. R2 has R's coordinates and its original evidence; its all question is not offered. */
export function twoNames(log: Call[], original = false): ContextColumn[] {
  const unav = unavailableAt("04");
  const s: Record<string, Store> = { R: storeAt(H.R, "R", unav), R2: storeAt(H.R, "R", unav) };
  if (!original) changed("all")(s);
  for (const m of [s.R2!.pins, s.R2!.answers]) m.delete(Q_ALL.R);
  return ["R", "R2"].map((name) => declared(keyedColumn(name, H.R, s[name]!, log, { on: false })));
}
export const twoNamesInputs = (original = false): RetainInputs => ({
  ...surveyInputs(), table: (log) => twoNames(log as Call[], original), assignments: [["u", [0, 1]]], restrictions: [SCAN_R, DETAIL_R2],
});

// ---------------------------------------------------------------------------------------------
// Offline, with every callback of the recipient under the test's control

export interface Offline {
  readonly vary?: Vary;
  readonly held?: (p: number) => ReturnType<ReturnType<typeof transport>["held"]>;
  readonly rosters?: ReturnType<typeof transport>["rosters"];
  readonly limits?: Parameters<typeof verifyClaim>[2]["limits"];
  readonly meter?: NonNullable<Parameters<typeof verifyClaim>[2]["meter"]>;
}
/** Verify under the recipient's own stores at 04, changed by `vary`. */
export function offline(claim: Claim, recipient: Recipient, x: Offline = {}): Verified {
  const unav = unavailableAt("04");
  const s: Record<string, Store> = { L: storeAt(H.L, "L", unav), R: storeAt(H.R, "R", unav) };
  x.vary?.(s);
  const t = transport([s.L!, s.R!], ["L", "R"], claim.evaluation);
  return verifyClaim(claim, recipient, {
    rosters: x.rosters ?? t.rosters, bodies: t.bodies, held: x.held ?? t.held,
    ...(x.limits === undefined ? {} : { limits: x.limits }), ...(x.meter === undefined ? {} : { meter: x.meter }),
  });
}

// ---------------------------------------------------------------------------------------------
// Costs of Census on L,R, from fixture bytes alone

const len = (x: string | Uint8Array) => (typeof x === "string" ? unhex(x).length : x.length);
const store = (c: Comp, statement?: Statement) => {
  const ev = stipulated(Q_ALL[c], allResp(H[c]), statement?.token, statement?.qual);
  return {
    q: len(Q_ALL[c]), observation: len(ev.o), receipt: len(ev.z), proofs: [len(author(ev.o)), len(author(ev.z))],
    response: len(allResp(H[c])), letters: heldInOrder(H[c]), bodies: allBodies(H[c]).map(len),
  };
};
export const COST = { L: store("L"), R: store("R", ALL_CHANGED) } as const;
const sum = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0);
/** One q once, then two coverage bodies and two proofs for each store. Four candidates each. */
export const PROBE_COST = [
  sum([COST.L, COST.R].map((s) => s.q + s.observation + s.receipt + sum(s.proofs))), 8,
] as const;

export { J, K, W, H as HOLD };
export type { Call };
