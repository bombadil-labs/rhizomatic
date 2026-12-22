// Hand derivation for slice 4.33 (docs/alg2/4-33-symbolic-refusals.md): the 32 cases of
// vectors/alg2/result-bytes.md §17, their outcomes, items and the callbacks of this witness's plan.
// This module imports nothing from the witness or from a fixture that does, so the child of
// ./symbolic.test.ts can load it before any module hook. A separate Python encoder gave the same
// five items, column and entry total before the witness ran any case.
//
// The derivation, for the Rust export. Sections 1 to 4 are portable. Section 5 is this witness's
// own schedule (09 §6): another witness may issue any prefix from the exposing response through the
// full closure and must agree only on the outcome.
//
// 1. The order of use. One at Withdraw runs, in declaration order and with calls in place, the
//    instructions below. The numbers are the questions of coverage §6.
//      1/0  body O1 in R              0        1/1  proof O1 in R             1
//      2    pointers O1 in R          2        7    pointers E in E           3
//      13   incoming at E, at O1 in M 5,4      18   bodies b,a in M           8,6
//      19   proofs b,a in M           9,7
//      24   the correction over (M,A), in visit order
//             b incoming              13,16
//             n → b fields            10,19 body n · 11,20 proof n · 8,18 body b
//             a incoming              12,15
//             n incoming              14,17
//    Refs order as b < a < n (b6…, d3…, ed…), so D = {b,a} is visited b first. Question 8 was
//    already asked at 18: 22 uses, 21 distinct questions.
// 2. Which bodies arrive where. At 13 both answers carry a and b. At 18 come b and a, at 19 again
//    b and a. At 24 question 13 carries n, and 10 and 11 carry n again. Every archive answer is
//    empty. b's header is reused from 8, and no answer at 24 carries a.
//    - a with b: the first instruction holding both is 13. identity-conflict at T13.
//    - n with b, n with a: b and a are known since 13, n first arrives at 24 with question 13.
//      identity-conflict at T24. The second pair needs the comparison across instructions, since
//      a's body never arrives at 24.
//    A conflict outranks incomplete inside one instruction (08 §5), so a missing 16 or 17 at 24
//    changes nothing. Neither is asked before 24, so a conflict at 13 never meets them.
// 3. The other outcomes. Question 1 is asked by instruction 1 of the policy, called at 1:
//    withholding it gives incomplete at T1/T1 before a or b arrives. With 16 or 17 withheld and
//    distinct addresses, 24 completes its closure and gives incomplete. The rule has no matching
//    form, so a missing 16 does not stop M's answer 13 from deciding n → b.
//    The graph. J claims n and b and proves n, so test 1 selects suppress: n → b. The original groups are
//    b: {n suppress}, a: {}, n: {}. That graph is acyclic: n and a stand, b falls, and One
//    alerts on a alone. With b → n added as a dispute both pairs are admitted (08 §3). Neither
//    b nor n has all its sources judged, whatever the dispositions: cycle at T24. The extra pair
//    exists only once standing asks for n's group, so any earlier failure hides it.
// 4. The bytes. A refusal item is (12 §1)
//      86 · 71 "rhizomatic.result" · 02 · 69 "preview.1" · 67 "refusal"    1+18+1+10+8 = 38
//      the reason: 65 "cycle" 6 · 6a "incomplete" 11 · 71 "identity-conflict" 18
//      the site: one array head, then 82 6c "instructions" and the ordinal, 1+13+1 = 15 each
//        (1, 13 and 24: only 24 needs 18 18, so its step takes 16).
//    incomplete T1/T1 38+11+1+30 = 80 · identity-conflict T13 38+18+1+15 = 72 and T24 73 ·
//    incomplete T24 38+11+1+16 = 66 · cycle T24 38+6+1+16 = 61.
//    One level: 8 × 80 + 6 × 72 + 12 × 73 + 4 × 66 + 61 = 640+432+876+264+61 = 2,273 octets in
//    31 items. The 32nd case is the success.
// 5. This witness's plan. It finishes a batch and then stops at a known conflict: after the six
//    questions through 13, or after the twelve through 13,16 at 24. An ordinary failure waits for
//    the closure: all 21. A missing 1 stops after two. One level uses
//      own addresses 3 × (21+21) + 2+2 = 130 · n with b 3 × (12+12) + 4 = 76 · n with a 76 ·
//      a with b 3 × (6+6) + 4 = 40, in all 322 entries.
//    Each new question costs one pins, one answer and two evidence lookups (observation, receipt).

