// Slice 3.28 (docs/alg2/3-28-standing.md): which corrections still act? The standing step of
// spec/alg2/08-discovery.md §§3, 5 and 6 over an already decided graph.
//
// Every expected relation below is written by hand in its published row order and encoded by the
// hand encoder of ./hand.ts. Each published length and SHA-256 of discovery §10 is checked against
// those hand bytes before the witness is compared. Rows, links, decision lists and source rows are
// transcribed from discovery §10 and derived by hand from 08 §6 for the other cases, in the
// comments beside each check. A separate Python model and encoder reproduced all of them first.
// Each lookup is keyed: it accepts only the listed targets, throws on anything else and stops a
// faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { evaluateCorrections, indexIncoming } from "../src/corrections.ts";
import { LIMITS, runStanding, type StandingLimits } from "../src/internal/standing.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import {
  inspectStanding, isStanding, standing, standingDecision, standingTarget, StandingWork, type DecidedPair, type GroupLookup,
  type Standing, type StandingResult,
} from "../src/standing.ts";
import { checkExpression, checkOperation, encodeValue, ExpressionWork, inspectValue, makeValue, runExpression, runOperation, setSize, type Value, ValueWork } from "../src/value.ts";
import { CORRECTIONS_SUITE, encode, loadSuite, run as provisional, type ExampleInput } from "./fixture.ts";
import { ar, bs, clean, hex, rec, sha, tx, unhex } from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–2). Record fields in name order; rows supplied in their published order.

