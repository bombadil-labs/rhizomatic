// Hand fixtures for slice 3.49 (docs/alg2/3-49-program-correlate.md): Accord of vectors/alg2/replay.md
// §22, its variations, the (L,R) stores of discovery §§8, 16 and 18 and an independent hand model of
// §§22–23 and discovery §20. Every program item is assembled here by the hand encoders of ./hand.ts and
// ./policy-fixture.ts from the notation that §22 prints. The stores are those of ./rows-fixture.ts:
// each body, holding, question, response and signed answer is written there from the discovery text.
// The hand model below reads only the fixture data (bodies, holdings, grant rows) and the published
// rule; no witness code builds an expected value.

import assert from "node:assert/strict";
import type { ContextColumn } from "../src/program.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { ar, author, bs, clean, hex, J, K, sha, tg, tx, unhex } from "./hand.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { coveredUse, evaluationOf, expectedSpec, handRoot, retain, valueOf, type RetainInputs, type Retained, type Use } from "./retain-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import {
  BODY, causesHex, CAUSES_T, column, decisionsHex, G_ROWS, incomingAt, L0, pointerOrder, pointersAt, qIn, qPtr, R0, REF, SPEC, stipulated,
  storeOf, survivorsHex, type Call, type Holdings, type Store, type Vary,
} from "./rows-fixture.ts";
import { G_T, I_T, R_T, T_T } from "./grants-fixture.ts";

export { ar, bs, clean, hex, J, K, sha, tx, unhex, REF, G_ROWS, CAUSES_T, G_T, I_T, R_T, T_T };

// ---------------------------------------------------------------------------------------------
// Accord (§22): five parameters, one slot u, one correction, three outputs.

const rowField = (n: string) => X.field(X.row, n);
const pField = (n: string) => X.field(rowField("p"), n);
const gField = (n: string) => X.field(rowField("g"), n);
const pairField = (n: string) => X.field(rowField("pair"), n);
export const CORRELATE = (A: string, E: string, F: string, predicate: string) => ar(tx("correlate"), A, E, F, predicate);
export const EXTRACT_E = ar(tx("extract"), "06", pField("target"));
export const SOME_F = X.some(rowField("target"));
/** The predicate of §22: g.ref = pair.source, g.target = pair.target, p.role = role, K ∈ g.sourceSigners. */
export const ACCORD_PREDICATE = (key = X.param("K")) =>
  X.bin("and", X.bin("eq", gField("ref"), pairField("source")),
    X.bin("and", X.bin("eq", gField("target"), pairField("target")),
      X.bin("and", X.bin("eq", pField("role"), X.param("role")), X.bin("member", key, gField("sourceSigners")))));
export interface FormOptions { readonly A?: string; readonly E?: string; readonly F?: string; readonly predicate?: string }
export const ACCORD_FORM = (o: FormOptions = {}) =>
  CORRELATE(o.A ?? opd("grants"), o.E ?? EXTRACT_E, o.F ?? SOME_F, o.predicate ?? ACCORD_PREDICATE());
export const ruleOf = (tests: readonly (readonly [string, string])[], fallback: string) => ar(ar(...tests.map(([e, d]) => ar(e, tx(d)))), tx(fallback));
export const ACCORD_RULE = (test0: string = ACCORD_FORM()) => ruleOf([[test0, "suppress"]], "dispute");
export const correctOf = (rule: string) => ar(tx("correct"), opd("D"), tx("u"), opd("roles"), tx("u"), tx("u"), rule);
export const C_T = CAUSES_T;
export const PARAMS = (grantsKind = "relation") => [
  decl.param("D", "relation", I_T), decl.param("roles", "relation", R_T), decl.param("grants", grantsKind, G_T),
  decl.param("K", "value", "07"), decl.param("role", "value", "02"),
];
export const OUTPUTS = [
  decl.out("keep", I_T, opd("fix", "survivors")), decl.out("causes", C_T, opd("fix", "causes")), decl.out("decisions", T_T, opd("fix", "decisions")),
];
export interface AccordOptions {
  readonly rule?: string;
  readonly grantsKind?: string;
  readonly before?: readonly string[];
  readonly after?: readonly string[];
  readonly imports?: readonly string[];
  readonly params?: readonly string[];
}
export function accord(o: AccordOptions = {}): string {
  return clean(program({
    params: o.params ?? PARAMS(o.grantsKind), slots: [decl.slot("u")], imports: o.imports ?? [],
    instructions: [...(o.before ?? []), decl.ins("fix", correctOf(o.rule ?? ACCORD_RULE())), ...(o.after ?? [])], outputs: OUTPUTS,
  }));
}
export const ACCORD = accord();
export const ACCORD_OCTETS = 710;
export const ACCORD_PIN = "3ff0df7215fa1ce9eb4cb8e11d1051cdd2ca9c4a5550868d292fa923ca84b190";