import { createHash } from "node:crypto";

export const LEVELS = ["answer", "candidates", "basis", "replay"] as const;
export type Level = (typeof LEVELS)[number];

export type Name = "a" | "b" | "n";
/** The Refs of handoff §1. */
export const REF: Record<Name, string> = {
  a: "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86",
  b: "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576",
  n: "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a",
};

export interface Refusal {
  readonly reason: "identity-conflict" | "incomplete" | "cycle";
  readonly site: readonly (readonly ["instructions", number])[];
}
const T = (...ks: number[]) => ks.map((k) => ["instructions", k] as const);
const POLICY: Refusal = { reason: "incomplete", site: T(1, 1) };
const CONFLICT_13: Refusal = { reason: "identity-conflict", site: T(13) };
const CONFLICT_24: Refusal = { reason: "identity-conflict", site: T(24) };
const INCOMPLETE_24: Refusal = { reason: "incomplete", site: T(24) };
const CYCLE_24: Refusal = { reason: "cycle", site: T(24) };

// ---------------------------------------------------------------------------------------------
// Bytes

export const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const head = (major: number, n: number) => (n < 24 ? [(major << 5) | n] : [(major << 5) | 24, n]);
const text = (s: string) => [...head(3, s.length), ...Buffer.from(s, "ascii")];
/** The complete item of one refusal, by hand. */
export const itemOf = (r: Refusal): Buffer => Buffer.from([
  ...head(4, 6), ...text("rhizomatic.result"), ...head(0, 2), ...text("preview.1"), ...text("refusal"), ...text(r.reason),
  ...head(4, r.site.length), ...r.site.flatMap(([s, k]) => [...head(4, 2), ...text(s), ...head(0, k)]),
]);