type Disp = "ignore" | "dispute" | "suppress";
const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const SURVIVORS_T = setT(rec(["ref", "06"]));
const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
/** [target, suppressors, disputes] in row order. */
const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));
/** [source, target, disposition, effective] in row order. */
const decisionsHex = (rows: [string, string, Disp, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

/** The published lengths and digests of discovery §10, "Bytes of each result". */
const PUBLISHED: Record<string, [number, string]> = {
  "Empty survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "Empty causes": [73, "956fc520870549e01a4e80ee46031c5de3e45975817a03a99309147f27aca3e1"],
  "Empty decisions": [79, "656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94"],
  "Start survivors": [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
  "Start causes": [147, "cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3"],
  "Start decisions": [79, "656f88c84f811dd011f06f4ca5ff84bd5524873ff8921a4e3d27284e3d79ff94"],
  "Withdraw survivors": [76, "e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3"],
  "Withdraw causes": [218, "f33f8a5bf8e6c009c659dc57a42d717d49f8afb2f58c104f272415253039ae39"],
  "Withdraw decisions": [158, "71942f52a9f3ab1ab0a2d5578654300b19f8388cd1cf60b1eea28d1da2010af4"],
  "Restore survivors": [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
  "Restore causes": [255, "61f47533a4710bcb2d8392ec545f3fd86402a5756b59567e2e55985bc11c16e0"],
  "Restore decisions": [237, "5ea7aca703737e257d43b0b3e404d1a0a7aba0406be5545c4a8a68987f0243d9"],
  "Fork survivors": [76, "b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a"],
  "Fork causes": [607, "8a136e005f3fb7bb18d37dd92cf2d439190e7febeb81d87b555c262457a39406"],
  "Fork decisions": [940, "bc1c2ec27218264cdfa407852535ce49c502369ef16f28e15bfdab4df378743b"],
  "Changed survivors": [76, "b37829beaf084ddfc4c7389d2827a6924b6133efc583f6bdc3b9fc650c4cac0a"],
  "Changed causes": [536, "17f721f5cef4df0c11787700a2f3604efd63b53b11d067a8be2db2ccb0cb10ab"],
  "Changed decisions": [938, "fb9a346effbe43a8c3f86142e3c4e491c7bb9f88ca192d1f7ea70f3e972378f8"],
};

function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  assert.equal(h.length / 2, octets, `${name}: published length`);
  assert.equal(sha(h), digest, `${name}: published digest`);
  return h;
}

// ---------------------------------------------------------------------------------------------
// Refs, D and keyed lookups

/** discovery §10: 31 zero octets followed by the letter's ASCII octet. Labels differ only at the last octet. */
const lab = (c: string) => "00".repeat(31) + Buffer.from(c, "ascii").toString("hex");
/** The handoff Refs of handoff §1. */
const HANDOFF = {
  a: "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86",
  b: "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576",
  n: "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a",
  m: "0dcd1b9c3d5d9b908f57f7f9d2cb52a8da91c67804bf5304b317a3f6d14d4631",
};
const [ha, hb, hn, hm] = [HANDOFF.a, HANDOFF.b, HANDOFF.n, HANDOFF.m];

const REF_SET_T = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } } as const;
function dOf(...refs: string[]): Value {
  const v = makeValue(REF_SET_T, refs.map((r) => [["ref", { kind: "ref", address: unhex(r) }]]));
  assert.ok(v.ok);
  return v.value;
}

type Groups = Record<string, readonly (readonly [string, Disp | null])[] | null>;

/** A keyed lookup: hex Ref → group. Unknown keys throw; more than `guard` calls throw. */
function keyed(groups: Groups, guard = 1_000) {
  const calls: string[] = [];
  const lookup: GroupLookup = (target: Uint8Array) => {
    const k = hex(target);
    calls.push(k);
    if (calls.length > guard) throw new Error("guard: too many lookups");
    if (!Object.hasOwn(groups, k)) throw new Error(`guard: unrelated lookup at ${k}`);
    const g = groups[k]!;
    return g === null ? null : g.map(([s, d]): DecidedPair => ({ source: unhex(s), disposition: d }));
  };
  return { lookup, calls };
}

/** Groups keyed by letter labels. */
function letters(spec: Record<string, readonly (readonly [string, Disp | null])[] | null>): Groups {
  const out: Groups = {};
  for (const [t, g] of Object.entries(spec)) out[lab(t)] = g === null ? null : g.map(([s, d]) => [lab(s), d] as const);
  return out;
}

function ok(r: StandingResult): Standing {
  if (!r.ok) assert.fail(`expected a run, got ${r.reason}`);
  return r.run;
}

/** Every causes row and decisions row in order, by direct access. */
function rows(run: Standing, name: (h: string) => string = (h) => h) {
  const f = inspectStanding(run);
  const targets = [];
  for (let r = 0; r < f.targets; r += 1) {
    const t = standingTarget(run, r);
    targets.push({ target: name(hex(t.target)), standing: t.standing, suppressors: t.suppressors, disputes: t.disputes, decisions: t.decisions });
  }
  const decisions = [];
  for (let k = 0; k < f.pairs; k += 1) {
    const d = standingDecision(run, k);
    decisions.push({ source: name(hex(d.source)), target: name(hex(d.target)), disposition: d.disposition, effective: d.effective, sourceRow: d.sourceRow });
  }
  return { targets, decisions };
}

const letterName = (h: string) => (h.startsWith("00".repeat(31)) ? Buffer.from(h.slice(62), "hex").toString("ascii") : h);
const handoffName = (h: string) => Object.entries(HANDOFF).find(([, v]) => v === h)?.[0] ?? h;

// ---------------------------------------------------------------------------------------------
// discovery §10: a withdrawal loses its effect

describe("§10 a withdrawal loses its effect", () => {
  // Handoff §§1–2, D = {a, b}. In value order b (b6…) precedes a (d3…); m (0d…) precedes them and n (ed…) follows.
  const start: Groups = { [ha]: [], [hb]: [] };
  const withdraw: Groups = { [ha]: [], [hb]: [[hn, "suppress"]], [hn]: [] };
  const restore: Groups = { [ha]: [], [hb]: [[hn, "suppress"]], [hn]: [[hm, "suppress"]], [hm]: [] };

  test("Start: two empty causes rows and no decisions", () => {
    const run = ok(standing(dOf(ha, hb), keyed(start).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), published("Start survivors", survivorsHex([hb, ha])));
    assert.equal(bytesOf(f.causes), published("Start causes", causesHex([[hb, [], []], [ha, [], []]])));
    assert.equal(bytesOf(f.decisions), published("Start decisions", decisionsHex([])));
    const r = rows(run, handoffName);
    assert.deepEqual(r.targets.map((t) => [t.target, t.standing, t.decisions]), [["b", true, []], ["a", true, []]]);
    assert.deepEqual(r.decisions, []);
  });

  test("Withdraw: n suppresses b; row 2 links to decision 0, whose source is row 1", () => {
    const run = ok(standing(dOf(ha, hb), keyed(withdraw).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), published("Withdraw survivors", survivorsHex([ha])));
    // Causes sort by disputes, then suppressors, then target: a and n have empty sets, a (d3) before n (ed); b has {n}.
    assert.equal(bytesOf(f.causes), published("Withdraw causes", causesHex([[ha, [], []], [hn, [], []], [hb, [hn], []]])));
    assert.equal(bytesOf(f.decisions), published("Withdraw decisions", decisionsHex([[hn, hb, "suppress", true]])));
    const r = rows(run, handoffName);
    assert.deepEqual(r.targets, [
      { target: "a", standing: true, suppressors: [], disputes: [], decisions: [] },
      { target: "n", standing: true, suppressors: [], disputes: [], decisions: [] },
      { target: "b", standing: false, suppressors: [0], disputes: [], decisions: [0] },
    ]);
    assert.deepEqual(r.decisions, [{ source: "n", target: "b", disposition: "suppress", effective: true, sourceRow: 1 }]);
  });

  test("Restore: the survivors of Start, but b's decision 0 is ineffective because decision 1 suppresses its source", () => {
    const run = ok(standing(dOf(ha, hb), keyed(restore).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), published("Restore survivors", survivorsHex([hb, ha])));
    assert.equal(bytesOf(f.causes), published("Restore causes", causesHex([[hm, [], []], [hb, [], []], [ha, [], []], [hn, [hm], []]])));
    assert.equal(bytesOf(f.decisions), published("Restore decisions", decisionsHex([[hn, hb, "suppress", false], [hm, hn, "suppress", true]])));
    assert.equal(bytesOf(f.survivors), bytesOf(inspectStanding(ok(standing(dOf(ha, hb), keyed(start).lookup))).survivors));
    const r = rows(run, handoffName);
    assert.deepEqual(r.targets.map((t) => [t.target, t.suppressors, t.disputes, t.decisions]),
      [["m", [], [], []], ["b", [], [], [0]], ["a", [], [], []], ["n", [1], [], [1]]]);
    assert.deepEqual(r.decisions.map((d) => d.sourceRow), [3, 0]);
    // Trace b: row 1 → decision 0 (n → b, ineffective) → n at row 3 → its suppressor element links to decision 1 (m → n).
    const b = standingTarget(run, 1);
    assert.equal(hex(b.target), hb);
    assert.equal(b.standing, true);
    assert.deepEqual([b.suppressors, b.disputes, b.decisions], [[], [], [0]]);
    const d0 = standingDecision(run, b.decisions[0]!);
    assert.deepEqual([hex(d0.source), d0.disposition, d0.effective, d0.sourceRow], [hn, "suppress", false, 3]);
    const n = standingTarget(run, d0.sourceRow!);
    assert.deepEqual([hex(n.target), n.standing, n.suppressors, n.decisions], [hn, false, [1], [1]]);
    const d1 = standingDecision(run, n.suppressors[0]!);
    assert.deepEqual([hex(d1.source), hex(d1.target), d1.effective, d1.sourceRow], [hm, hn, true, 0]);
    // a stands with no decision to follow.
    const a = standingTarget(run, 2);
    assert.deepEqual([hex(a.target), a.standing, a.decisions], [ha, true, []]);
  });

  test("dropping the group at n refuses incomplete in either run; an empty group at Restore gives the Withdraw judgment", () => {
    assert.deepEqual(standing(dOf(ha, hb), keyed({ ...withdraw, [hn]: null }).lookup), { ok: false, reason: "incomplete" });
    assert.deepEqual(standing(dOf(ha, hb), keyed({ ...restore, [hn]: null }).lookup), { ok: false, reason: "incomplete" });
    const emptied = ok(standing(dOf(ha, hb), keyed({ ...restore, [hn]: [] }).lookup));
    const w = inspectStanding(ok(standing(dOf(ha, hb), keyed(withdraw).lookup)));
    const e = inspectStanding(emptied);
    for (const k of ["survivors", "causes", "decisions"] as const) assert.equal(bytesOf(e[k]), bytesOf(w[k]));
  });
});

// ---------------------------------------------------------------------------------------------
// discovery §10: a disputed correction can still act (Fork and Changed)

const FORK = {
  d: [["x", "suppress"], ["y", "suppress"], ["k", "dispute"], ["n", "dispute"], ["q", "ignore"]],
  e: [["n", "suppress"], ["w", "dispute"]],
  f: [["w", "suppress"], ["n", "ignore"]],
  n: [["k", "dispute"]],
  w: [["x", "suppress"]],
  k: [], x: [], y: [],
} as const satisfies Record<string, readonly (readonly [string, Disp])[]>;
const CHANGED = { ...FORK, d: [["x", "suppress"], ["y", "ignore"], ["k", "dispute"], ["n", "dispute"], ["q", "ignore"]] } as const;
const reversed = (g: Record<string, readonly (readonly [string, Disp])[]>) =>
  Object.fromEntries(Object.entries(g).map(([t, v]) => [t, [...v].reverse()]));
const L = (s: string) => lab(s);

describe("§10 a disputed correction can still act", () => {
  const D = dOf(L("d"), L("e"), L("f"));
  // Causes rows sort by disputes, suppressors, target: f,k,x,y (all empty), e {n}, w {x}, n disputes {k}, d disputes {k,n}.
  const forkCauses = causesHex([
    [L("f"), [], []], [L("k"), [], []], [L("x"), [], []], [L("y"), [], []], [L("e"), [L("n")], []], [L("w"), [L("x")], []],
    [L("n"), [], [L("k")]], [L("d"), [L("x"), L("y")], [L("k"), L("n")]],
  ]);
  // Decisions sort by disposition, effective, source, target: the published eleven rows.
  const forkDecisions = decisionsHex([
    [L("w"), L("e"), "dispute", false], [L("k"), L("d"), "dispute", true], [L("k"), L("n"), "dispute", true],
    [L("n"), L("d"), "dispute", true], [L("n"), L("f"), "ignore", false], [L("q"), L("d"), "ignore", false],
    [L("w"), L("f"), "suppress", false], [L("n"), L("e"), "suppress", true], [L("x"), L("d"), "suppress", true],
    [L("x"), L("w"), "suppress", true], [L("y"), L("d"), "suppress", true],
  ]);
  const forkTargets = [
    ["f", true, [], [], [4, 6]], ["k", true, [], [], []], ["x", true, [], [], []], ["y", true, [], [], []],
    ["e", false, [7], [], [0, 7]], ["w", false, [9], [], [9]], ["n", true, [], [2], [2]], ["d", false, [8, 10], [1, 3], [1, 3, 5, 8, 10]],
  ];
  const forkSources = [5, 1, 1, 6, 6, null, 5, 6, 2, 2, 3];

  for (const [label, groups] of [["Fork", FORK], ["Fork with every group reversed", reversed(FORK)]] as const) {
    test(`${label}: only f survives; full bytes, causes links, decision lists and source rows`, () => {
      const k = keyed(letters(groups));
      const run = ok(standing(D, k.lookup));
      const f = inspectStanding(run);
      assert.equal(bytesOf(f.survivors), published("Fork survivors", survivorsHex([L("f")])));
      assert.equal(bytesOf(f.causes), published("Fork causes", forkCauses));
      assert.equal(bytesOf(f.decisions), published("Fork decisions", forkDecisions));
      const r = rows(run, letterName);
      assert.deepEqual(r.targets.map((t) => [t.target, t.standing, t.suppressors, t.disputes, t.decisions]), forkTargets);
      assert.deepEqual(r.decisions.map((d) => d.sourceRow), forkSources);
      // No lookup at q: its only pair is ignored.
      assert.ok(!k.calls.includes(L("q")));
      assert.equal(k.calls.length, 8);
      assert.deepEqual([f.targets, f.pairs, f.effective], [8, 11, 7]);
    });
  }

  test("Changed: y → d ignored; the suppressor of d now links to decision 9 and y has no row", () => {
    const run = ok(standing(D, keyed(letters(CHANGED)).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), published("Changed survivors", survivorsHex([L("f")])));
    assert.equal(bytesOf(f.causes), published("Changed causes", causesHex([
      [L("f"), [], []], [L("k"), [], []], [L("x"), [], []], [L("e"), [L("n")], []], [L("w"), [L("x")], []],
      [L("n"), [], [L("k")]], [L("d"), [L("x")], [L("k"), L("n")]],
    ])));
    assert.equal(bytesOf(f.decisions), published("Changed decisions", decisionsHex([
      [L("w"), L("e"), "dispute", false], [L("k"), L("d"), "dispute", true], [L("k"), L("n"), "dispute", true],
      [L("n"), L("d"), "dispute", true], [L("n"), L("f"), "ignore", false], [L("q"), L("d"), "ignore", false],
      [L("y"), L("d"), "ignore", false], [L("w"), L("f"), "suppress", false], [L("n"), L("e"), "suppress", true],
      [L("x"), L("d"), "suppress", true], [L("x"), L("w"), "suppress", true],
    ])));
    const r = rows(run, letterName);
    assert.deepEqual(r.targets.map((t) => [t.target, t.suppressors, t.disputes, t.decisions]), [
      ["f", [], [], [4, 7]], ["k", [], [], []], ["x", [], [], []], ["e", [8], [], [0, 8]], ["w", [10], [], [10]],
      ["n", [], [2], [2]], ["d", [9], [1, 3], [1, 3, 5, 6, 9]],
    ]);
    assert.deepEqual(r.decisions.map((d) => d.sourceRow), [4, 1, 1, 5, 5, null, null, 4, 5, 2, 2]);
    assert.deepEqual(r.decisions[6], { source: "y", target: "d", disposition: "ignore", effective: false, sourceRow: null });
  });

  test("withholding y's group refuses Fork incomplete while Changed still succeeds", () => {
    assert.deepEqual(standing(D, keyed({ ...letters(FORK), [L("y")]: null }).lookup), { ok: false, reason: "incomplete" });
    const changed = keyed({ ...letters(CHANGED), [L("y")]: null });
    const run = ok(standing(D, changed.lookup));
    assert.ok(!changed.calls.includes(L("y")));
    assert.equal(inspectStanding(run).targets, 7);
  });
});

// ---------------------------------------------------------------------------------------------
// Empty and all-empty inputs, refusals and alternatives

describe("§10 empty inputs, refusals and alternatives", () => {
  test("empty D: three empty relations of different schemas, no lookup, the lookup still checked", () => {
    const k = keyed({}, 0);
    const run = ok(standing(dOf(), k.lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), published("Empty survivors", survivorsHex([])));
    assert.equal(bytesOf(f.causes), published("Empty causes", causesHex([])));
    assert.equal(bytesOf(f.decisions), published("Empty decisions", decisionsHex([])));
    assert.deepEqual(k.calls, []);
    assert.deepEqual([f.targets, f.pairs, f.effective], [0, 0, 0]);
    // Even on empty D the lookup must be callable.
    assert.throws(() => standing(dOf(), "not a function" as never), TypeError);
  });

  test("nonempty D with every group empty: one empty causes row per candidate, all survive", () => {
    const run = ok(standing(dOf(L("d"), L("e")), keyed(letters({ d: [], e: [] })).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), survivorsHex([L("d"), L("e")]));
    assert.equal(bytesOf(f.causes), causesHex([[L("d"), [], []], [L("e"), [], []]]));
    assert.equal(bytesOf(f.decisions), decisionsHex([]));
  });

  test("n suppresses d and d disputes n: cycle; with the dispute ignored only n stands and both decisions remain", () => {
    assert.deepEqual(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [["d", "dispute"]] })).lookup),
      { ok: false, reason: "cycle" });
    const run = ok(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [["d", "ignore"]] })).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), survivorsHex([]));
    assert.equal(bytesOf(f.causes), causesHex([[L("n"), [], []], [L("d"), [L("n")], []]]));
    // ignore precedes suppress: d → n ignored (its source d is row 1), then n → d effective.
    assert.equal(bytesOf(f.decisions), decisionsHex([[L("d"), L("n"), "ignore", false], [L("n"), L("d"), "suppress", true]]));
    assert.deepEqual(rows(run, letterName).decisions.map((d) => d.sourceRow), [1, 0]);
  });

  test("n → d ignored: a self-dispute at n has no effect; as a seed n refuses cycle; a missing seed group refuses incomplete", () => {
    const g = { d: [["n", "ignore"]], n: [["n", "dispute"]] } as const;
    const k = keyed(letters({ d: g.d }));
    const run = ok(standing(dOf(L("d")), k.lookup));
    assert.deepEqual(k.calls, [L("d")]);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([L("d")]));
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("d"), [], []]]));
    assert.deepEqual(rows(run, letterName).decisions, [{ source: "n", target: "d", disposition: "ignore", effective: false, sourceRow: null }]);
    assert.deepEqual(standing(dOf(L("d"), L("n")), keyed(letters(g)).lookup), { ok: false, reason: "cycle" });
    assert.deepEqual(standing(dOf(L("d"), L("n"), L("e")), keyed(letters({ ...g, e: null })).lookup), { ok: false, reason: "incomplete" });
  });

  test("a self-loop at the only seed: ignored, one decision and one empty causes row; disputed or suppressed, cycle", () => {
    const run = ok(standing(dOf(L("d")), keyed(letters({ d: [["d", "ignore"]] })).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), survivorsHex([L("d")]));
    assert.equal(bytesOf(f.causes), causesHex([[L("d"), [], []]]));
    assert.equal(bytesOf(f.decisions), decisionsHex([[L("d"), L("d"), "ignore", false]]));
    assert.deepEqual(rows(run).decisions[0]!.sourceRow, 0);
    for (const d of ["dispute", "suppress"] as const) {
      assert.deepEqual(standing(dOf(L("d")), keyed(letters({ d: [["d", d]] })).lookup), { ok: false, reason: "cycle" });
    }
  });

  test("a standing suppressor of one vertex of an admitted dispute cycle does not break it", () => {
    const g = letters({ a: [["b", "dispute"]], b: [["a", "dispute"], ["k", "suppress"]], k: [] });
    assert.deepEqual(standing(dOf(L("a")), keyed(g).lookup), { ok: false, reason: "cycle" });
  });
});

