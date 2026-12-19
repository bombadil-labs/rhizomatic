// Hand fixtures for slice 3.55 (docs/alg2/3-55-rule-items.md): Reasons of vectors/alg2/replay.md §34,
// its reordered edit and the other-arm control, assembled by the hand encoders of ./hand.ts and
// ./policy-fixture.ts from the notation that §34 prints, and an independent hand model of every
// evaluation inside the rule (§§34–35) derived from the fixture data of ./rows-fixture.ts (bodies,
// holdings and grant rows) alone. No witness code builds an expected value here.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - Source unions (discovery §§8, 18). a's pointers are uses f (0), uses f (1), quotes f with context
//   "c" (2) and uses Occurrence(f, 0) (3). Pointer order puts context None first, so a's union rows
//   carry authored positions 0, 1, 3, 2; row 2 targets an Occurrence (key None). b has one row
//   (quotes f), c two (uses a, uses b) and d one (uses c). Both stores hold a, so every row of a has
//   copies in L and R; L alone holds c and R alone holds b and d.
// - Incoming members (4.13). The members of (s, t) are the pointers of s that target Ref(t) with role
//   quotes or uses, in Pointer order: a → f has authored positions 0, 1, 2, i.e. union rows 0, 1, 3.
//   Every other pair has one member, union row 0 of its source, except c → b, whose member is c's
//   row 1.
// - C (correlate). E = [extract(6, p.target)] and F = [Some(g.target)] are one-element Lists, so the
//   group of union row i is every grant whose target equals the Ref target of i; an Occurrence or a
//   Ref with no grant (c) misses. The predicate's Set holds, in written order, sourceOK (g.ref =
//   pair.source), targetOK (g.target = pair.target), role (p.role = role) and signerOK (K ∈
//   g.sourceSigners); the edit swaps targetOK and signerOK.
// - M and P. Their Set holds role then same (extract(6, p.target) = Some(pair.target)). Every member
//   targets Ref(t), so same is true at M; at P it is true exactly on rows targeting Ref(t).
// - X (exists). E = {pair.source}, F = {g.ref}: the group is every grant whose ref is the pair's
//   source, in grant order. Its Set holds targetOK then signerOK.
// - Outer tests. Test 0's Set is [C, no]: {false, true} when C has a hit, else {false}. Test 1 is
//   if(no, member(yes, {M, P, X}), member(yes, {})): the Set at [2, 2] is skipped and the empty Set
//   at [3, 2] runs. In the other-arm control the condition is yes: [2, 2] runs with the three site
//   Bools and [3, 2] is skipped.
// - Work (rule steps). Test 0: member, yes, Set, C, no = 5. Test 1: if, no, member, yes, Set = 5. C
//   E = list, extract, field, field, row = 5; C F = list, some, field, row = 4; X E = Set, field, row
//   = 3; X F = 3. checks(...) adds not, member, no and Set = 4 to its items: sourceOK and targetOK 7
//   each, role and signerOK 5 each, same 9. So C 28, M and P 18, X 16.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { X, opd } from "./policy-fixture.ts";
import { G_ROWS, J, K, REF, SPEC, tg } from "./rows-fixture.ts";
import { accord, EXTRACT_E, ar, clean, tx, unhex, sha, type AccordRun } from "./accord-fixture.ts";
import { pointerOrder } from "./rows-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Reasons (§34)

const ctor = (tag: "list" | "set", type: string, items: readonly string[]) => ar(tx(tag), type, ar(...items));
const f2 = (a: string, b: string) => X.field(X.field(X.row, a), b);
export const NO = X.literal("00", "f4");
export const YES = X.literal("00", "f5");
export const KEY = EXTRACT_E;
export const SAME = X.bin("eq", KEY, X.some(f2("pair", "target")));
export const ROLE = X.bin("eq", f2("p", "role"), X.param("role"));
export const SOURCE_OK = X.bin("eq", f2("g", "ref"), f2("pair", "source"));
export const TARGET_OK = X.bin("eq", f2("g", "target"), f2("pair", "target"));
export const SIGNER_OK = X.bin("member", X.param("K"), f2("g", "sourceSigners"));
/** checks(A, …) = not(member(no, Set(Bool){A, …})). */
export const checks = (...xs: readonly string[]) => X.not(X.bin("member", NO, ctor("set", "00", xs)));
const OPT_REF = ar("0b", "06");
export const C_FORM = (order: "original" | "edited" = "original") => ar(tx("correlate"), opd("grants"), ctor("list", OPT_REF, [KEY]),
  ctor("list", OPT_REF, [X.some(X.field(X.row, "target"))]),
  order === "original" ? checks(SOURCE_OK, TARGET_OK, ROLE, SIGNER_OK) : checks(SOURCE_OK, SIGNER_OK, ROLE, TARGET_OK));
