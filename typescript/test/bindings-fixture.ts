// Hand fixtures for slice 4.31 (docs/alg2/4-31-bindings.md): the 192 Relay reports of
// vectors/alg2/replay.md §59 and the 16 Window reports of §60, built by the hand encoders of
// ./hand.ts, ./invocation-fixture.ts, ./basis-fixture.ts, ./replay-fixture.ts and ./result-fixture.ts
// from the choices those sections state. No witness output reaches an expected value.
//
// Derivation, for the Rust export.
//
// Relay. Parameters z Bool, r Set({ok Bool}); slot s; import p at path [0] is Filter. Instruction 0
// keeps r's true row; instruction 1 calls Filter on it, passing s. zulu and alpha export r, so both
// rows; late and early export the call's keep, so the true row. Digit 1 selects, 2 designates:
//   1200  outputs [0] = zulu, candidates [1] = alpha. Neither demands instruction 1.
//   2121  outputs [1, 3] = alpha, early, candidates [0, 2] = zulu, late. early demands instruction 1.
//         Records sort labels by Text: alpha, early and late, zulu.
//   Invocation. Everything bound travels: z, both slot components with trust, the publication, the
//         restriction [[1], 0, [[parent, C, 03, [[1, −1, false]]]]] whether or not the call runs.
//         1200 at Replay with K is 184 octets. "answer" and "replay" have six letters, "candidates"
//         four more, "basis" one fewer. K's entry 82 81 00 58 20 and 32 octets costs 37. 2121 lists
//         two more ordinals. Per (digits, publication) the four levels sum to 4n + 3, twelve rows each:
//         12 × (739 + 591 + 747 + 599) = 32,112. Revisions and context are absent, so the
//         B and context axes repeat it six times: 192 / 6 = 32 distinct.
//   Basis. r alone (instruction 0 or an export reaches it; nothing mentions z), slots without trust,
//         K's publication when selected, and the restriction only at 2121. Level is absent. So
//         2 at 1200 (194 or 157 octets) and 2 × 2 at 2121 (249 or 212): 48 × 812 = 38,976.
//   Evaluation. The invocation's digest, revisions A 11, B, C = the parent's, the context, two empty
//         lists: 91, 153 or 143 octets (the changed declaration is 22 octets under a one-octet
//         head, the original 31 under a two-octet head). 64 × 387 = 24,768. C is always listed: the
//         invocation's restriction binds the name. All 192 differ: the digest gives digits, level,
//         publication and parent, the revision list gives B and the context distinguishes the remaining three.
//   Replay. 98 octets around two digests: 192 distinct.
//
// Window. Root h reads catalog = (A, M) at q = {b, n}; ids are the row keys {b, n}; ask calls Parent
// at 2, which calls Compare at 0 (out) and 1 (back). limited is back's again: the read v of check.
//   The restrictions give maps = [M from 1], changes = [D from 1], and at [2,1] check = [D from 0 of
//   maps]. Without the last, check = [M] unchanged. look at [2,1] is changes = [D] either way.
//   A holds nothing. M holds b and n. D holds n alone. Table order is A b, A n, D b, D n, M b, M n:
//   entries 0…5, or A b, A n, M b, M n without D when only original is selected.
//   Uses are key by key, component by component:
//     0       {b, n} × (A, M)   A b, M b, A n, M n   0,4,1,5   rows b from M, n from M
//     2/0/0   {b, n} × (M)      M b, M n             4,5       rows b, n
//     2/0/2   {b, n} × (D)      D b, D n             2,3       rows n; b a miss
//     2/1/0   {b, n} × (D)      D b, D n             2,3       rows n; b a miss; ids become {n}
//     2/1/2   {n} × (D) or (M)  D n or M n           3 or 5    row n
//   First uses, hence deliveries: 0, 4, 1, 5, 2, 3. Original alone: 0, 2, 1, 3 over its own table.
//   Everything else is common to the two restriction choices within a selection: same distinct
//   questions, evidence and rows. The restriction costs 83 82 02 01 01 81 84 00 61 44 41 03 80, 13
//   octets, in the Invocation at both selections, and in the Basis only when Parent runs.
//   Level changes the Invocation's Text alone: 4 × 254 + 3, 4 × 241 + 3, 4 × 255 + 3, 4 × 242 + 3 = 3,980.