// ---------------------------------------------------------------------------------------------
// discovery §§3–5 after the decisions (no rule or proof is simulated: each pair arrives decided)

describe("§§3–5 after decisions", () => {
  test("§3: two retracts occurrences make one pair; m suppresses n and d stands", () => {
    // n → d suppress (one pair for two positions), m → n suppress; reached d, n, m.
    const run = ok(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [["m", "suppress"]], m: [] })).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), survivorsHex([L("d")]));
    assert.equal(bytesOf(f.causes), causesHex([[L("d"), [], []], [L("m"), [], []], [L("n"), [L("m")], []]]));
    // Within suppress, false precedes true: n → d ineffective, then m → n.
    assert.equal(bytesOf(f.decisions), decisionsHex([[L("n"), L("d"), "suppress", false], [L("m"), L("n"), "suppress", true]]));
    // A withheld group at n: incomplete.
    assert.deepEqual(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: null })).lookup), { ok: false, reason: "incomplete" });
    // Without m: n is effective, d's causes contain n and nothing survives.
    const without = inspectStanding(ok(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [] })).lookup)));
    assert.equal(bytesOf(without.survivors), survivorsHex([]));
    assert.equal(bytesOf(without.causes), causesHex([[L("n"), [], []], [L("d"), [L("n")], []]]));
    // Without retracts the group at d is empty: only d, with the original empty cause sets, and no decisions.
    const k = keyed(letters({ d: [] }));
    const only = inspectStanding(ok(standing(dOf(L("d")), k.lookup)));
    assert.deepEqual(k.calls, [L("d")]);
    assert.equal(bytesOf(only.causes), causesHex([[L("d"), [], []]]));
    assert.equal(bytesOf(only.survivors), bytesOf(f.survivors));
    assert.notEqual(bytesOf(only.decisions), bytesOf(f.decisions));
  });

  test("§4: each decision as the rule would give it; a missing required input supplies no decision", () => {
    const one = (disp: Disp | null, n: readonly (readonly [string, Disp])[] | null = []) =>
      standing(dOf(L("d")), keyed(letters({ d: [["n", disp]], n })).lookup);
    // suppress: no survivors.
    assert.equal(bytesOf(inspectStanding(ok(one("suppress"))).survivors), survivorsHex([]));
    // ignore: d stands and only d is reached (no lookup at n is allowed).
    const ig = keyed(letters({ d: [["n", "ignore"]] }));
    const ignored = inspectStanding(ok(standing(dOf(L("d")), ig.lookup)));
    assert.deepEqual(ig.calls, [L("d")]);
    assert.equal(bytesOf(ignored.survivors), survivorsHex([L("d")]));
    assert.equal(ignored.targets, 1);
    // A withheld proof response at n: the decision is missing.
    assert.deepEqual(one(null), { ok: false, reason: "incomplete" });
    // dispute: d stands with one dispute.
    const dis = inspectStanding(ok(one("dispute")));
    assert.equal(bytesOf(dis.survivors), survivorsHex([L("d")]));
    assert.equal(bytesOf(dis.causes), causesHex([[L("n"), [], []], [L("d"), [], [L("n")]]]));
    // Empty roles: no decisions, one empty cause row and survivors {d}.
    const none = inspectStanding(ok(standing(dOf(L("d")), keyed(letters({ d: [] })).lookup)));
    assert.equal(bytesOf(none.decisions), decisionsHex([]));
    assert.equal(bytesOf(none.survivors), survivorsHex([L("d")]));
  });

  test("§5: n ignored at d but disputing e; adding k suppressing e leaves only d and f", () => {
    const base = { d: [["n", "ignore"]], e: [["n", "dispute"]], f: [], n: [] } as const;
    const run = ok(standing(dOf(L("d"), L("e"), L("f")), keyed(letters(base)).lookup));
    const f = inspectStanding(run);
    assert.equal(bytesOf(f.survivors), survivorsHex([L("d"), L("e"), L("f")]));
    // Reached {d,e,f,n}; only e has a nonempty cause set, disputes {n}.
    assert.equal(bytesOf(f.causes), causesHex([[L("d"), [], []], [L("f"), [], []], [L("n"), [], []], [L("e"), [], [L("n")]]]));
    assert.equal(bytesOf(f.decisions), decisionsHex([[L("n"), L("e"), "dispute", true], [L("n"), L("d"), "ignore", false]]));
    // The ignored pair at d still leads to n's row, reached through e.
    assert.deepEqual(rows(run, letterName).decisions.map((d) => [d.target, d.sourceRow]), [["e", 2], ["d", 2]]);
    const more = ok(standing(dOf(L("d"), L("e"), L("f")),
      keyed(letters({ ...base, e: [["n", "dispute"], ["k", "suppress"]], k: [] })).lookup));
    const g = inspectStanding(more);
    assert.equal(bytesOf(g.survivors), survivorsHex([L("d"), L("f")]));
    assert.equal(bytesOf(g.causes), causesHex([[L("d"), [], []], [L("f"), [], []], [L("k"), [], []], [L("n"), [], []], [L("e"), [L("k")], [L("n")]]]));
  });
});

