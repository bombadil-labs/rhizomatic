// Slice 4.7 (docs/alg2/4-7-root.md), evidence 2: every case of invocation cases §14 and the full
// grid of §15. Each expected root is assembled by the hand encoder of ./invocation-fixture.ts from
// the fields §14 states and checked against the published lengths and digests before any witness
// call; the grid's outcomes, refusal count and concatenation are derived by the hand model below
// (only late or early as an answer demands the call) and its concatenation checked against the
// published digest first. The decisions per case are listed by hand from Relay's declared sites.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createHash } from "node:crypto";
import type { Decision, Restriction } from "../src/program.ts";
import { compareRoot, rootBindingBytes, rootBindingDigest, RootWork } from "../src/root.ts";
import { R_ARG, rootHex, type Component, type RootSpec } from "./invocation-fixture.ts";
import {
  bound, choiceOf, claim, clean, col, FILTER, FILTER_PIN, go, hex, K_FILTER, K_FILTER_REF, outcome, pairValue, recorder, RELAY, RELAY_LABELS,
  RELAY_PIN, selectionOf, sha, sites, unhex, type Armed, type Go,
} from "./root-fixture.ts";

// ---------------------------------------------------------------------------------------------
// §14 by hand

const A: Component = ["A", "53", "01", [], ["54", "07"]];
const B: Component = ["B", "53", "02", [], ["54", "07"]];
const Z = (b: boolean) => `8200${b ? "f5" : "f4"}`;
const BASE: RootSpec = {
  pin: RELAY_PIN, publications: [[[0], K_FILTER_REF]], args: [Z(false), R_ARG], outputs: [0], candidates: [1], level: "answer", at: 0, batch: false,
  slots: [[A, B]], restrictions: [[[1], 0, [[0, "C", "03", [[1, -1, false]]]]]],
};
const FOURTEEN: readonly (readonly [string, RootSpec, number, string])[] = [
  ["Relay as above", BASE, 184, "895f9aec8391cf0da232419a9bc294f793fddff694debb736d01113bf8cfed3c"],
  ["Permit C through B at 1 instead", { ...BASE, restrictions: [[[1], 0, [[1, "C", "03", [[1, -1, false]]]]]] }, 184, "e78cdfda5e986789584847f170857f225e5bc6cf79634b44840a0e7ef76b7cbd"],
  ["Allow batch", { ...BASE, batch: true }, 184, "d799de2286997b64828cce7899035121b5a36be82271a5acb98da9be4a402423"],
  ["Give z true", { ...BASE, args: [Z(true), R_ARG] }, 184, "12a45dc099c069d56bbd6d33b796739af518dcae037a61901232632b819585a4"],
  ["Ask in history", { ...BASE, at: null }, 184, "98759da3a068fd0c20d5c99dfd9197a79833ee0e6ddc7323d27e9751eea635e5"],
  ["Drop the designation", { ...BASE, candidates: [] }, 183, "7e378d8789510d274401c4fad8229609684377b944157bedd989310d7b8c3d54"],
  ["Request Replay", { ...BASE, level: "replay" }, 184, "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7"],
  ["Supply Filter directly without a publication", { ...BASE, publications: [] }, 147, "83b1111f195b149366446cfb66a0df26ae2170bef8788ea23b2c0d37e6f277f1"],
  ["Bind (B,A), still through A, now at 1", { ...BASE, slots: [[B, A]], restrictions: [[[1], 0, [[1, "C", "03", [[1, -1, false]]]]]] }, 184, "730226fd54b3af4fae93773f4183b6f469990a3287d0d5775eba9325156bddf0"],
  ["Pass s unchanged, omit the restriction", { ...BASE, restrictions: [] }, 168, "a735fcd7e50a54cac0b7e0333f6662b53f0f97c68ae877b78bc265a2a184ef54"],
  ["Give A the cutoff list [[1,0,true]], keep C as given", { ...BASE, slots: [[["A", "53", "01", [[1, 0, true]], ["54", "07"]], B]] }, 188, "6fd0cf1d60f4dd514cc927bef0863db4dabbecab7c68a1fc5ffd978ed4094a06"],
  ["Select early and alpha, designate late and zulu", { ...BASE, outputs: [1, 3], candidates: [0, 2] }, 186, "bad054b2d154de1eafc0787879a506d663ca3ed9236d75d3e051fcc371f41205"],
];