import { runCalls, traceEntries, traceRoot } from "../src/calls.ts";
import type { CallTrace } from "../src/calls.ts";
import { basisBytes, type BasisItem } from "../src/basis.ts";
import { runBasis, type BasisLinks } from "../src/produce.ts";
import type { Decision, ProgramRun, Restriction } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import type { Observation } from "../src/observation.ts";
import { rootBindingBytes } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import { basisHex, EMPTY_RECORD, type Component4, type Entry } from "./basis-fixture.ts";
import { ar, clean, hex, K, sha, tx } from "./hand.ts";
import { R_ARG, R_T, rootHex, type Component, type Level, type Restriction as HandRestriction } from "./invocation-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { reviewed, Z_ARG, type Claim, type Recipient } from "./question-fixture.ts";
import { itemsOf as retainedItems } from "./prefer-fixture.ts";
import { evaluationHex, replayHex } from "./replay-fixture.ts";
import { verifyClaim, transport, type Verified } from "./reproduce-fixture.ts";
import { answerItem, candidatesItem, field, pair, split, type HandField } from "./result-fixture.ts";
import { coveredUse, expectedSpec, questionParts, retain, valueOf, type Retained } from "./retain-fixture.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_PIN, selectionOf } from "./root-fixture.ts";
import { COMPARE, D, five, PARENT, QDB, QDN, tableOf as fiveTable, WINDOW, type Five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, refusal } from "./restrictions-helpers.ts";
import { EMPTY_H, HEADER_B, HEADERS_BN, HEADERS_N, Q10, Q18, Q19, Q8, Q_BN } from "./slots-fixture.ts";
import { BOTH_ROWS, TRUE_ROW } from "./helpers/inputs.ts";
export { BOTH_ROWS, TRUE_ROW } from "./helpers/inputs.ts";

export const LEVELS = ["answer", "candidates", "basis", "replay"] as const satisfies readonly Level[];
export interface HandItems {
  readonly answer: string; readonly candidates: string; readonly invocation: string; readonly evaluation: string; readonly basis: string; readonly replay: string;
}
export const COLUMNS = ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const satisfies readonly (keyof HandItems)[];
export const claimBy = (x: HandItems): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });
/** A claim with one Basis in place of its own: Replay is made again and gives its own expected digest. */
export const withBasis = (x: HandItems, basis: string): Claim => ({ ...claimBy(x), basis, replay: replayHex(sha(x.evaluation), sha(basis)) });
/** The octets examined up to and including the first difference of two items, or 0 when the lengths differ. */
export function firstDifference(x: string, y: string): number {
  if (x.length !== y.length) return 0;
  for (let i = 0; i < x.length; i += 2) if (x.slice(i, i + 2) !== y.slice(i, i + 2)) return i / 2 + 1;
  throw new Error("the items are equal");
}

// ---------------------------------------------------------------------------------------------
// §59 Relay

export type Digits = "1200" | "2121";
export type Context = "empty" | "reviewed" | "changed";
export interface RelayRow {
  readonly digits: Digits;
  readonly level: Level;
  /** K's publication of Filter at import path [0], or Filter supplied directly. */
  readonly published: boolean;
  readonly parent: 0 | 1;
  readonly b: "11" | "12";
  readonly context: Context;
}
export const RELAY_AXES = {
  digits: ["1200", "2121"], level: LEVELS, published: [true, false], parent: [0, 1], b: ["11", "12"], context: ["empty", "reviewed", "changed"],
} as const satisfies { readonly [k in keyof RelayRow]: readonly RelayRow[k][] };
/** The 192 rows, the first axis slowest. */
export const RELAY_ROWS: readonly RelayRow[] = RELAY_AXES.digits.flatMap((digits) => RELAY_AXES.level.flatMap((level) => RELAY_AXES.published.flatMap((published) =>
  RELAY_AXES.parent.flatMap((parent) => RELAY_AXES.b.flatMap((b) => RELAY_AXES.context.map((context) => ({ digits, level, published, parent, b, context })))))));