// ---------------------------------------------------------------------------------------------
// §7 cycle cases after conflict checking; a landed relational operation; the three schemas

describe("§7 cycles after conflict checking and reuse of the outputs", () => {
  test("a dispute cycle from a refuses cycle; an omitted group at another seed refuses incomplete in either seed order", () => {
    const cyc = { [L("a")]: [[L("b"), "dispute"]], [L("b")]: [[L("a"), "dispute"]] } as Groups;
    assert.deepEqual(standing(dOf(L("a")), keyed(cyc).lookup), { ok: false, reason: "cycle" });
    // The other seed c sorts after a (lab "c"), then before it (lab "0"): both orders refuse incomplete.
    for (const c of [L("c"), L("0")]) {
      const k = keyed({ ...cyc, [c]: null });
      assert.deepEqual(standing(dOf(L("a"), c), k.lookup), { ok: false, reason: "incomplete" });
      assert.equal(k.calls[0], c < L("a") ? c : L("a"));
    }
    // Ignore b → a with no other route to b: only a is reached and stands.
    const k = keyed({ [L("a")]: [[L("b"), "ignore"]] });
    const run = ok(standing(dOf(L("a")), k.lookup));
    assert.deepEqual(k.calls, [L("a")]);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([L("a")]));
  });

  test("a landed where and project read the decisions; each output rebuilds to equal bytes and node counts", () => {
    const run = ok(standing(dOf(ha, hb), keyed({ [ha]: [], [hb]: [[hn, "suppress"]], [hn]: [[hm, "suppress"]], [hm]: [] }).lookup));
    const f = inspectStanding(run);
    const type = inspectValue(f.decisions).type;
    const where = checkOperation(["where", ["R"], ["field", ["row"], "effective"]], [["R", "relation", type]]);
    assert.ok(where.ok);
    const kept = runOperation(where.operation, [["R", f.decisions]]);
    assert.ok(kept.ok);
    assert.equal(bytesOf(kept.run.result), decisionsHex([[hm, hn, "suppress", true]]));
    const project = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["row"], "source"]]]]], [["R", "relation", type]]);
    assert.ok(project.ok);
    const sources = runOperation(project.operation, [["R", f.decisions]]);
    assert.ok(sources.ok);
    assert.equal(bytesOf(sources.run.result), survivorsHex([hm, hn]));
    const wrapped = (v: Value) => {
      const meter = new ExpressionWork();
      const e = checkExpression(["record", [["r", ["literal", v]]]], undefined, [], meter);
      assert.ok(e.ok);
      const before = meter.constructedNodes;
      assert.ok(runExpression(e.expression, undefined, [], meter).ok);
      return meter.constructedNodes - before;
    };
    for (const v of [f.survivors, f.causes, f.decisions]) {
      const again = makeValue(inspectValue(v).type, inspectValue(v).value);
      assert.ok(again.ok);
      assert.equal(bytesOf(again.value), bytesOf(v));
      assert.equal(wrapped(v), wrapped(again.value));
    }
    // 4 + 2S, 8 + 4V + E and 7 + 5P with S = 2, V = 4, E = 1, P = 2, plus the wrapping record's two nodes.
    assert.deepEqual([wrapped(f.survivors), wrapped(f.causes), wrapped(f.decisions)], [2 + 8, 2 + 25, 2 + 17]);
  });

  test("the three schemas hold even on empty outputs", () => {
    const f = inspectStanding(ok(standing(dOf(), keyed({}).lookup)));
    assert.deepEqual(inspectValue(f.survivors).type, REF_SET_T);
    assert.deepEqual(inspectValue(f.causes).type, { kind: "set", of: { kind: "record", fields: [
      ["disputes", { kind: "set", of: { kind: "ref" } }], ["suppressors", { kind: "set", of: { kind: "ref" } }], ["target", { kind: "ref" }],
    ] } });
    assert.deepEqual(inspectValue(f.decisions).type, { kind: "set", of: { kind: "record", fields: [
      ["disposition", { kind: "text" }], ["effective", { kind: "bool" }], ["source", { kind: "ref" }], ["target", { kind: "ref" }],
    ] } });
    for (const v of [f.survivors, f.causes, f.decisions]) assert.equal(setSize(v), 0);
  });
});