// ---------------------------------------------------------------------------------------------
// The witness side: table A, B, C at positions 0–2 unless permuted

interface Relay {
  readonly z?: boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: Go["level"];
  readonly batch?: boolean;
  readonly clock?: bigint | null | "missing";
  readonly position?: 0 | 1;
  readonly direct?: boolean;
  /** The table order as names; positions follow. */
  readonly order?: readonly ("A" | "B" | "C")[];
  readonly aCutoffs?: boolean;
  readonly revisions?: { readonly A?: string; readonly B?: string; readonly C?: string };
  readonly cScope?: "own" | "A";
  readonly union?: "nested" | "flat" | "BA" | "deep";
  readonly restrictions?: (pos: Record<"A" | "B" | "C", number>) => Restriction[];
  readonly reverseArgs?: boolean;
  readonly omitZ?: boolean;
  readonly decide?: (d: Decision) => boolean | undefined;
  readonly armed?: Armed;
  readonly meter?: RootWork;
}
const RELAY_SEL = () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
const DIRECT_SEL = () => selectionOf(RELAY, [FILTER]);
let shared: { relay: ReturnType<typeof RELAY_SEL>; direct: ReturnType<typeof DIRECT_SEL> } | null = null;
const sels = () => (shared ??= { relay: RELAY_SEL(), direct: DIRECT_SEL() });
const R = pairValue(R_ARG);
const ZV = { false: pairValue(Z(false)), true: pairValue(Z(true)) };

function relay(o: Relay = {}) {
  const order = o.order ?? ["A", "B", "C"];
  const pos = Object.fromEntries(order.map((n, i) => [n, i])) as Record<"A" | "B" | "C", number>;
  const rev = { A: "11", B: "11", C: "11", ...o.revisions };
  const spec = {
    A: { name: "A", source: "53", revision: rev.A, boundary: "01", cutoffs: o.aCutoffs === true ? [[1, 0n, true]] as const : [], choice: "07" },
    B: { name: "B", source: "53", revision: rev.B, boundary: "02", choice: "07" },
    C: o.cScope === "A"
      ? { name: "C", source: "53", revision: rev.C, boundary: "01", choice: "07" }
      : { name: "C", source: "53", revision: rev.C, boundary: "03", cutoffs: [[1, -1n, false]] as const, choice: "07" },
  } as const;
  const table = order.map((n) => col(spec[n], o.armed));
  const union = o.union === "flat" ? [pos.A, pos.B] : o.union === "BA" ? [pos.B, pos.A] : o.union === "deep" ? [[pos.A], [[pos.B], pos.A]] : [pos.A, [pos.B, pos.A]];
  const position = o.position ?? 0;
  const restrictions = o.restrictions?.(pos) ?? [[[1], 0, [[position, pos.C]]]] as Restriction[];
  const args: [string, ReturnType<typeof pairValue>][] = [...(o.omitZ === true ? [] : [["z", ZV[String(o.z ?? false) as "false"]] as [string, typeof R]]), ["r", R]];
  return go({
    selection: o.direct === true ? sels().direct : sels().relay, args: o.reverseArgs === true ? args.reverse() : args,
    answers: o.answers ?? ["zulu"], candidates: o.candidates ?? ["alpha"], level: o.level ?? "answer", batch: o.batch ?? false,
    clock: o.clock === undefined ? 0n : o.clock, table, assignments: [["s", union as never]], restrictions,
    ...(o.decide === undefined ? {} : { decide: o.decide }), ...(o.meter === undefined ? {} : { meter: o.meter }),
  });
}

/** The four decisions of every successful case: execution, root slot, argument at 1, child slot at [1]. */
const SUCCESS_SITES = [["execution", [], null], ["slot", [], 0], ["argument", [], 1], ["slot", [1], 0]] as const;

