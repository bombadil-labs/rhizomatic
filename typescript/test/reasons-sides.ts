// Slice 3.55 (docs/alg2/3-55-rule-items.md): one shape for the two paths of a rule inspection. A run
// side starts from each decisions row's RuleJudgment (correctionJudgment); a calculation side from
// each decisions row's pair (calculationDecision, then calculationPair). Both name the pair by its
// actual Refs, read from the witness, before any inspection runs. The checker compares every root
// of one pair with the hand model of ./reasons-fixture.ts and rebuilds §35's positions from the
// actual item links alone.

import assert from "node:assert/strict";
import {
  calculationCorrection, calculationCorrelate, calculationCorrelatePointer, calculationDecision, calculationExists, calculationMember, calculationPair,
  calculationSite, calculationSiteItems, calculationSourceRow, calculationTestItems, type BasisCalculation,
} from "../src/calculation.ts";
import { correctionJudgment, correctionSource } from "../src/correct.ts";
import { runCorrection, type ProgramRun } from "../src/program.ts";
import {
  encodeValue, ExpressionWork, inspectJudgment, judgmentCorrelate, judgmentCorrelatePointer, judgmentEntry, judgmentExists, judgmentPair,
  judgmentSiteItems, judgmentSiteKind, judgmentSource, judgmentTestItems, setElement, sourcePointer, type ItemInspection, type RuleJudgment, type RuleRoot,
  type SiteKind, type Value,
} from "../src/value.ts";
import { arrayItems } from "./retain-fixture.ts";
import { HEAD } from "./rows-fixture.ts";
import { ar, bs, clean, hex, REF } from "./accord-fixture.ts";
import { boolSet, type PairModel } from "./reasons-fixture.ts";

type Letter = "f" | "a" | "b" | "c" | "d";
const LETTERS: readonly Letter[] = ["f", "a", "b", "c", "d"];
const enc = (v: Value) => hex(encodeValue(v).bytes);
/** The letter of a Ref payload item bs(ref). */
const letterOfItem = (item: string): Letter => {
  const l = LETTERS.find((x) => bs(REF[x]!) === item);
  assert.ok(l !== undefined, "a known Ref");
  return l;
};
/** Source and target letters of a resolved pair record (endpoint-free: {source, target}). */
export const pairLetters = (pair: Value): [Letter, Letter] => {
  const fields = arrayItems(arrayItems(enc(pair))[4]!);
  return [letterOfItem(fields[0]!), letterOfItem(fields[fields.length - 1]!)];
};
/** The authored position of a Pointer Value (field 1 in name order: context, position, ref, role, target). */
export const authoredPosition = (pointer: Value): number => {
  const n = arrayItems(arrayItems(arrayItems(enc(pointer))[4]!)[1]!);
  assert.equal(n[1], "01", "an integer position");
  return parseInt(n[0]!, 16);
};

/** One pair of one side, reached from its decisions row. */
export interface PairSide {
  readonly decision: number;
  readonly source: Letter;
  readonly target: Letter;
  readonly tests: boolean[];
  readonly winner: number | null;
  readonly kinds: SiteKind[];
  /** Domain sizes from the existing links: source union rows, incoming members and operand rows. */
  readonly sources: number;
  readonly members: number;
  readonly grants: number;
  /** The authored position of source union row i and of member m. */
  sourcePosition(i: number): number;
  memberPosition(m: number): number;
  /** C's group of row i and X's group, as full operand positions. */
  groupC(i: number): number[];
  groupX(): number[];
  test(t: number, meter?: ExpressionWork): ItemInspection<"rule">;
  site(t: number, s: number, root: RuleRoot, at: readonly number[], meter?: ExpressionWork): ItemInspection<"rule"> | null;
}
export interface RuleSide {
  readonly name: string;
  readonly pairs: readonly PairSide[];
}