// ---------------------------------------------------------------------------------------------
// The provisional fixtures through a test adapter (spec/alg2/08-discovery.md §6 restriction)

/** Distinct symbols get distinct 32-octet labels: the ASCII id right-aligned after zero octets. */
const symLabel = (id: string) => {
  assert.ok(id.length <= 31);
  return "00".repeat(32 - id.length) + Buffer.from(id, "ascii").toString("hex");
};
const symOf = (h: string) => Buffer.from(h.replace(/^(00)+/, ""), "hex").toString("ascii");

/** Builds D and the groups from the fixture alone: scope, same occurrence, grouping, allow → suppress, omissions → null. */
function adapt(input: ExampleInput): { d: Value; groups: Groups } {
  const scope = new Set(input.evidence);
  const decided = new Map<string, Disp>();
  for (const [s, t, d] of input.decisions) decided.set(`${s} ${t}`, d === "allow" ? "suppress" : "dispute");
  const byTarget = new Map<string, Map<string, Disp | null>>();
  for (const t of input.complete) if (!byTarget.has(t)) byTarget.set(t, new Map());
  for (const [s, role, kind, t] of input.pointers) {
    if (role !== "negates" || kind !== "ref" || !scope.has(s)) continue;
    byTarget.get(t)?.set(s, decided.get(`${s} ${t}`) ?? null);
  }
  const groups: Groups = {};
  const mentioned = new Set([...input.candidates, ...input.evidence, ...input.complete, ...input.pointers.flatMap((p) => [p[0], p[3]])]);
  for (const id of mentioned) {
    const g = byTarget.get(id);
    groups[symLabel(id)] = g === undefined ? null : [...g].map(([s, d]) => [symLabel(s), d] as const);
  }
  return { d: dOf(...new Set(input.candidates.map(symLabel))), groups };
}

function asFixture(r: StandingResult): string {
  if (!r.ok) return JSON.stringify([r.reason]);
  const f = inspectStanding(r.run);
  const survivors = (inspectValue(f.survivors).value as unknown as [string, { address: Uint8Array }][][]).map((row) => symOf(hex(row[0]![1].address))).sort();
  const causes = [];
  for (let row = 0; row < f.targets; row += 1) {
    const t = standingTarget(r.run, row);
    const name = (k: number) => symOf(hex(standingDecision(r.run, k).source));
    causes.push([symOf(hex(t.target)), t.suppressors.map(name).sort(), t.disputes.map(name).sort()] as const);
  }
  causes.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return JSON.stringify(["ok", survivors, causes]);
}

describe("the provisional fixtures through the adapter", () => {
  const examples = loadSuite(CORRECTIONS_SUITE);
  test("all 26 fixtures are read", () => assert.equal(examples.length, 26));
  for (const { name, input, expected } of examples) {
    test(name, () => {
      const { d, groups } = adapt(input);
      const got = asFixture(standing(d, keyed(groups).lookup));
      assert.equal(got, expected);
      assert.equal(got, encode(provisional(input)));
    });
  }
  test("a disputed counter agrees with the provisional witness through its own index", () => {
    // A small direct comparison through the original witness's own index.
    const input: ExampleInput = {
      candidates: ["d"], evidence: ["n", "m"], complete: ["d", "n", "m"],
      pointers: [["n", "negates", "ref", "d"], ["m", "negates", "ref", "n"]], decisions: [["n", "d", "allow"], ["m", "n", "dispute"]],
    };
    const old = evaluateCorrections(input.candidates, indexIncoming({
      evidence: input.evidence, complete: input.complete,
      pointers: input.pointers.map(([source, role, kind, target]) => ({ source, role, kind, target })),
      decisions: input.decisions.map(([source, target, disposition]) => ({ source, target, disposition })),
    }));
    assert.equal(old.outcome, "ok");
    const { d, groups } = adapt(input);
    assert.equal(asFixture(standing(d, keyed(groups).lookup)), encode(provisional(input)));
  });
});

// ---------------------------------------------------------------------------------------------
// Single reads, callback arguments, ownership and malformed input