/** The next choice of one axis, cyclically. */
export function nextOn(row: RelayRow, axis: keyof RelayRow): RelayRow {
  const xs = RELAY_AXES[axis] as readonly unknown[];
  return { ...row, [axis]: xs[(xs.indexOf(row[axis]) + 1) % xs.length] };
}
export const relayName = (r: RelayRow) => `${r.digits} ${r.level} ${r.published ? "K" : "direct"} parent ${r.parent} B ${r.b} ${r.context}`;

export const CONTEXTS: Record<Context, string> = { empty: EMPTY_RECORD, reviewed: reviewed(), changed: reviewed("checked external grant") };
/** Labels selected and designated, in declaration order as a caller gives them, and their ordinals. */
export const CHOICES = {
  1200: { outputs: [0], candidates: [1], answers: ["zulu"], designated: ["alpha"] },
  2121: { outputs: [1, 3], candidates: [0, 2], answers: ["alpha", "early"], designated: ["zulu", "late"] },
} as const;
export const FALSE_PAYLOAD = ar("f4");
export const TRUE_PAYLOAD = ar("f5");
const relayField = (label: string): HandField => [label, R_T, label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW];
const relayFields = (labels: readonly string[]) => labels.map(relayField);
const A4: Component4 = ["A", "53", "01", []];
const B4: Component4 = ["B", "53", "02", []];
const trusted = (c: Component4, trust: readonly [string, string]): Component => [...c, trust];
const KP = [[[0], K_FILTER_REF]] as const;
export const toC = (parent: 0 | 1): HandRestriction => [[1], 0, [[parent, "C", "03", [[1, -1, false]]]]];
/** C has its parent's revision: A's is 11. */
export const inherited = (r: Pick<RelayRow, "parent" | "b">) => (r.parent === 0 ? "11" : r.b);

/** One row's six items. `c` overrides C's received revision alone. */
export function relayItems(r: RelayRow, c = inherited(r)): HandItems {
  const { outputs, candidates, answers, designated } = CHOICES[r.digits];
  const invocation = clean(rootHex({
    pin: RELAY_PIN, publications: r.published ? KP : [], args: [Z_ARG(false), R_ARG], outputs, candidates, level: r.level, at: 0, batch: false,
    slots: [[trusted(A4, ["54", "07"]), trusted(B4, ["54", "07"])]], restrictions: [toC(r.parent)],
  }));
  const evaluation = clean(evaluationHex({ invocation: sha(invocation), revisions: [["A", "11"], ["B", r.b], ["C", c]], context: CONTEXTS[r.context], requests: [], authentications: [] }));
  const basis = clean(basisHex({
    pin: RELAY_PIN, publications: r.published ? KP : [], at: 0, args: [[1, R_ARG]], slots: [[A4, B4]], restrictions: r.digits === "2121" ? [toC(r.parent)] : [],
    requests: [], outputs: pair(relayFields(answers)), candidates: pair(relayFields(designated)),
  }));
  return {
    answer: clean(answerItem(relayFields(answers))), candidates: clean(candidatesItem(relayFields(answers), relayFields(designated))),
    invocation, evaluation, basis, replay: clean(replayHex(sha(evaluation), sha(basis))),
  };
}