/** The run side: each decisions row's judgment, in decisions order. */
export function runRuleSide(run: ProgramRun, instance = 0, instruction = 0): RuleSide {
  const step = runCorrection(run, instance, instruction);
  assert.ok(step.executed);
  const k = step.correction;
  const pairs: PairSide[] = [];
  // Decisions rows count up from 0; the first row past the end throws RangeError.
  for (let row = 0; ; row += 1) {
    let j: RuleJudgment | null;
    try {
      j = correctionJudgment(k, row);
    } catch (e) {
      assert.ok(e instanceof RangeError);
      break;
    }
    pairs.push(judgmentSide(j!, row));
  }
  return { name: "run", pairs };
}

/** One judgment, supplied or executed, as a pair side. */
export function judgmentSide(j: RuleJudgment, row: number): PairSide {
  const [source, target] = pairLetters(judgmentPair(j));
  const fields = inspectJudgment(j);
  const kinds = [0, 1].flatMap((t) => Array.from({ length: t === 0 ? 1 : 3 }, (_, s) => judgmentSiteKind(j, t, s)));
  const src = judgmentSource(j)!;
  const c = judgmentCorrelate(j, 0, 0)!;
  return {
    decision: row, source, target, tests: fields.tests, winner: fields.winner, kinds,
    sources: c.sources, members: fields.entries, grants: c.size,
    sourcePosition: (i) => authoredPosition(sourcePointer(src, i)),
    memberPosition: (m) => authoredPosition(judgmentEntry(j, m)),
    groupC: (i) => judgmentCorrelatePointer(j, 0, 0, i).group,
    groupX: () => judgmentExists(j, 1, 2)!.group,
    test: (t, meter) => judgmentTestItems(j, t, meter),
    site: (t, s, root, at, meter) => judgmentSiteItems(j, t, s, root, at, meter),
  };
}