describe("reads and ownership", () => {
  test("the lookup gets one fresh 32-octet copy and no receiver; mutating it changes nothing", () => {
    const seen: Uint8Array[] = [];
    const lookup = function (this: unknown, ...args: unknown[]) {
      assert.equal(this, undefined);
      assert.equal(args.length, 1);
      const x = args[0] as Uint8Array;
      assert.ok(x instanceof Uint8Array && x.length === 32 && x.byteOffset === 0 && x.buffer.byteLength === 32);
      seen.push(x);
      const k = hex(x);
      x.fill(0xff); // the caller's copy is its own
      if (k === L("d")) return [{ source: unhex(L("n")), disposition: "suppress" }];
      if (k === L("n")) return [];
      throw new Error("guard: unrelated lookup");
    } as GroupLookup;
    const run = ok(standing(dOf(L("d")), lookup));
    assert.equal(seen.length, 2);
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("n"), [], []], [L("d"), [L("n")], []]]));
  });

  test("a proxy reply: the length once, then each own entry once in order; source once before disposition once", () => {
    const log: string[] = [];
    const entry = (s: string, d: Disp) => new Proxy({ source: unhex(s), disposition: d }, {
      get(t, p, r) {
        log.push(`${String(p)}:${s.slice(-2)}`);
        return Reflect.get(t, p, r);
      },
    });
    const arr = [entry(L("x"), "suppress"), entry(L("y"), "ignore")];
    const reply = new Proxy(arr, {
      get(t, p, r) {
        log.push(`get ${String(p)}`);
        return Reflect.get(t, p, r);
      },
      getOwnPropertyDescriptor(t, p) {
        log.push(`own ${String(p)}`);
        return Reflect.getOwnPropertyDescriptor(t, p);
      },
    });
    const groups: Record<string, unknown> = { [L("d")]: reply, [L("x")]: [] };
    ok(standing(dOf(L("d")), (t) => groups[hex(t)] as never));
    assert.deepEqual(log, [
      "get length", "own 0", "get 0", "source:78", "disposition:78", "own 1", "get 1", "source:79", "disposition:79",
    ]);
  });

  test("a disposition getter that mutates its source, and a later call that mutates a prior group, change nothing", () => {
    const src = unhex(L("n"));
    const groupD = [{ source: src, get disposition() { src.fill(0xee); return "suppress" as const; } }];
    const run = ok(standing(dOf(L("d")), (t) => {
      const k = hex(t);
      if (k === L("d")) return groupD;
      if (k === L("n")) {
        (groupD as { source: Uint8Array }[])[0]!.source = unhex(L("z"));
        return [];
      }
      throw new Error("guard: unrelated lookup");
    }));
    assert.equal(hex(standingDecision(run, 0).source), L("n"));
    assert.equal(hex(standingTarget(run, 0).target), L("n"));
  });

  test("the internal runner cannot expose writable storage of a checked relation", () => {
    const result = runStanding(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [] })).lookup, new StandingWork(), LIMITS);
    assert.ok(result.ok);
    const j = result.judged;
    const relations = [j.survivors, j.causes, j.decisions];
    const before = relations.map(bytesOf);
    for (const bytes of [...j.refs, ...j.pairSource]) bytes.fill(0);
    assert.deepEqual(relations.map(bytesOf), before);
  });

  test("private ceilings can only be lowered and are fixed before lookup", () => {
    const d = dOf(L("d"));
    const never = () => assert.fail("invalid limits must stop before lookup");
    for (const field of ["pairs", "nodes"] as const) {
      for (const n of [LIMITS[field] + 1, NaN, -1, 0.5]) {
        assert.throws(() => runStanding(d, never, new StandingWork(), { ...LIMITS, [field]: n }), TypeError);
      }
    }
    const limits = { ...LIMITS, nodes: 11 };
    assert.throws(() => runStanding(d, () => { limits.nodes = 12; return []; }, new StandingWork(), limits), ExecutionLimit);
  });

  test("the value meter must have its private state", () => {
    assert.throws(() => new StandingWork(Object.create(ValueWork.prototype)), TypeError);
    assert.throws(() => new StandingWork(new Proxy(new ValueWork(), {})), TypeError);
  });

  test("inspection returns fresh copies", () => {
    const run = ok(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [] })).lookup));
    const t = standingTarget(run, 1);
    t.target.fill(0);
    t.suppressors.push(99);
    t.decisions.length = 0;
    const d = standingDecision(run, 0);
    d.source.fill(0);
    d.target.fill(0);
    assert.equal(hex(standingTarget(run, 1).target), L("d"));
    assert.deepEqual(standingTarget(run, 1).suppressors, [0]);
    assert.deepEqual(standingTarget(run, 1).decisions, [0]);
    assert.equal(hex(standingDecision(run, 0).source), L("n"));
    assert.equal(hex(standingDecision(run, 0).target), L("d"));
  });

  test("offset and shared storage: the actual extent is copied once and kept", () => {
    const big = new Uint8Array(80);
    big.set(unhex(L("n")), 7);
    const offset = new Uint8Array(big.buffer, 7, 32);
    const shared = new Uint8Array(new SharedArrayBuffer(64), 16, 32);
    shared.set(unhex(L("m")));
    const shadowed = new Uint8Array(unhex(L("k")));
    Object.defineProperty(shadowed, "byteOffset", { value: 3 });
    const run = ok(standing(dOf(L("d")), (t) => {
      const k = hex(t);
      if (k === L("d")) return [{ source: offset, disposition: "dispute" }, { source: shared, disposition: "dispute" }, { source: shadowed, disposition: "dispute" }];
      if (k === L("n")) {
        big.fill(1);
        shared.fill(2);
        return [];
      }
      if (k === L("m") || k === L("k")) return [];
      throw new Error("guard: unrelated lookup");
    }));
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("k"), [], []], [L("m"), [], []], [L("n"), [], []], [L("d"), [], [L("k"), L("m"), L("n")]]]));
  });

  test("malformed replies, entries, sources and dispositions throw TypeError", () => {
    const at = (group: unknown) => () => standing(dOf(L("d")), (t) => {
      if (hex(t) === L("d")) return group as never;
      return [];
    });
    const n = () => unhex(L("n"));
    assert.throws(at(undefined), TypeError);
    assert.throws(at({ length: 0 }), TypeError);
    assert.throws(at("[]"), TypeError);
    assert.throws(at([{ source: n(), disposition: "suppress" }, { source: unhex(L("m")), disposition: "allow" }]), TypeError, "a bad last entry");
    for (const d of ["allow", "Ignore", "", undefined, 1, new String("ignore")]) {
      assert.throws(at([{ source: n(), disposition: d }]), TypeError);
    }
    for (const s of [Array.from(n()), new Uint16Array(32), new Uint8ClampedArray(32), new Uint8Array(31), new Uint8Array(33), undefined, L("n")]) {
      assert.throws(at([{ source: s, disposition: "ignore" }]), TypeError);
    }
    const longer = new Uint8Array(33);
    Object.defineProperty(longer, "length", { value: 32 });
    assert.throws(at([{ source: longer, disposition: "ignore" }]), TypeError, "the actual extent decides");
    assert.throws(at([null]), TypeError);
    assert.throws(at([1]), TypeError);
    assert.throws(at([Object.assign([], { source: n(), disposition: "ignore" })]), TypeError);
    // A duplicate source in one group throws even with equal decisions.
    assert.throws(at([{ source: n(), disposition: "ignore" }, { source: n(), disposition: "ignore" }]), TypeError);
    assert.throws(at([{ source: n(), disposition: "suppress" }, { source: n(), disposition: "dispute" }]), TypeError);
    // A hole, and an inherited entry.
    const holed = [{ source: n(), disposition: "ignore" }, , { source: unhex(L("m")), disposition: "ignore" }];
    assert.throws(at(holed), TypeError);
    const inherited: unknown[] = [];
    inherited.length = 1;
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: { source: n(), disposition: "ignore" } }));
    assert.throws(at(inherited), TypeError);
  });

  test("forged handles, meters, schemas and lookups throw TypeError before any lookup, even on empty D", () => {
    const never: GroupLookup = () => assert.fail("no lookup before the checks");
    const fake = Object.create(Object.getPrototypeOf(dOf()));
    assert.throws(() => standing(fake, never), TypeError);
    assert.throws(() => standing({} as never, never), TypeError);
    assert.throws(() => standing(dOf(L("d")), never, {} as never), TypeError);
    assert.throws(() => standing(dOf(), never, Object.create(StandingWork.prototype)), TypeError);
    assert.throws(() => new StandingWork({} as never), TypeError);
    const wrong = [
      makeValue({ kind: "set", of: { kind: "ref" } }, []),
      makeValue({ kind: "set", of: { kind: "record", fields: [["ref", { kind: "key" }]] } }, []),
      makeValue({ kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }], ["x", { kind: "text" }]] } }, []),
      makeValue({ kind: "list", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } }, []),
    ];
    for (const w of wrong) {
      assert.ok(w.ok);
      assert.throws(() => standing(w.value, never), TypeError);
    }
    for (const bad of [null, undefined, {}, "f"]) assert.throws(() => standing(dOf(L("d")), bad as never), TypeError);
  });

  test("invalid row positions throw RangeError", () => {
    const run = ok(standing(dOf(L("d")), keyed(letters({ d: [["n", "suppress"]], n: [] })).lookup));
    for (const bad of [-1, 2, 1.5, NaN, "0", Infinity]) assert.throws(() => standingTarget(run, bad as never), RangeError);
    for (const bad of [-1, 1, 0.5, "0"]) assert.throws(() => standingDecision(run, bad as never), RangeError);
    assert.throws(() => standingTarget({} as never, 0), TypeError);
    assert.ok(isStanding(run));
    assert.ok(!isStanding({}));
  });

  test("host exceptions from the lookup and from getters propagate unchanged", () => {
    const boom = new Error("host");
    assert.throws(() => standing(dOf(L("d")), () => { throw boom; }), (e) => e === boom);
    assert.throws(() => standing(dOf(L("d")), () => [{ get source() { throw boom; }, disposition: "ignore" }] as never), (e) => e === boom);
    assert.throws(() => standing(dOf(L("d")), () => [{ source: unhex(L("n")), get disposition() { throw boom; } }] as never), (e) => e === boom);
  });

  test("nested calls on one meter stay independent", () => {
    const meter = new StandingWork();
    let inner: StandingResult | undefined;
    const outer = ok(standing(dOf(L("d")), (t) => {
      const k = hex(t);
      if (k === L("d")) {
        inner = standing(dOf(L("e")), keyed(letters({ e: [["n", "dispute"]], n: [] })).lookup, meter);
        return [{ source: unhex(L("n")), disposition: "suppress" }];
      }
      if (k === L("n")) return [];
      throw new Error("guard: unrelated lookup");
    }, meter));
    assert.equal(bytesOf(inspectStanding(outer).causes), causesHex([[L("n"), [], []], [L("d"), [L("n")], []]]));
    assert.equal(bytesOf(inspectStanding(ok(inner!)).causes), causesHex([[L("n"), [], []], [L("e"), [], [L("n")]]]));
    assert.deepEqual([meter.calls, meter.lookups, meter.pairs], [2, 4, 2]);
  });

  test("the pair ceiling is local to one call on a reused meter", () => {
    const meter = new StandingWork();
    const limits: StandingLimits = { pairs: 2, nodes: LIMITS.nodes };
    const groups = letters({ d: [["n", "dispute"], ["m", "ignore"]], n: [] });
    for (let i = 0; i < 3; i += 1) assert.ok(runStanding(dOf(L("d")), keyed(groups).lookup, meter, limits).ok);
    assert.equal(meter.pairs, 6);
  });
});