/** The caller's table order: A, B, C alone; an unbound D after them; the reverse D, C, B, A. */
export type Order = "ABC" | "ABCD" | "DCBA";
export const POSITIONS: Record<Order, readonly [a: number, b: number, c: number]> = { ABC: [0, 1, 2], ABCD: [0, 1, 2], DCBA: [3, 2, 1] };
const never = (name: string) => () => { throw new Error(`a route of ${name} was called`); };
/** Metadata with routes that must never be called. */
const quiet = (name: string, revision: string, boundary: string, cutoffs: readonly (readonly [number, bigint, boolean])[] = []) =>
  ({ ...col({ name, source: "53", revision, boundary, cutoffs, authority: "54", choice: "07" }), pins: never(name), lookup: never(name), answer: never(name) });
export function relayInputs(r: RelayRow, o: { readonly order?: Order; readonly decide?: Recipient["decide"] } = {}): Recipient {
  const order = o.order ?? "ABC";
  const [a, b, c] = POSITIONS[order];
  const columns = [quiet("A", "11", "01"), quiet("B", r.b, "02"), quiet("C", inherited(r), "03", [[1, -1n, false]])];
  const wide = [...columns, quiet("D", "99", "04")];
  return {
    selection: () => selectionOf(RELAY, [FILTER], r.published ? [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)] : []),
    args: () => [["z", pairValue(Z_ARG(false))], ["r", pairValue(R_ARG)]],
    answers: CHOICES[r.digits].answers, candidates: CHOICES[r.digits].designated, level: r.level, batch: false, clock: 0n,
    table: () => (order === "ABC" ? columns : order === "ABCD" ? wide : wide.toReversed()),
    // §59: in the reversed table s is (3, (2, 3)).
    assignments: [["s", [a, [b, a]]]], restrictions: [[[1], 0, [[r.parent, c]]]],
    ...(o.decide === undefined ? {} : { decide: o.decide }), context: () => valueOf(CONTEXTS[r.context]),
  };
}
/** Relay asks nobody anything: each callback throws. */
export const verifyRelay = (claim: Claim, o: Recipient): Verified => verifyClaim(claim, o, { rosters: never("a roster"), bodies: never("a resolver"), held: never("a delivery") });
/** The four decisions of any Relay run, by hand; C's slot is decided whether or not Filter is entered. */
export function relayDecisions(r: RelayRow, recordCalls: boolean): Decision[] {
  const { answers, designated } = CHOICES[r.digits];
  return [
    {
      kind: "execution", path: [], pin: RELAY_PIN, selection: [...answers], level: r.level, candidates: [...designated], batch: false,
      publications: r.published ? [{ path: [0n], ref: K_FILTER_REF }] : [], ...(recordCalls ? { recordCalls: true } : {}),
    } as Decision,
    { kind: "slot", path: [], ordinal: 0, columns: [0, 1], parents: null },
    { kind: "argument", path: [], ordinal: 1 },
    { kind: "slot", path: [1], ordinal: 0, columns: [2], parents: [r.parent] },
  ];
}

// ---------------------------------------------------------------------------------------------
// §60 Window

export type Selection = "original" | "both";
export type Scope = "all" | "without";
export interface WindowRow { readonly selection: Selection; readonly scope: Scope; readonly level: Level }
export const SELECTIONS = ["original", "both"] as const satisfies readonly Selection[];
export const SCOPES = ["all", "without"] as const satisfies readonly Scope[];
export const WINDOW_ROWS: readonly WindowRow[] = SELECTIONS.flatMap((selection) => SCOPES.flatMap((scope) => LEVELS.map((level) => ({ selection, scope, level }))));
export const windowName = (r: WindowRow) => `${r.selection} ${r.scope} ${r.level}`;
export const WINDOW_LABELS: Record<Selection, readonly string[]> = { original: ["original"], both: ["original", "limited"] };