/** §20's child echo: relation parameter p of type G, outputs left and right, both p. */
export const ECHO = clean(program({ params: [decl.param("p", "relation", G_T)], outputs: [decl.out("left", G_T, opd("p")), decl.out("right", G_T, opd("p"))] }));
export const ECHO_IFACE = iface([decl.param("p", "relation", G_T)], [], [port("left", G_T), port("right", G_T)]);
export const ECHO_IMPORT = imp("echo", sha(ECHO), ECHO_IFACE);
export const echoCall = (selected: readonly string[]) => decl.ins("copy", call("echo", [arg("p", "relation", opd("grants"))], [], selected));

// ---------------------------------------------------------------------------------------------
// Arguments (§22): seed f, roles quotes and uses, the seven grants of discovery §19, K and role.

const { f, a, b, c, d } = REF as Record<"f" | "a" | "b" | "c" | "d", string>;
export { f, a, b, c, d };
export const grantRow = ([ref, signers, target]: readonly [string, readonly string[], string]) => ar(bs(ref), ar(...signers.map(bs)), bs(target));
/** The grants relation holding the original rows `rows` (positions in discovery §19's G), kept in typed order. */
export const grantsHex = (rows: readonly number[] = [0, 1, 2, 3, 4, 5, 6]) => ar(G_T, ar(...rows.map((i) => grantRow(G_ROWS[i]!))));
export const refsHex = (...xs: string[]) => ar(I_T, ar(...xs.map((x) => ar(bs(x)))));
export const rolesHex = (roles: readonly string[] = ["quotes", "uses"]) => ar(R_T, ar(...roles.map((r) => ar(tx(r)))));
export const keyHex = (k: string) => ar("07", bs(k));
export const textHex = (t: string) => ar("02", tx(t));
export const PARAM_NAMES = ["D", "roles", "grants", "K", "role"] as const;

/** §23's masks: grants 0, 1, 2 and 5 always; bits 0, 1 and 2 add grants 3, 4 and 6. Typed order is kept. */
export const maskRows = (mask: number) => [0, 1, 2, 3, 4, 5, 6].filter((i) => [0, 1, 2, 5].includes(i) || (i === 3 && (mask & 1) !== 0) ||
  (i === 4 && (mask & 2) !== 0) || (i === 6 && (mask & 4) !== 0));