// ---------------------------------------------------------------------------------------------
// Work and bounds

/** A 32-octet label holding i big-endian in its last four octets, after a one-octet tag. */
const num = (tag: number, i: number) => {
  const b = new Uint8Array(32);
  b[0] = tag;
  new DataView(b.buffer).setUint32(28, i);
  return hex(b);
};

describe("work and bounds", () => {
  test("40 layers of two shared suppressors: one lookup and one judgment per vertex, two visits per edge", () => {
    const layers = 40;
    const layer = (k: number) => (k === 0 ? [L("d")] : [num(1, k), num(2, k)]);
    const groups: Groups = {};
    for (let k = 0; k <= layers; k += 1) {
      for (const id of layer(k)) groups[id] = k === layers ? [] : layer(k + 1).map((s) => [s, "suppress"] as const);
    }
    const meter = new StandingWork();
    const k = keyed(groups, 81);
    const run = ok(standing(dOf(L("d")), k.lookup, meter));
    assert.equal(new Set(k.calls).size, 81);
    // 81 reached Refs, 2 + 39 × 4 = 158 pairs; layers 2, 4, …, 40 stand and act on 4 edges each: 80 effective.
    assert.deepEqual([meter.lookups, meter.judged, meter.pairs, meter.admitted, meter.effective, meter.edgeVisits], [81, 81, 158, 158, 80, 316]);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([L("d")]));
    assert.deepEqual([meter.causeLinks, meter.decisionLinks, meter.sourceLinks], [80, 158, 158]);
    assert.deepEqual([meter.survivorNodes, meter.causeNodes, meter.decisionNodes], [6, 8 + 4 * 81 + 80, 7 + 5 * 158]);
    assert.equal(meter.retained, 4 * 81 + 2 * 82 + 80 + 6 * 158);
    // Sorting stays within N log2(N + 1) for N = 81 + 158 vertices plus pairs.
    assert.ok(meter.sortComparisons <= 239 * Math.log2(240));
  });

  test("a chain of 13,105 suppressions: the leaf stands, the candidate falls, decisions use 65,532 nodes; one more edge stops", () => {
    const n = 13_105;
    const groups: Groups = {};
    for (let i = 0; i < n; i += 1) groups[num(3, i)] = [[num(3, i + 1), "suppress"]];
    groups[num(3, n)] = [];
    const meter = new StandingWork();
    const run = ok(standing(dOf(num(3, 0)), keyed(groups, n + 1).lookup, meter));
    assert.equal(meter.decisionNodes, 65_532);
    const f = inspectStanding(run);
    assert.equal(setSize(f.survivors), 0);
    assert.equal(f.targets, n + 1);
    // Decisions sort effective last and then by source: the last row is the leaf's effective pair. Follow its source.
    const last = standingDecision(run, n - 1);
    assert.deepEqual([hex(last.source), hex(last.target), last.effective], [num(3, n), num(3, n - 1), true]);
    const leaf = standingTarget(run, last.sourceRow!);
    assert.deepEqual([hex(leaf.target), leaf.standing, leaf.decisions], [num(3, n), true, []]);
    // The candidate c0 falls: sources c2, c4, …, c13104 fall, so 6,552 ineffective rows precede c1 → c0.
    const c1 = standingDecision(run, 6_552);
    assert.deepEqual([hex(c1.source), hex(c1.target), c1.effective], [num(3, 1), num(3, 0), true]);
    assert.equal(standingTarget(run, standingDecision(run, 6_551).sourceRow!).standing, false);
    groups[num(3, 0)] = [[num(3, 1), "suppress"], [num(4, 0), "ignore"]];
    assert.throws(() => standing(dOf(num(3, 0)), keyed(groups, n + 1).lookup), ExecutionLimit);
  });

  test("16,382 isolated seeds fit causes exactly; one effective edge stops; a self-dispute instead refuses cycle", () => {
    const count = 16_382;
    const ids = Array.from({ length: count }, (_, i) => num(5, i));
    const groups: Groups = Object.fromEntries(ids.map((id) => [id, []]));
    const D = dOf(...ids);
    const meter = new StandingWork();
    ok(standing(D, keyed(groups, count).lookup, meter));
    assert.equal(meter.causeNodes, 65_536);
    assert.throws(() => standing(D, keyed({ ...groups, [ids[0]!]: [[ids[1]!, "dispute"]] }, count).lookup), ExecutionLimit);
    assert.deepEqual(standing(D, keyed({ ...groups, [ids[0]!]: [[ids[0]!, "dispute"]] }, count).lookup), { ok: false, reason: "cycle" });
  });

  test("under a lowered output bound a cycle still precedes size, even where decisions alone exceed it", () => {
    const limits: StandingLimits = { pairs: LIMITS.pairs, nodes: 20 };
    // Reached d and a, one effective pair, three pairs: survivors 4 + 2 = 6, causes 8 + 8 + 1 = 17, decisions 7 + 15 = 22.
    const acyclic = letters({ d: [["a", "dispute"], ["b", "ignore"], ["c", "ignore"]], a: [] });
    const meter = new StandingWork();
    assert.throws(() => runStanding(dOf(L("d")), keyed(acyclic).lookup, meter, limits), ExecutionLimit);
    assert.deepEqual([meter.judged, meter.decisionNodes], [2, 0]);
    // A self-dispute at a: four pairs, decisions alone 27 nodes, yet cycle.
    const cyclic = letters({ d: [["a", "dispute"], ["b", "ignore"], ["c", "ignore"]], a: [["a", "dispute"]] });
    assert.deepEqual(runStanding(dOf(L("d")), keyed(cyclic).lookup, new StandingWork(), limits), { ok: false, reason: "cycle" });
  });

  test("a small pair ceiling split across two groups fits, then an extra ignore stops before the second group's first entry", () => {
    const limits: StandingLimits = { pairs: 3, nodes: LIMITS.nodes };
    const fits = letters({ d: [["n", "suppress"], ["k", "ignore"]], n: [["m", "ignore"]] });
    assert.ok(runStanding(dOf(L("d")), keyed(fits).lookup, new StandingWork(), limits).ok);
    const second = new Proxy([{ source: unhex(L("m")), disposition: "ignore" }, { source: unhex(L("j")), disposition: "ignore" }], {
      get(t, p, r) {
        if (p !== "length") throw new Error("guard: an entry was read");
        return Reflect.get(t, p, r);
      },
    });
    const groups: Record<string, unknown> = { [L("d")]: [{ source: unhex(L("n")), disposition: "suppress" }, { source: unhex(L("k")), disposition: "ignore" }], [L("n")]: second };
    assert.throws(() => runStanding(dOf(L("d")), (t) => groups[hex(t)] as never, new StandingWork(), limits), ExecutionLimit);
  });

  test("a 65,537-entry first group stops before any entry", () => {
    const sparse: unknown[] = [];
    sparse.length = 65_537;
    const guarded = new Proxy(sparse, {
      get(t, p, r) {
        if (p !== "length") throw new Error("guard: an entry was read");
        return Reflect.get(t, p, r);
      },
      getOwnPropertyDescriptor() {
        throw new Error("guard: an entry was inspected");
      },
    });
    assert.throws(() => standing(dOf(L("d")), () => guarded as never), ExecutionLimit);
    assert.equal(LIMITS.pairs, 65_536);
  });

  test("the ValueWork receives the output construction", () => {
    const values = new ValueWork();
    const meter = new StandingWork(values);
    ok(standing(dOf(L("d"), L("e"), L("f")), keyed(letters(FORK)).lookup, meter));
    assert.equal(meter.values, values);
    assert.ok(values.comparisons === meter.sortComparisons && meter.sortComparisons > 0);
    assert.equal(values.typeNodes + values.valueNodes, 6 + 47 + 62);
  });
});