/** The five published items of §17. */
export const PINNED: readonly (readonly [Refusal, number, string])[] = [
  [POLICY, 80, "eeaf89a36447b9d5b0ba10d944bfa6835ace7ab85bfaf6ea72328b7c6a5278a5"],
  [CONFLICT_13, 72, "a1e2aefe5a165faeab8b8ab6511e24b7baff520a48812c6103cb1c8e0add1521"],
  [CONFLICT_24, 73, "c58f6860ee943561db41187e2a644d77395f2d8584d17084deac926d50dced6c"],
  [INCOMPLETE_24, 66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"],
  [CYCLE_24, 61, "3d031f8b8414cdb8426261ac43f869e7d40db3ddac94ca17061728595f3614ed"],
];
export const COLUMN = { items: 31, octets: 2_273, digest: "a327f2536f6a809f3f62d3ec97cf2640f60e9e7ba1ecf96aec499a6f23c52e74" } as const;

// ---------------------------------------------------------------------------------------------
// The success: handoff §§3 and 4, replay §19

export const ANSWER = [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"] as const;
export const CANDIDATES = [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"] as const;
export const BASIS = [7_480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"] as const;
export const EVALUATION = [11_856, "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492"] as const;
export const REPLAY = [98, "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126"] as const;
/** The root that each entry returns. runBasis returns none, so its level is checked in the execution decision alone. */
export const INVOCATION: Record<Exclude<Level, "basis">, readonly [number, string]> = {
  answer: [461, "737d8a9b2124cc5e26d67fe43c03dd44cdf6c262560aade6d847387f2cbac3ec"],
  candidates: [465, "80adfc6a9be641b1ee23a3f1208f110925e7a88e9632809524b0064dd98ff2c9"],
  replay: [461, "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c"],
};

// ---------------------------------------------------------------------------------------------
// The grid of §17, in enumeration order

export type Comparison = "own" | "n with b" | "n with a" | "a with b";
export type Withheld = null | 16 | 17 | 1;
export interface Case {
  readonly name: string;
  readonly comparison: Comparison;
  readonly withheld: Withheld;
  /** Supply b → n as a dispute when standing asks for n's group. */
  readonly extra: boolean;
  readonly expected: "ok" | Refusal;
  /** The batches this witness finishes. */
  readonly batches: number;
}
export const COMPARISONS: readonly Comparison[] = ["own", "n with b", "n with a", "a with b"];
/** The pair of unequal bodies put at one address: [the body filed elsewhere, the address it takes]. */
export const PAIR: Record<Exclude<Comparison, "own">, readonly [Name, Name]> = { "n with b": ["n", "b"], "n with a": ["n", "a"], "a with b": ["a", "b"] };

/** Program bytes §13 at Withdraw: the batches in execution order, by question number. */
export const BATCHES: readonly (readonly number[])[] = [
  [0], [1], [2], [3], [5, 4], [8, 6], [9, 7], [13, 16], [10, 19, 11, 20, 8, 18], [12, 15], [14, 17],
];
const [POLICY_STOP, LINKS, WITNESS, ALL] = [2, 5, 8, 11] as const;

/** §17's table, row by row. */
function expect(comparison: Comparison, withheld: Withheld, extra: boolean): Pick<Case, "expected" | "batches"> {
  if (withheld === 1) return { expected: POLICY, batches: POLICY_STOP };
  switch (comparison) {
    case "a with b": return { expected: CONFLICT_13, batches: LINKS };
    case "n with b": case "n with a": return { expected: CONFLICT_24, batches: WITNESS };
    case "own": return { expected: withheld !== null ? INCOMPLETE_24 : extra ? CYCLE_24 : "ok", batches: ALL };
  }
}
export const nameOf = (comparison: Comparison, withheld: Withheld, extra: boolean) =>
  `${comparison}, ${withheld === null ? "nothing" : withheld} withheld, ${extra ? "extra pair" : "original graph"}`;
export const GRID: readonly Case[] = COMPARISONS.flatMap((comparison) => ([null, 16, 17, 1] as const).flatMap((withheld) =>
  [false, true].map((extra): Case => ({ name: nameOf(comparison, withheld, extra), comparison, withheld, extra, ...expect(comparison, withheld, extra) }))));

/** The questions a case asks for the first time, batch by batch, and its logical uses. */
export function planOf(c: Case): { readonly fresh: number[][]; readonly entries: number[]; readonly uses: number } {
  const asked = BATCHES.slice(0, c.batches);
  const seen = new Set<number>();
  const fresh = asked.map((qs) => qs.filter((q) => !seen.has(q) && (seen.add(q), true)));
  return { fresh, entries: fresh.flat(), uses: asked.flat().length };
}

/** What a child reports for the given cases at one level, all derived here. Counts only: no item leaves the child. */
export function totalsOf(cases: readonly Case[]) {
  const sum = (f: (c: Case) => number) => cases.reduce((t, c) => t + f(c), 0);
  const entries = sum((c) => planOf(c).entries.length);
  const standing = (c: Case) => c.comparison === "own" && c.withheld === null;
  return {
    runs: cases.length,
    successes: sum((c) => (c.expected === "ok" ? 1 : 0)),
    refusals: sum((c) => (c.expected === "ok" ? 0 : 1)),
    octets: sum((c) => (c.expected === "ok" ? 0 : itemOf(c.expected).length)),
    entries, pins: entries, answers: entries, lookups: 2 * entries,
    comparisons: cases.length,
    conflicts: sum((c) => (c.expected !== "ok" && c.expected.reason === "identity-conflict" ? 1 : 0)),
    standings: sum((c) => (standing(c) ? 1 : 0)),
    groups: sum((c) => (standing(c) ? 3 : 0)),
    extras: sum((c) => (standing(c) && c.extra ? 1 : 0)),
  };
}
export type Totals = ReturnType<typeof totalsOf>;