export const M_FORM = ar(tx("matching"), checks(ROLE, SAME));
export const P_FORM = ar(tx("pointer"), checks(ROLE, SAME));
export const X_FORM_OVER = (A: string) => ar(tx("exists"), opd(A), ctor("set", "06", [X.field(X.row, "source")]), ctor("set", "06", [X.field(X.row, "ref")]),
  checks(TARGET_OK, SIGNER_OK));
export const X_FORM = ar(tx("exists"), opd("grants"), ctor("set", "06", [X.field(X.row, "source")]), ctor("set", "06", [X.field(X.row, "ref")]),
  checks(TARGET_OK, SIGNER_OK));
export interface ReasonsOptions {
  readonly order?: "original" | "edited";
  /** The relation X reads: grants in Reasons. */
  readonly xOver?: string;
  /** The condition of test 1's if: no in Reasons, yes in the other-arm control. */
  readonly arm?: "no" | "yes";
}
export const TEST0 = (o: ReasonsOptions = {}) => X.bin("member", YES, ctor("set", "00", [C_FORM(o.order), NO]));
export const TEST1 = (o: ReasonsOptions = {}) =>
  X.if(o.arm === "yes" ? YES : NO, X.bin("member", YES, ctor("set", "00", [M_FORM, P_FORM, o.xOver === undefined ? X_FORM : X_FORM_OVER(o.xOver)])), X.bin("member", YES, ctor("set", "00", [])));
export const REASONS_RULE = (o: ReasonsOptions = {}) => ar(ar(ar(TEST0(o), tx("suppress")), ar(TEST1(o), tx("ignore"))), tx("dispute"));
export const reasons = (o: ReasonsOptions = {}) => accord({ rule: REASONS_RULE(o) });

export const REASONS = reasons();
export const EDITED = reasons({ order: "edited" });
export const OTHER_ARM = reasons({ arm: "yes" });
export const PINS = {
  reasons: [1401, "67f5bd3fd51c1033bcbe473aa78a29850eaadc3ca38cf492c2fa74753a63045b"],
  edited: [1401, "60932df0884bd3ace44be013b3007c3fa3170a5ce1bf82be0b1c6c74f46bf601"],
  other: [1401, "887f0a4b1d00d999d721b505770ca6357baef2f53660473d75f72d9796bba884"],
} as const;
/** The published vector file, read as data. */
export const REASONS_FILE = readFileSync(fileURLToPath(new URL("../../vectors/alg2/reasons.cbor", import.meta.url))).toString("hex");
export { clean, sha, unhex };

// ---------------------------------------------------------------------------------------------
// The hand model of every evaluation (§§34–35)

type Letter = "f" | "a" | "b" | "c" | "d";
const LETTERS: readonly Letter[] = ["f", "a", "b", "c", "d"];
/** The Ref letter of a pointer target, or null for an Occurrence. */
const refLetter = (target: string): Letter | null => LETTERS.find((l) => clean(target) === clean(tg.ref(REF[l]!))) ?? null;

export interface UnionRow { readonly position: number; readonly role: string; readonly target: Letter | null }
/** pointers(n) in S, in Pointer order (context None first, then context, then position). Both stores answer alike. */
export function unionOf(n: Letter): UnionRow[] {
  return SPEC[n]!.pointers.map(([role, target, ctx], position) => ({ role, target: refLetter(target), ctx, position }))
    .sort((x, y) => pointerOrder({ pos: x.position, ctx: x.ctx }, { pos: y.position, ctx: y.ctx }))
    .map(({ position, role, target }) => ({ position, role, target }));
}

/** One evaluation: its coordinates and the Bool items of its Set in written order. */
export interface Evaluation { readonly at: readonly number[]; readonly items: readonly boolean[] }
export interface PairModel {
  readonly source: Letter;
  readonly target: Letter;
  /** Test 0's items: C's Bool, then no. */
  readonly test0: readonly boolean[];
  /** The four site Bools of the rule in flat order: C, M, P, X. */
  readonly sites: readonly boolean[];
  readonly C: readonly Evaluation[];
  readonly M: readonly Evaluation[];
  readonly P: readonly Evaluation[];
  readonly X: readonly Evaluation[];
  /** C's E coordinates are every union row; its group of row i, and X's group, as full grant positions. */
  readonly union: readonly UnionRow[];
  readonly groupC: readonly (readonly number[])[];
  readonly groupX: readonly number[];
  /** Union row of each member, in member order. */
  readonly members: readonly number[];
  readonly disposition: "suppress" | "ignore" | "dispute";
  /** The supplied grant rows after the mask (3.56): C's F and X's F cover exactly these. */
  readonly grants: number;
}

export interface ReasonsRun extends AccordRun {
  readonly order?: "original" | "edited";
  readonly arm?: "no" | "yes";
  /** The role condition on a pointer's role (3.56): equality with `role` unless given. */
  readonly roleOK?: (role: string) => boolean;
}