// ---------------------------------------------------------------------------------------------
// Named faults. Each test is small, guarded and fails alone on its mutant.

const small = (D: string[], spec: Record<string, readonly (readonly [string, Disp | null])[] | null>, guard = 16) => {
  const k = keyed(letters(spec), guard);
  return { result: standing(dOf(...D.map(L)), k.lookup), calls: k.calls };
};

describe("named faults", () => {
  test("fault: follow ignore", () => {
    const { result, calls } = small(["d"], { d: [["n", "ignore"]] });
    ok(result);
    assert.deepEqual(calls, [L("d")]);
  });

  test("fault: drop an ignored decision", () => {
    const run = ok(small(["d"], { d: [["n", "ignore"]] }).result);
    assert.equal(bytesOf(inspectStanding(run).decisions), decisionsHex([[L("n"), L("d"), "ignore", false]]));
  });

  test("fault: merge decisions by source alone", () => {
    const run = ok(small(["d", "e"], { d: [["n", "suppress"]], e: [["n", "dispute"]], n: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).decisions), decisionsHex([[L("n"), L("e"), "dispute", true], [L("n"), L("d"), "suppress", true]]));
  });

  test("fault: skip disputes in reach", () => {
    const { result, calls } = small(["d"], { d: [["n", "dispute"]], n: [["m", "suppress"]], m: [] });
    const run = ok(result);
    assert.deepEqual(calls, [L("d"), L("n"), L("m")]);
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("d"), [], []], [L("m"), [], []], [L("n"), [L("m")], []]]));
  });

  test("fault: treat dispute as suppression", () => {
    const run = ok(small(["d"], { d: [["n", "dispute"]], n: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([L("d")]));
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("n"), [], []], [L("d"), [], [L("n")]]]));
  });

  test("fault: let a suppressed source dispute", () => {
    const run = ok(small(["d"], { d: [["n", "dispute"]], n: [["m", "suppress"]], m: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).decisions), decisionsHex([[L("n"), L("d"), "dispute", false], [L("m"), L("n"), "suppress", true]]));
  });

  test("fault: erase an ineffective suppression", () => {
    const run = ok(small(["d"], { d: [["n", "suppress"]], n: [["m", "suppress"]], m: [] }).result);
    const r = rows(run, letterName);
    // Effective false sorts first: n → d (0), then m → n (1).
    assert.deepEqual(r.decisions.map((d) => [d.source, d.target, d.effective]), [["n", "d", false], ["m", "n", true]]);
    assert.deepEqual(r.targets.find((t) => t.target === "d")!.decisions, [0]);
  });

  test("fault: lose a second effective suppressor", () => {
    const run = ok(small(["d"], { d: [["x", "suppress"], ["y", "suppress"]], x: [], y: [] }).result);
    assert.deepEqual(standingTarget(run, 2).suppressors, [0, 1]);
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("x"), [], []], [L("y"), [], []], [L("d"), [L("x"), L("y")], []]]));
  });

  test("fault: let a dispute block a source's own suppression", () => {
    const run = ok(small(["e"], { e: [["n", "suppress"]], n: [["k", "dispute"]], k: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([]));
    assert.equal(bytesOf(inspectStanding(run).decisions), decisionsHex([[L("k"), L("n"), "dispute", true], [L("n"), L("e"), "suppress", true]]));
  });

  test("fault: include standing noncandidates in survivors", () => {
    const run = ok(small(["d"], { d: [["n", "dispute"]], n: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).survivors), survivorsHex([L("d")]));
  });

  test("fault: drop empty causes", () => {
    const run = ok(small(["d", "e"], { d: [], e: [] }).result);
    assert.equal(bytesOf(inspectStanding(run).causes), causesHex([[L("d"), [], []], [L("e"), [], []]]));
  });

  test("fault: link by input order", () => {
    // Supplied y before x and the dispute before the suppressions: links follow the sorted decisions rows.
    const run = ok(small(["d"], { d: [["k", "dispute"], ["y", "suppress"], ["x", "suppress"]], k: [], x: [], y: [] }).result);
    // Decisions: k → d dispute (0), x → d suppress (1), y → d suppress (2). Causes row 3 is d.
    const d = standingTarget(run, 3);
    assert.deepEqual([d.suppressors, d.disputes, d.decisions], [[1, 2], [0], [0, 1, 2]]);
  });

  test("fault: omit an ineffective or ignored decision from its target's list", () => {
    const run = ok(small(["f"], { f: [["w", "suppress"], ["n", "ignore"]], w: [["x", "suppress"]], x: [] }).result);
    // Decisions: n → f ignore (0), w → f suppress false (1), x → w suppress true (2). Causes: f, x, w.
    assert.deepEqual(standingTarget(run, 0).decisions, [0, 1]);
  });

  test("fault: give an unreached source a row", () => {
    const run = ok(small(["d"], { d: [["q", "ignore"]] }).result);
    assert.equal(standingDecision(run, 0).sourceRow, null);
  });

  test("fault: return null for the source of an ignored pair that was reached another way", () => {
    const run = ok(small(["e", "f"], { e: [["n", "suppress"]], f: [["n", "ignore"]], n: [] }).result);
    // Causes: f, n (empty), e {n}. Decisions: n → f ignore (0), n → e suppress (1); both sources are row 1.
    assert.deepEqual([standingDecision(run, 0).sourceRow, standingDecision(run, 1).sourceRow], [1, 1]);
  });

  test("a later path reaches the source of an earlier ignore", () => {
    const run = ok(small(["d"], {
      d: [["n", "ignore"], ["x", "dispute"]], x: [["n", "suppress"]], n: [],
    }).result);
    // n suppresses x, so the dispute at d has no effect. Empty cause rows d,n precede x.
    assert.deepEqual(standingTarget(run, 0).decisions, [0, 1]);
    assert.equal(standingDecision(run, 1).sourceRow, 1);
    assert.equal(standingDecision(run, 0).sourceRow, 2);
  });

  test("fault: conflate a missing leaf with an empty group", () => {
    assert.deepEqual(small(["d"], { d: [["n", "suppress"]], n: null }).result, { ok: false, reason: "incomplete" });
  });

  test("fault: return cycle before checking completeness", () => {
    assert.deepEqual(small(["a", "c"], { a: [["b", "dispute"]], b: [["a", "dispute"]], c: null }).result, { ok: false, reason: "incomplete" });
  });

  test("fault: disregard a dispute-only cycle", () => {
    assert.deepEqual(small(["a"], { a: [["b", "dispute"]], b: [["a", "dispute"]] }).result, { ok: false, reason: "cycle" });
  });

  test("fault: revisit a shared source", () => {
    const { result, calls } = small(["d"], { d: [["a", "suppress"], ["b", "suppress"]], a: [["s", "dispute"]], b: [["s", "dispute"]], s: [] });
    ok(result);
    assert.equal(calls.filter((c) => c === L("s")).length, 1);
    assert.equal(calls.length, 4);
  });

  test("fault: reset the pair ceiling between groups", () => {
    const limits: StandingLimits = { pairs: 3, nodes: LIMITS.nodes };
    const groups = letters({ d: [["n", "suppress"], ["k", "ignore"]], n: [["m", "ignore"], ["j", "ignore"]] });
    assert.throws(() => runStanding(dOf(L("d")), keyed(groups, 4).lookup, new StandingWork(), limits), ExecutionLimit);
  });
});