const R4: Component4 = ["R", "52", "01", []];
const E4: Component4 = ["E", "45", "01", []];
const A4W: Component4 = ["A", "41", "01", []];
const M4: Component4 = ["M", "4d", "01", []];
/** The restrictions of program bytes §11 in 13 §2 order. The last narrows position `parent` of maps. */
export const windowRestrictions = (scope: Scope, parent = 0): HandRestriction[] => [
  [[2], 2, [[1]]], [[2], 3, [[1, "D", "03", []]]], ...(scope === "all" ? [[[2, 1], 1, [[parent, "D", "03", []]]] as const] : []),
];
/** Table order (14 §2): name, index, then key. The Refs of b precede those of n. */
export interface WindowEntry { readonly name: "A" | "D" | "M"; readonly key: "b" | "n"; readonly q: string; readonly response: string }
export const WINDOW_TABLE: Record<Selection, readonly WindowEntry[]> = (() => {
  const all: readonly WindowEntry[] = [
    { name: "A", key: "b", q: Q18, response: EMPTY_H }, { name: "A", key: "n", q: Q19, response: EMPTY_H },
    { name: "D", key: "b", q: QDB, response: EMPTY_H }, { name: "D", key: "n", q: QDN, response: HEADERS_N },
    { name: "M", key: "b", q: Q8, response: HEADER_B }, { name: "M", key: "n", q: Q10, response: HEADERS_N },
  ];
  return { both: all, original: all.filter((e) => e.name !== "D") };
})();
/** First-use order as table positions: every delivery, once. */
export const FIRST_USE: Record<Selection, readonly number[]> = { both: [0, 4, 1, 5, 2, 3], original: [0, 2, 1, 3] };
/** Column positions in the recipient's table R, E, A, M, D. */
export const COLUMN = { R: 0, E: 1, A: 2, M: 3, D: 4 } as const;
export const WINDOW_REVISIONS = [["A", "01"], ["D", "02"], ["E", "01"], ["M", "02"], ["R", "01"]] as const;
export const REVISION_COLUMNS = [COLUMN.A, COLUMN.D, COLUMN.E, COLUMN.M, COLUMN.R] as const;

const embedded = (standalone: string) => ar(...split(clean(standalone)));
const windowFields = (s: Selection): HandField[] => [field("original", clean(HEADERS_BN)), ...(s === "both" ? [field("limited", clean(HEADERS_N))] : [])];
export function windowItems(r: WindowRow, parent = 0): HandItems {
  const q = embedded(Q_BN);
  const restrictions = windowRestrictions(r.scope, parent);
  const trust = ["54", "08"] as const;
  const invocation = clean(rootHex({
    pin: sha(WINDOW), publications: [], args: [q], outputs: r.selection === "both" ? [0, 1] : [0], candidates: [], level: r.level, at: null, batch: false,
    slots: [[trusted(R4, trust)], [trusted(E4, trust)], [trusted(A4W, trust), trusted(M4, trust)]], restrictions,
  }));
  const table = WINDOW_TABLE[r.selection];
  const evidence = five().evidence;
  const evaluation = clean(evaluationHex(expectedSpec({
    invocation: sha(invocation), revisions: WINDOW_REVISIONS, uses: FIRST_USE[r.selection].map((p) => coveredUse(table[p]!.name, table[p]!.q, evidence.get(table[p]!.q)!)),
  })));
  const requests = table.map((e): Entry => ({ name: e.name, ...questionParts(e.q), issuers: [[K, true]], qualification: "01", response: embedded(e.response) }));
  const outputs = windowFields(r.selection);
  // Original alone never enters Parent, so its Basis has no restriction.
  const basis = clean(basisHex({
    pin: sha(WINDOW), publications: [], at: null, args: [[0, q]], slots: [[R4], [E4], [A4W, M4]], restrictions: r.selection === "both" ? restrictions : [],
    requests, outputs: pair(outputs), candidates: EMPTY_RECORD,
  }));
  return {
    answer: clean(answerItem(outputs)), candidates: clean(candidatesItem(outputs, [])), invocation, evaluation, basis, replay: clean(replayHex(sha(evaluation), sha(basis))),
  };
}
export const hostRestrictions = (scope: Scope, parent = 0): Restriction[] =>
  [[[2], 2, [[1]]], [[2], 3, [[1, D]]], ...(scope === "all" ? [[[2, 1], 1, [[parent, D]]] as Restriction] : [])];