/** Every evaluation of one run, from the fixture data alone. */
export function reasonsModel(o: ReasonsRun = {}): PairModel[] {
  const S = o.S ?? "LR";
  const role = o.role ?? "uses";
  const roleOK = o.roleOK ?? ((r: string) => r === role);
  const key = o.key ?? K;
  const kept = (o.grants ?? [0, 1, 2, 3, 4, 5, 6]).map((i) => G_ROWS[i]!);
  const order: [Letter, Letter][] = S === "LR"
    ? [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]]
    : [["b", "f"], ["a", "f"], ["c", "b"], ["c", "a"], ["d", "c"]];
  return order.map(([source, target]) => {
    const union = unionOf(source);
    const src = REF[source]!;
    const tgt = REF[target]!;
    const groupC = union.map((row) => (row.target === null ? [] : kept.flatMap(([, , gt], j) => (gt === REF[row.target!] ? [j] : []))));
    const C: Evaluation[] = [];
    union.forEach((row, i) => {
      for (const j of groupC[i]!) {
        const [gRef, signers, gTarget] = kept[j]!;
        const sourceOK = gRef === src;
        const targetOK = gTarget === tgt;
        const roleItem = roleOK(row.role);
        const signerOK = signers.includes(key);
        C.push({ at: [i, j], items: o.order === "edited" ? [sourceOK, signerOK, roleItem, targetOK] : [sourceOK, targetOK, roleItem, signerOK] });
      }
    });
    const members = union.flatMap((row, i) => (row.target === target && (row.role === "quotes" || row.role === "uses") ? [i] : []));
    const M = members.map((i): Evaluation => ({ at: [i], items: [roleOK(union[i]!.role), true] }));
    const P = union.map((row, i): Evaluation => ({ at: [i], items: [roleOK(row.role), row.target === target] }));
    const groupX = kept.flatMap(([gRef], j) => (gRef === src ? [j] : []));
    const Xs = groupX.map((j): Evaluation => ({ at: [j], items: [kept[j]![2] === tgt, kept[j]![1].includes(key)] }));
    const all = (e: Evaluation) => e.items.every((x) => x);
    const sites = [C.some(all), M.some(all), P.some(all), Xs.some(all)];
    const test1 = o.arm === "yes" ? sites.slice(1).includes(true) : false;
    const disposition = sites[0] ? "suppress" : test1 ? "ignore" : "dispute";
    return { source, target, test0: [sites[0]!, false], sites, C, M, P, X: Xs, union, groupC, groupX, members, disposition, grants: kept.length };
  });
}

/** §35's encoding of one Bool Set from its written items: size, least element and each item's element position. */
export function boolSet(items: readonly boolean[]): number[] {
  if (items.length === 0) throw new Error("§35 writes nonempty Sets only");
  const distinct = [false, true].filter((x) => items.includes(x));
  return [distinct.length, distinct[0] ? 1 : 0, ...items.map((x) => distinct.indexOf(x))];
}

/** §35's positions of one run: per pair test 0's Set, then blocks C, M, P and X. */
export function positionsModel(o: ReasonsRun = {}): number[] {
  const out: number[] = [];
  for (const p of reasonsModel(o)) {
    out.push(...boolSet(p.test0));
    for (const block of [p.C, p.M, p.P, p.X]) {
      out.push(block.length);
      for (const e of block) out.push(...e.at, ...boolSet(e.items));
    }
  }
  return out;
}

/** §23's 64 runs, outermost first. */
export const GRID: AccordRun[] = [];
for (const S of ["LR", "RL"] as const) {
  for (const role of ["uses", "quotes"] as const) {
    for (const key of [J, K]) {
      for (let mask = 0; mask < 8; mask += 1) {
        GRID.push({ S, role, key, grants: [0, 1, 2, 3, 4, 5, 6].filter((i) => [0, 1, 2, 5].includes(i) || (i === 3 && (mask & 1) !== 0) ||
          (i === 4 && (mask & 2) !== 0) || (i === 6 && (mask & 4) !== 0)) });
      }
    }
  }
}

/** §35's published position figures: the full case (325 octets) and the 64-run grids (56 distinct, 17,600 octets). */
export const POSITIONS = {
  full: { original: "06b257ba17f2f48e2a5832f30b6296b6fe9f7a630ab40052c77b23a76e5a3976", edited: "230ea9360cc2799a17db0108e24ff00ade7b09101e05b6bb336cabd73a5f69c7" },
  grid: { original: "6f58ab25272e88a81bf0a96b6757ece06b35d2c6abc4137d81885d0165191339", edited: "7905f9700d9fc13aa99c4f6781a51da03f524e03b9bb6985f35526a1c2640ffc" },
} as const;