/** The calculation side: each decisions row's pair of correction c. */
export function calculationRuleSide(calc: BasisCalculation, c = 0): RuleSide {
  const n = calculationCorrection(calc, c).pairs;
  return {
    name: "calculation",
    pairs: Array.from({ length: n }, (_, row): PairSide => {
      const e = calculationDecision(calc, c, row);
      const p = calculationPair(calc, c, e);
      const [source, target] = pairLetters(p.pair);
      const site = calculationCorrelate(calc, c, e, 0, 0)!;
      // The actual site kinds of the checked plan (3.56), not the expected ones.
      const kinds = [0, 1].flatMap((t) => Array.from({ length: t === 0 ? 1 : 3 }, (_, s) => calculationSite(calc, c, e, t, s).kind));
      return {
        decision: row, source, target, tests: p.tests, winner: p.winner, kinds,
        sources: site.sources, members: p.members, grants: site.size,
        sourcePosition: (i) => authoredPosition(calculationSourceRow(calc, c, site.read, i).pointer),
        memberPosition: (m) => authoredPosition(calculationMember(calc, c, e, m).pointer),
        groupC: (i) => calculationCorrelatePointer(calc, c, e, 0, 0, i).group,
        groupX: () => calculationExists(calc, c, e, 1, 2)!.group,
        test: (t, meter) => calculationTestItems(calc, c, e, t, meter),
        site: (t, s, root, at, meter) => calculationSiteItems(calc, c, e, t, s, root, at, meter),
      };
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Expected collections, by hand

export const BOOL_SET_T = ar("0d", "00");
const OPT_REF = ar("0b", "06");
/** A standalone Set(Bool) of the distinct written items, false before true. */
export const boolSetHex = (items: readonly boolean[]) =>
  clean(HEAD + BOOL_SET_T + ar(...[false, true].filter((x) => items.includes(x)).map((x) => (x ? "f5" : "f4"))));
/** A one-element List(Option(Ref)): Some(Ref l), or None. */
export const optionListHex = (l: Letter | null) => clean(HEAD + ar("0c", OPT_REF) + ar(l === null ? "80" : ar(bs(REF[l]!))));
/** A one-element Set(Ref). */
export const refSetHex = (h: string) => clean(HEAD + ar("0d", "06") + ar(bs(h)));

/** An inspection that must exist: an AssertionError, not a TypeError, when a root does not open. */
export function opened<T>(ins: T | null, label: string): T {
  assert.ok(ins !== null, `${label}: expected an inspection, got null`);
  return ins;
}

/** §35's encoding of one inspected Bool Set constructor, read from its links alone. */
export function setPositions(ins: ItemInspection, k: number): number[] {
  const site = ins.site(k);
  assert.ok(site.reached && site.elements !== null && site.elements > 0, "a reached nonempty Set");
  // The standalone Bool ends in its payload: f4 for false, f5 for true.
  const least = enc(setElement(ins.collection(k)!, 0)).slice(-2);
  assert.ok(least === "f4" || least === "f5");
  return [site.elements, least === "f5" ? 1 : 0, ...ins.elements(k)];
}

/** Both link directions of one reached constructor agree with its written Bool items. */
export function checkBoolLinks(ins: ItemInspection, k: number, items: readonly boolean[], label: string): void {
  const site = ins.site(k);
  assert.deepEqual([site.kind, site.items, site.reached], ["set", items.length, true], label);
  assert.equal(enc(ins.collection(k)!), boolSetHex(items), label);
  const distinct = [false, true].filter((x) => items.includes(x));
  assert.deepEqual(ins.elements(k), items.map((x) => distinct.indexOf(x)), label);
  distinct.forEach((x, e) => assert.deepEqual(ins.items(k, e), items.flatMap((y, i) => (y === x ? [i] : [])), `${label} element ${e}`));
  assert.deepEqual(setPositions(ins, k), boolSet(items), label);
}

/** Pairs of a side in the model's encounter order, by their actual Refs. */
export function inModelOrder(side: RuleSide, model: readonly PairModel[]): PairSide[] {
  return model.map((p) => {
    const found = side.pairs.filter((x) => x.source === p.source && x.target === p.target);
    assert.equal(found.length, 1, `${side.name}: one decision for ${p.source} → ${p.target}`);
    return found[0]!;
  });
}

/**
 * Check every root of every pair of one side against the hand model and return §35's positions,
 * rebuilt from the actual links alone: each test's Set, every E and F, each predicate in its domain
 * (every reject included) and every in-range nonmember of an exists or correlate group (null).
 */
export function checkSide(side: RuleSide, model: readonly PairModel[], o: { readonly arm?: "no" | "yes" } = {}): number[] {
  const out: number[] = [];
  const pairs = inModelOrder(side, model);
  pairs.forEach((x, e) => {
    const p = model[e]!;
    const label = `${side.name} ${p.source} → ${p.target}`;
    // The hop: the pair, both tests and the four site kinds, before any inspection.
    assert.deepEqual(x.kinds, ["correlate", "matching", "pointer", "exists"], label);
    assert.equal(x.tests[0], p.sites[0], label);
    assert.deepEqual([x.sources, x.members, x.grants], [p.union.length, p.members.length, p.grants], label);
    // Test 0: its Set at [2] holds [C, no].
    const t0 = x.test(0);
    assert.deepEqual([t0.operation, t0.root, t0.position, t0.test, t0.ruleSite, t0.form, t0.coordinates(), t0.count], ["rule", "test", 0, 0, null, null, [], 1], label);
    assert.deepEqual(t0.site(0).path, [2], label);
    checkBoolLinks(t0, 0, p.test0, `${label} test 0`);
    out.push(...setPositions(t0, 0));
    // Test 1: the Set at [2, 2] runs only on the yes arm; the empty Set at [3, 2] only on no.
    const t1 = x.test(1);
    assert.equal(t1.count, 2, label);
    assert.deepEqual([t1.site(0).path, t1.site(1).path, t1.site(0).items, t1.site(1).items], [[2, 2], [3, 2], 3, 0], label);
    if (o.arm === "yes") {
      checkBoolLinks(t1, 0, p.sites.slice(1), `${label} test 1`);
      assert.deepEqual(t1.site(1), { path: [3, 2], kind: "set", items: 0, reached: false, elements: null }, label);
    } else {
      assert.equal(t1.site(0).reached, false, label);
      assert.equal(t1.collection(0), null, label);
      assert.deepEqual(t1.site(1), { path: [3, 2], kind: "set", items: 0, reached: true, elements: 0 }, label);
      assert.equal(enc(t1.collection(1)!), clean(HEAD + BOOL_SET_T + "80"), label);
    }
    // C: every E (misses included), every F, every combination of each group, every nonmember null.
    for (let i = 0; i < x.sources; i += 1) {
      const E = opened(x.site(0, 0, "E", [i]), label);
      assert.deepEqual([E.root, E.form, E.ruleSite, E.coordinates(), E.count, E.site(0).path, E.site(0).kind], ["E", "correlate", 0, [i], 1, [], "list"], label);
      assert.equal(enc(E.collection(0)!), optionListHex(p.union[i]!.target), `${label} C E ${i}`);
      assert.deepEqual(x.groupC(i), p.groupC[i], `${label} group ${i}`);
    }
    const all = Array.from({ length: x.grants }, (_, j) => j);
    for (const j of all) {
      const F = opened(x.site(0, 0, "F", [j]), label);
      assert.deepEqual([F.root, F.coordinates(), F.site(0).kind, F.site(0).items], ["F", [j], "list", 1], label);
      const XF = opened(x.site(1, 2, "F", [j]), label);
      assert.deepEqual([XF.form, XF.site(0).kind], ["exists", "set"], label);
    }
    // Each combination in source union then grant order, from the actual groups.
    const cs: [number, number][] = [];
    for (let i = 0; i < x.sources; i += 1) for (const j of x.groupC(i)) cs.push([i, j]);
    assert.deepEqual(cs, p.C.map((ev) => ev.at), label);
    out.push(cs.length);
    cs.forEach(([i, j], n) => {
      const ins = opened(x.site(0, 0, "predicate", [i, j]), label);
      assert.deepEqual([ins.coordinates(), ins.count, ins.site(0).path], [[i, j], 1, [1, 2]], label);
      checkBoolLinks(ins, 0, p.C[n]!.items, `${label} C (${i},${j})`);
      out.push(i, j, ...setPositions(ins, 0));
    });
    for (let i = 0; i < x.sources; i += 1) {
      const group = x.groupC(i);
      for (const j of all) if (!group.includes(j)) assert.equal(x.site(0, 0, "predicate", [i, j]), null, `${label} C nonmember (${i},${j})`);
    }
    // M: each member in member order, written as its source union row by authored position.
    out.push(x.members);
    for (let m = 0; m < x.members; m += 1) {
      const ins = opened(x.site(1, 0, "predicate", [m]), label);
      const ev = p.M[m]!;
      checkBoolLinks(ins, 0, ev.items, `${label} M ${m}`);
      const rows = Array.from({ length: x.sources }, (_, i) => i).filter((i) => x.sourcePosition(i) === x.memberPosition(m));
      assert.deepEqual(rows, ev.at, `${label} member ${m}`);
      out.push(rows[0]!, ...setPositions(ins, 0));
    }
    out.push(x.sources);
    for (let i = 0; i < x.sources; i += 1) {
      const ins = opened(x.site(1, 1, "predicate", [i]), label);
      checkBoolLinks(ins, 0, p.P[i]!.items, `${label} P ${i}`);
      out.push(i, ...setPositions(ins, 0));
    }
    // X: its E on the pair, then each member of the group for the pair's source.
    const XE = opened(x.site(1, 2, "E", []), label);
    assert.equal(enc(XE.collection(0)!), refSetHex(REF[p.source]!), label);
    assert.deepEqual(x.groupX(), p.groupX, label);
    const gx = x.groupX();
    out.push(gx.length);
    gx.forEach((j, n) => {
      const ins = opened(x.site(1, 2, "predicate", [j]), label);
      checkBoolLinks(ins, 0, p.X[n]!.items, `${label} X ${j}`);
      out.push(j, ...setPositions(ins, 0));
    });
    for (const j of all) if (!gx.includes(j)) assert.equal(x.site(1, 2, "predicate", [j]), null, `${label} X nonmember ${j}`);
  });
  return out;
}

export { correctionSource, judgmentSiteKind, enc };