describe("invocations §14: which parent authorized the same scope?", () => {
  test("the published table by hand: lengths, digests, and octet 174 alone between the first two rows", () => {
    for (const [name, spec, octets, digest] of FOURTEEN) {
      const h = clean(rootHex(spec));
      assert.deepEqual([h.length / 2, sha(h)], [octets, digest], name);
    }
    const x = unhex(rootHex(FOURTEEN[0]![1]));
    const y = unhex(rootHex(FOURTEEN[1]![1]));
    assert.deepEqual([...x].flatMap((o, i) => (o === y[i] ? [] : [i])), [174]);
  });

  test("every row binds to its exact bytes, with four decisions and no route read; every pair compared", () => {
    const runs: Relay[] = [
      {}, { position: 1 }, { batch: true }, { z: true }, { clock: null }, { candidates: [] }, { level: "replay" }, { direct: true },
      { union: "BA", position: 1 }, { restrictions: () => [] }, { aCutoffs: true }, { answers: ["early", "alpha"], candidates: ["late", "zulu"] },
    ];
    const bindings = runs.map((o, i) => {
      const rec = recorder();
      const armed: Armed = { log: [] };
      const b = bound(relay({ ...o, decide: rec.decide, armed }));
      const [name, spec, , digest] = FOURTEEN[i]!;
      assert.equal(hex(rootBindingBytes(b)), clean(rootHex(spec)), name);
      assert.equal(hex(rootBindingDigest(b)), digest, name);
      assert.deepEqual(sites(rec.seen), SUCCESS_SITES, name);
      assert.deepEqual(armed.log, [], name);
      return b;
    });
    const claims = FOURTEEN.map(([, spec]) => claim(rootHex(spec)));
    for (let i = 0; i < bindings.length; i += 1) {
      for (let j = 0; j < claims.length; j += 1) assert.equal(compareRoot(bindings[i]!, claims[j]!), i === j, `${i} against ${j}`);
    }
  });

  test("the first row survives: label order within either selection, argument order, (A,B), revisions at 12, a permuted table", () => {
    const first = FOURTEEN[0]![3];
    for (const o of [
      { answers: ["zulu"], candidates: ["alpha"], reverseArgs: true }, { union: "flat" }, { union: "deep" }, { revisions: { A: "12", B: "12", C: "12" } },
      { order: ["C", "B", "A"] }, { order: ["B", "C", "A"], union: "flat", reverseArgs: true },
    ] as Relay[]) assert.equal(hex(rootBindingDigest(bound(relay(o)))), first, JSON.stringify(o));
    // The last row from either supply order of both selections.
    const last = FOURTEEN[11]![3];
    assert.equal(hex(rootBindingDigest(bound(relay({ answers: ["alpha", "early"], candidates: ["zulu", "late"] })))), last);
  });

  test("the execution decision of the first row: both lists in caller order, the level, batch and K's publication", () => {
    const rec = recorder();
    bound(relay({ answers: ["zulu"], candidates: ["alpha"], decide: rec.decide }));
    assert.deepEqual(rec.seen[0], {
      kind: "execution", path: [], pin: RELAY_PIN, selection: ["zulu"], level: "answer", candidates: ["alpha"], batch: false,
      publications: [{ path: [0n], ref: K_FILTER_REF }],
    });
    // The child slot: C at table position 2 from parent position 0; the root slot (A, B).
    assert.deepEqual(rec.seen[1], { kind: "slot", path: [], ordinal: 0, columns: [0, 1], parents: null });
    assert.deepEqual(rec.seen[3], { kind: "slot", path: [1], ordinal: 0, columns: [2], parents: [0] });
  });

  test("the work of the first row: the binding walk by hand and zero execution work", () => {
    const m = new RootWork();
    bound(relay({ meter: m } as Relay));
    const p = m.program;
    // Parameters z and r, the root slot and two instructions, Filter's slot and one instruction.
    assert.deepEqual([p.bindingVisits, p.executionDecisions, p.slotDecisions, p.argumentDecisions, p.keyDecisions, p.correctionDecisions], [7, 1, 2, 1, 0, 0]);
    // The answer zulu returns r: one edge, no instruction marked, r marked once for the designation of alpha.
    assert.deepEqual([p.edges, p.marked, p.parameterMarks, p.designations, p.declaredInstances], [1, 0, 1, 1, 2]);
    assert.deepEqual([p.executed, p.steps, p.instances, p.executedInstances, p.widths, p.results], [0, 0, 0, 0, 0, 0]);
    assert.deepEqual([m.bindings, m.roots, m.sizedOctets, m.writtenOctets, m.hashedOctets, m.publications, m.importOrdinals, m.callOrdinals],
      [1, 1, 184, 184, 184, 1, 1, 1]);
  });

  test("faults from the first row: invalid-binding at the stated site and no root", () => {
    const rootSite = "invalid-binding []";
    assert.equal(outcome(relay({ candidates: ["late"] })), rootSite);
    assert.equal(outcome(relay({ candidates: ["late"], omitZ: true })), rootSite);
    assert.equal(outcome(relay({ omitZ: true })), `invalid-binding [["parameters",0]]`);
    const argument = (d: Decision) => d.kind === "argument";
    const childSlot = (d: Decision) => d.kind === "slot" && d.path.length === 1;
    assert.equal(outcome(relay({ decide: (d) => !argument(d) })), `invalid-binding [["instructions",1]]`);
    assert.equal(outcome(relay({ decide: (d) => !argument(d) && !childSlot(d) })), `invalid-binding [["instructions",1]]`);
    // Deny the derivation through A, allow it through B.
    const throughA = (d: Decision) => d.kind === "slot" && d.path.length === 1 && JSON.stringify(d.parents) === "[0]";
    assert.equal(outcome(relay({ decide: (d) => !throughA(d) })), `invalid-binding [["instructions",1],["slots",0]]`);
    assert.equal(hex(rootBindingDigest(bound(relay({ position: 1, decide: (d) => !throughA(d) })))), FOURTEEN[1]![3]);
    const childSite = `invalid-binding [["instructions",1],["slots",0]]`;
    assert.equal(outcome(relay({ revisions: { C: "12" } })), childSite);
    assert.equal(outcome(relay({ cScope: "A" })), childSite);
    assert.equal(outcome(relay({ restrictions: () => [[[1], 0, [[0], [1]]]] })), childSite);
    assert.equal(outcome(relay({ restrictions: (p) => [[[0], 0, [[0, p.C]]]] })), rootSite);
  });
});