export interface AccordRun {
  /** u = (L,R) unless "RL". */
  readonly S?: "LR" | "RL";
  readonly role?: "uses" | "quotes";
  /** The Key bound to K. */
  readonly key?: string;
  /** Original grant rows kept, in order. */
  readonly grants?: readonly number[];
  readonly D?: readonly string[];
  readonly roles?: readonly string[];
  readonly vary?: Vary;
  readonly program?: string;
  readonly children?: readonly string[];
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const argHexes = (o: AccordRun = {}): string[] => [
  refsHex(...(o.D ?? [f])), rolesHex(o.roles), grantsHex(o.grants), keyHex(o.key ?? K), textHex(o.role ?? "uses"),
];

/** The two stores of §22 (discovery §16's L and R), each with its own map; `vary` edits them in place. */
export function storesOf(vary?: Vary): Record<"L" | "R", Store> {
  const s: Record<string, Store> = { L: storeOf(L0), R: storeOf(R0) };
  vary?.(s);
  return s as Record<"L" | "R", Store>;
}
/** Table L, R at positions 0 and 1, trust (54, 01). */
export function accordTable(stores: Record<"L" | "R", Store>, log: Call[], armed = { on: false }): ContextColumn[] {
  return [declared(column("L", L0, stores.L, log, armed)), declared(column("R", R0, stores.R, log, armed))];
}
export const slotOf = (S: "LR" | "RL" = "LR") => (S === "LR" ? [0, 1] : [1, 0]);

export function accordInputs(o: AccordRun = {}): RetainInputs {
  const stores = storesOf(o.vary);
  const args = argHexes(o);
  return {
    selection: () => selectionOf(o.program ?? ACCORD, o.children ?? []),
    args: () => PARAM_NAMES.map((name, i) => [name, valueOf(args[i]!)] as const),
    answers: o.answers ?? ["keep"],
    candidates: o.candidates ?? ["causes", "decisions"],
    table: (log) => accordTable(stores, log as Call[]),
    assignments: [["u", slotOf(o.S)]],
  };
}
/** Retain one Accord run. */
export const accordRun = (o: AccordRun = {}): Retained => retain(accordInputs(o));

/** The six items of one retained success, hex. */
export interface Items6 { answer: string; candidates: string; invocation: string; evaluation: string; basis: string; replay: string }
export function itemsOf(p: Retained): Items6 {
  const r = p.r;
  assert.ok(r.outcome.ok, `a success, not ${r.outcome.ok ? "" : `${r.outcome.reason} ${JSON.stringify(r.outcome.site)}`}`);
  const local = encodeObservation(r.outcome.observation);
  return {
    answer: hex(resultBytes(projectResult(local))), candidates: hex(resultBytes(local)),
    invocation: hex(rootBindingBytes(replayRecordRoot(r.record!))), evaluation: hex(replayItemBytes(replayRecordEvaluation(r.record!))),
    basis: hex(basisBytes(r.basis!)), replay: hex(replayItemBytes(replayRecordReplay(r.record!))),
  };
}
export const claimOfItems = (x: Items6): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
/** Verify with every original route closed, on the recipient's own (L,R) holdings, possibly changed. */
export function verifyAccord(claim: Claim, o: AccordRun = {}, recipient?: Recipient): Verified {
  const stores = storesOf(o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...accordInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

/** The column metadata of L and R (§22): ASCII sources, boundary 01, no cutoffs, trust (54, 01). */
export const COLUMNS = (["L", "R"] as const).map((name) => ({
  name, source: Buffer.from(name, "ascii"), boundary: Uint8Array.of(1), cutoffs: [], trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
}));
/** The invocation by the hand root encoder: five arguments, keep (output 0), causes and decisions (1, 2). */
export const handInvocation = (o: AccordRun = {}) => handRoot({
  program: o.program ?? ACCORD, args: argHexes(o).map(valueOf), outputs: [0], candidates: [1, 2], at: null, columns: COLUMNS, slots: [slotOf(o.S)],
});

// ---------------------------------------------------------------------------------------------
// The hand model (discovery §§8, 16, 18 and 20; replay §§22–23), from the fixture data alone

type Letter = "f" | "a" | "b" | "c" | "d";
const LETTERS: readonly Letter[] = ["f", "a", "b", "c", "d"];
const letterOf = (h: string) => LETTERS.find((l) => REF[l] === h)!;
const refOrder = (x: string, y: string) => Buffer.compare(unhex(x), unhex(y));
/** The Ref of a Pointer target, or null for any other variant (an Occurrence): extract(6, …). */
const refTarget = (target: string): Letter | null => LETTERS.find((l) => clean(tg.ref(REF[l]!)) === clean(target)) ?? null;

/** One row of pointers(n)'s union in S: authored position, role, Ref target or null, and the stores contributing it, in S order. */
export interface SourceRow { readonly position: number; readonly role: string; readonly target: Letter | null; readonly copies: readonly ("L" | "R")[] }
/**
 * The union of pointers(n) over S: each holder answers every pointer of n in Pointer order (context
 * None first, then context, then position); equal rows from L and R merge with both copies kept.
 */
export function sourceUnion(n: Letter, S: "LR" | "RL" = "LR"): SourceRow[] {
  const order: ("L" | "R")[] = S === "LR" ? ["L", "R"] : ["R", "L"];
  const holders = order.filter((s) => (s === "L" ? L0 : R0).holds.includes(n));
  if (holders.length === 0) return [];
  return SPEC[n]!.pointers.map(([role, target, ctx], position) => ({ role, target: refTarget(target), ctx, position }))
    .sort((x, y) => pointerOrder({ pos: x.position, ctx: x.ctx }, { pos: y.position, ctx: y.ctx }))
    .map((x) => ({ position: x.position, role: x.role, target: x.target, copies: holders }));
}

export interface SiteModel {
  readonly source: Letter;
  readonly target: Letter;
  /** By union row i: its authored position, key (target Ref letter or null), group and hits, as positions in the bound grants. */
  readonly rows: readonly { readonly position: number; readonly key: Letter | null; readonly group: readonly number[]; readonly hits: readonly number[]; readonly copies: number }[];
  readonly combinations: readonly (readonly [number, number])[];
  readonly disposition: "suppress" | "dispute";
}
export interface Model {
  /** Pairs in encounter order. */
  readonly pairs: readonly SiteModel[];
  readonly visits: readonly Letter[];
  /** Source reads by Ref in first-need order. */
  readonly reads: readonly Letter[];
  readonly stands: Readonly<Record<Letter, boolean>>;
  readonly effective: readonly boolean[];
  readonly survivors: string;
  readonly causes: string;
  readonly decisions: string;
  readonly tested: number;
  readonly hits: number;
  readonly copies: number;
}

/**
 * §22's rule by hand on f's graph. Pairs: a → f and b → f (from the incoming answers at f), c → a, c → b
 * and d → c. Each is judged on the union of pointers(source): E = extract(6, p.target) on every row i;
 * the group of i is every bound grant j with Some(target_j) = E, in relation order; (i, j) is a hit iff
 * g.ref = source, g.target = target, p.role = role and the Key ∈ g.sourceSigners. Any hit suppresses;
 * otherwise the fallback disputes. Every decision is admitted, so all five Refs are visited. Standing:
 * nothing cites d, so d stands; c falls iff d → c suppresses; a or b falls iff c stands and suppresses
 * it; f falls iff a standing a or b suppresses it. A decision acts iff its source stands.
 */
export function model(o: AccordRun = {}): Model {
  const S = o.S ?? "LR";
  const role = o.role ?? "uses";
  const key = o.key ?? K;
  const kept = (o.grants ?? [0, 1, 2, 3, 4, 5, 6]).map((i) => G_ROWS[i]!);
  const order: [Letter, Letter][] = S === "LR"
    ? [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]]
    : [["b", "f"], ["a", "f"], ["c", "b"], ["c", "a"], ["d", "c"]];
  let tested = 0;
  let hits = 0;
  let copies = 0;
  const pairs = order.map(([source, target]): SiteModel => {
    const combos: [number, number][] = [];
    const rows = sourceUnion(source, S).map((row, i) => {
      const group: number[] = [];
      const h: number[] = [];
      kept.forEach(([gRef, signers, gTarget], j) => {
        if (row.target === null || gTarget !== REF[row.target]) return;
        group.push(j);
        tested += 1;
        if (gRef === REF[source] && gTarget === REF[target] && row.role === role && signers.includes(key)) {
          h.push(j);
          combos.push([i, j]);
          hits += 1;
          copies += row.copies.length;
        }
      });
      return { position: row.position, key: row.target, group, hits: h, copies: row.copies.length };
    });
    return { source, target, rows, combinations: combos, disposition: combos.length > 0 ? "suppress" : "dispute" };
  });
  const decision = (s: Letter, t: Letter) => pairs.find((p) => p.source === s && p.target === t)!.disposition;
  const stands = {} as Record<Letter, boolean>;
  stands.d = true;
  stands.c = !(stands.d && decision("d", "c") === "suppress");
  stands.a = !(stands.c && decision("c", "a") === "suppress");
  stands.b = !(stands.c && decision("c", "b") === "suppress");
  stands.f = !((stands.a && decision("a", "f") === "suppress") || (stands.b && decision("b", "f") === "suppress"));
  const effective = pairs.map((p) => stands[p.source]);
  // Outputs in typed order (01 §2): Refs by octets; records field by field in name order; Sets as
  // ascending sequences, a proper prefix first; Text by octets; false before true.
  const seq = (x: readonly string[], y: readonly string[]) => {
    for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
      const k = refOrder(x[i]!, y[i]!);
      if (k !== 0) return k;
    }
    return x.length - y.length;
  };
  const causeRows = LETTERS.map((t) => {
    const by = (disp: string) => pairs.filter((p, i) => p.target === t && effective[i] && p.disposition === disp).map((p) => REF[p.source]!).sort(refOrder);
    return [REF[t]!, by("suppress"), by("dispute")] as [string, string[], string[]];
  }).sort((x, y) => seq(x[2], y[2]) || seq(x[1], y[1]) || refOrder(x[0], y[0]));
  const decisionRows = pairs.map((p, i) => [REF[p.source]!, REF[p.target]!, p.disposition, effective[i]!] as [string, string, string, boolean])
    .sort((x, y) => Buffer.compare(Buffer.from(x[2]), Buffer.from(y[2])) || Number(x[3]) - Number(y[3]) || refOrder(x[0], y[0]) || refOrder(x[1], y[1]));
  return {
    pairs, visits: S === "LR" ? ["f", "a", "b", "c", "d"] : ["f", "b", "a", "c", "d"], reads: S === "LR" ? ["a", "b", "c", "d"] : ["b", "a", "c", "d"],
    stands, effective, survivors: survivorsHex(stands.f ? [f] : []), causes: causesHex(causeRows), decisions: decisionsHex(decisionRows),
    tested, hits, copies,
  };
}
/** The decisions row of each pair in encounter order, by the model's typed order. */
export function decisionRows(m: Model): number[] {
  const rows = m.pairs.map((p, i) => [REF[p.source]!, REF[p.target]!, p.disposition, m.effective[i]!] as const);
  const sorted = [...rows].sort((x, y) => Buffer.compare(Buffer.from(x[2]), Buffer.from(y[2])) || Number(x[3]) - Number(y[3]) ||
    refOrder(x[0], y[0]) || refOrder(x[1], y[1]));
  return rows.map((r) => sorted.indexOf(r));
}
export { letterOf };

// ---------------------------------------------------------------------------------------------
// The evaluation by hand (15 §§1–2): the 28 strict entries of the full lab

/** The stipulated evidence of one entry of ./rows-fixture.ts with its two deterministic author proofs. */
const evidenceOf = (q: string, resp: string) => {
  const ev = stipulated(q, resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
/** Every entry the full Accord run demands: both incoming roles at all five Refs in L and R, and pointers(a..d) in L and R. */
export function accordUses(): Use[] {
  const out: Use[] = [];
  for (const [name, h] of [["L", L0], ["R", R0]] as [string, Holdings][]) {
    for (const t of LETTERS) {
      for (const role of ["quotes", "uses"]) {
        const q = qIn(h, role, REF[t]!);
        out.push(coveredUse(name, q, evidenceOf(q, incomingAt(h, role, REF[t]!).resp)));
      }
    }
    for (const t of ["a", "b", "c", "d"] as Letter[]) {
      const q = qPtr(h, REF[t]!);
      out.push(coveredUse(name, q, evidenceOf(q, pointersAt(h, t).resp)));
    }
  }
  return out;
}
export const handEvaluation = (invocation: string) =>
  evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [["L", "01"], ["R", "01"]], uses: accordUses() }));
/** The empty answers among the 28 (an incoming answer with no pointer or a pointers answer of an unheld body). */
export function emptyAnswers(): number {
  let n = 0;
  for (const h of [L0, R0]) {
    for (const t of LETTERS) for (const role of ["quotes", "uses"]) if (incomingAt(h, role, REF[t]!).bodies.length === 0) n += 1;
    for (const t of ["a", "b", "c", "d"]) if (!h.holds.includes(t)) n += 1;
  }
  return n;
}
export { BODY };