export interface WindowOptions { readonly f?: Five; readonly parent?: number; readonly decide?: Recipient["decide"] }
export const windowInputs = (r: WindowRow, o: WindowOptions = {}): Recipient => {
  const f = o.f ?? five();
  return {
    selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers: WINDOW_LABELS[r.selection], candidates: [], level: r.level,
    table: (log) => fiveTable(f, log as Call[]), assignments: WINDOW_BIND, restrictions: hostRestrictions(r.scope, o.parent), ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
};
/** Verify after transport from the recipient's own stores, in table order R, E, A, M, D. */
export function verifyWindow(claim: Claim, r: WindowRow, o: WindowOptions = {}): Verified {
  const f = o.f ?? five();
  const t = transport([f.R, f.E, f.A, f.M, f.D], ["R", "E", "A", "M", "D"], claim.evaluation);
  return verifyClaim(claim, windowInputs(r, { ...o, f }), t);
}

// ---------------------------------------------------------------------------------------------
// One run through the interface of its own level

export interface Ran {
  readonly text: string;
  readonly run: ProgramRun | null;
  readonly observation: Observation;
  /** The portable result item of the observation, a refusal included. */
  readonly result: string;
  readonly log: Call[];
  readonly seen: Decision[];
  /** Only what the interface returned: Answer and Candidates give a local call trace, Basis a Basis and Replay a record. */
  readonly trace: CallTrace | null;
  readonly basis: BasisItem | null;
  readonly links: BasisLinks | null;
  readonly retained: Retained | null;
  /** Whether any successful item or record came back. */
  readonly nothing: boolean;
}
export function runAt(o: Recipient): Ran {
  const log: Call[] = [];
  const seen: Decision[] = [];
  const decide = (d: Decision) => (seen.push(d), o.decide === undefined ? true : o.decide(d));
  const of = (outcome: ReturnType<typeof runCalls>["outcome"], x: Partial<Ran> = {}): Ran => ({
    text: refusal(outcome), run: outcome.ok ? outcome.run : null, observation: outcome.observation, result: hex(resultBytes(encodeObservation(outcome.observation))), log, seen,
    trace: null, basis: null, links: null, retained: null, ...x,
    nothing: !("run" in outcome) && (x.basis ?? null) === null && (x.links ?? null) === null && (x.retained?.r.record ?? null) === null,
  });
  const level = o.level ?? "replay";
  if (level === "replay") {
    const p = retain({ ...o, level, decide });
    return of(p.r.outcome, { log: p.log as Call[], basis: p.r.basis, links: p.r.links, retained: p });
  }
  const head = [o.selection(), o.args() as never, o.answers, o.candidates ?? []] as const;
  const rest = [o.batch ?? false, o.clock ?? null, o.table(log) as never, (o.assignments ?? []) as never, (o.restrictions ?? []) as never, decide] as const;
  if (level === "basis") {
    const r = runBasis(...head, level, ...rest);
    return of(r.outcome, { basis: r.basis, links: r.links });
  }
  const r = runCalls(...head, level, ...rest);
  return of(r.outcome, { trace: r.diagnostic });
}
export const basisOf = (r: Ran) => hex(basisBytes(r.basis!));
export const retainedOf = (r: Ran): HandItems => ({ ...retainedItems(r.retained!) });
/** The root item a run holds: a call trace's or a record's. Basis exports neither. */
export const rootOf = (r: Ran): string | null =>
  r.trace !== null ? hex(rootBindingBytes(traceRoot(r.trace))) : r.retained !== null ? hex(rootBindingBytes(replayRecordRoot(r.retained.r.record!))) : null;
export { hex, sha, tx, traceEntries };