// ---------------------------------------------------------------------------------------------
// §15 What may Relay designate?

const LEVELS = ["answer", "candidates", "basis", "replay"] as const;
interface Case {
  readonly digits: readonly number[];
  readonly level: (typeof LEVELS)[number];
  readonly batch: boolean;
  readonly z: boolean;
  readonly position: 0 | 1;
}
/** The 65 assignments in lexicographic digit order, each with at least one answer. */
const ASSIGNMENTS: number[][] = [];
for (let n = 0; n < 81; n += 1) {
  const digits = [Math.floor(n / 27) % 3, Math.floor(n / 9) % 3, Math.floor(n / 3) % 3, n % 3];
  if (digits.includes(1)) ASSIGNMENTS.push(digits);
}
const CASES: Case[] = ASSIGNMENTS.flatMap((digits) => LEVELS.flatMap((level) => [false, true].flatMap((batch) =>
  [false, true].flatMap((z) => ([0, 1] as const).map((position) => ({ digits, level, batch, z, position }))))));
/** The hand model: a designated call output needs a call output among the answers. */
const refuses = (c: Case) => [2, 3].some((k) => c.digits[k] === 2) && ![2, 3].some((k) => c.digits[k] === 1);
const specOf = (c: Case): RootSpec => ({
  ...BASE, args: [Z(c.z), R_ARG], level: c.level, batch: c.batch,
  outputs: c.digits.flatMap((d, k) => (d === 1 ? [k] : [])), candidates: c.digits.flatMap((d, k) => (d === 2 ? [k] : [])),
  restrictions: [[[1], 0, [[c.position, "C", "03", [[1, -1, false]]]]]],
});
const labelsOf = (c: Case, digit: number) => c.digits.flatMap((d, k) => (d === digit ? [RELAY_LABELS[k]!] : []));
const GRID_DIGEST = "b009493fe4c7874d024638092475d493cfdb073af012a6b97df7ae778e7cc6b2";

describe("invocations §15: the full grid", () => {
  test("by hand: 65 assignments, 15 refusing, 2,080 cases, 480 refusals, 1,600 roots in 296,880 octets", () => {
    assert.equal(ASSIGNMENTS.length, 3 ** 4 - 2 ** 4);
    assert.equal(ASSIGNMENTS.filter((d) => refuses({ digits: d } as unknown as Case)).length, 15);
    assert.equal(CASES.length, 2080);
    assert.equal(CASES.filter(refuses).length, 480);
    const h = createHash("sha256");
    let octets = 0;
    const all = new Set<string>();
    for (const c of CASES) {
      if (refuses(c)) continue;
      const item = unhex(rootHex(specOf(c)));
      h.update(item);
      octets += item.length;
      all.add(hex(item));
    }
    assert.deepEqual([octets, h.digest("hex"), all.size], [296_880, GRID_DIGEST, 1600]);
    // All 2,080 proposed items, the impossible designations included, pass the standalone check.
    for (const c of CASES) claim(rootHex(specOf(c)));
  });

  /** Run the grid with one way of supplying each case and return the outcome summary. */
  function grid(o: { reverse?: boolean; order?: readonly ("A" | "B" | "C")[]; union?: Relay["union"]; deny?: (d: Decision) => boolean } = {}) {
    const h = createHash("sha256");
    let octets = 0;
    let refusals = 0;
    let decisions = 0;
    const outcomes: string[] = [];
    for (const c of CASES) {
      let answers = labelsOf(c, 1);
      let candidates = labelsOf(c, 2);
      if (o.reverse === true) {
        answers = answers.reverse();
        candidates = candidates.reverse();
      }
      const rec = recorder(o.deny);
      const r = relay({
        answers, candidates, level: c.level, batch: c.batch, z: c.z, position: c.position, reverseArgs: o.reverse === true, decide: rec.decide,
        ...(o.order === undefined ? {} : { order: o.order }), ...(o.union === undefined ? {} : { union: o.union }),
      });
      decisions += rec.seen.length;
      outcomes.push(outcome(r));
      if (!r.ok) {
        refusals += 1;
        if (o.deny === undefined) assert.deepEqual(sites(rec.seen), [["execution", [], null]], "a grid refusal asks only execution");
        continue;
      }
      const bytes = rootBindingBytes(r.binding);
      if (o.deny === undefined) assert.equal(hex(bytes), clean(rootHex(specOf(c))));
      h.update(bytes);
      octets += bytes.length;
    }
    return { refusals, octets, digest: h.digest("hex"), decisions, outcomes };
  }

  test("the witness: the same 480 refusals at the root, the exact concatenation and 6,880 decisions", () => {
    const g = grid();
    assert.deepEqual([g.refusals, g.octets, g.digest, g.decisions], [480, 296_880, GRID_DIGEST, 6_880]);
    CASES.forEach((c, i) => assert.equal(g.outcomes[i], refuses(c) ? "invalid-binding []" : "ok"));
  });

  test("reversed arguments and label lists, a permuted table with positions adjusted and another union spelling", () => {
    const g = grid({ reverse: true, order: ["C", "A", "B"], union: "deep" });
    assert.deepEqual([g.refusals, g.octets, g.digest, g.decisions], [480, 296_880, GRID_DIGEST, 6_880]);
  });

  test("both parents: a denial through only A refuses exactly the position-0 successes at the child slot", () => {
    const throughA = (d: Decision) => d.kind === "slot" && d.path.length === 1 && JSON.stringify(d.parents) === "[0]";
    const g = grid({ deny: throughA });
    CASES.forEach((c, i) => assert.equal(g.outcomes[i], refuses(c) ? "invalid-binding []"
      : c.position === 0 ? `invalid-binding [["instructions",1],["slots",0]]` : "ok"));
  });

  test("execution permission can depend on the publication, the batch flag and the level, each alone", () => {
    const exec = (f: (d: Extract<Decision, { kind: "execution" }>) => boolean) => (d: Decision) => d.kind === "execution" && f(d);
    // The batch flag alone.
    const batch = grid({ deny: exec((d) => d.batch === true) });
    CASES.forEach((c, i) => assert.equal(batch.outcomes[i], refuses(c) || c.batch ? "invalid-binding []" : "ok"));
    // The level alone.
    const level = grid({ deny: exec((d) => d.level === "replay") });
    CASES.forEach((c, i) => assert.equal(level.outcomes[i], refuses(c) || c.level === "replay" ? "invalid-binding []" : "ok"));
    // The chosen publication alone: K's publication is denied, direct supply is permitted.
    const denyK = exec((d) => d.publications?.some((p) => p.ref === K_FILTER_REF) === true);
    assert.equal(outcome(relay({ decide: (d) => !denyK(d) })), "invalid-binding []");
    assert.equal(hex(rootBindingDigest(bound(relay({ direct: true, decide: (d) => !denyK(d) })))), FOURTEEN[7]![3]);
  });
});
