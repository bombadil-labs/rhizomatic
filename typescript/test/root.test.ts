// Slice 4.7 (docs/alg2/4-7-root.md), evidence 1: every root of invocation cases §§1–2 and 6–8 that
// can bind, all four roots of §12 and the three opening questions. Each expected item is
// assembled by the hand encoder of ./invocation-fixture.ts from the fields the cases state and
// checked against the published lengths and digests before any witness call; the decisions are
// listed by hand from the declared sites of each program. Every emitted root is read back by the
// 4.5 reader with its digest, rebuilt from the inspected fields by the independent re-encoder, and
// compared with separately decoded claims, every pair within each table.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { compareObservations } from "../src/observation.ts";
import { makeValue } from "../src/value.ts";
import { runProgramObserved, type Decision } from "../src/program.ts";
import { decodeInvocation, identityBytes, invocationPin } from "../src/invocation.ts";
import {
  compareRoot, isRootBinding, rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection, RootWork, type RootBinding,
} from "../src/root.ts";
import { selectionGraph as selectionGraphOf, selectionLinks } from "../src/publication.ts";
import {
  A_DIGEST, A_PUBLISHED, A_SPEC, B_DIGEST, B_PUBLISHED, B_SPEC, C_DIGEST, C_PUBLISHED, C_SPEC, COMP_A, COMP_B, CONNECT_SPEC, E_DIGEST,
  E_PUBLISHED, E_RESTRICTION, E_SPEC, EIGHT, EIGHT_SPECS, gArg, K_PUB, ONE_PUB, R_ARG, rebuild, refArg, rootHex, ROSTER_1, ROSTER_2, SEVEN,
  SEVEN_SPECS, SIX, SIX_SPECS, path, qBN, withdrawalMember, type RootSpec,
} from "./invocation-fixture.ts";
import { BODY, BR, H, JONE, P, PIN, POLICY, REF, TWO, ONE as ONE_BYTES } from "./publication-fixture.ts";
import { bs, e as E_REF, o1, J } from "./hand.ts";
import { CONNECT } from "./connect-fixture.ts";
import { LOOSE } from "./loose-fixture.ts";
import { COMPARE, PARENT, WINDOW } from "./restrictions-fixture.ts";
import {
  bound, choiceOf, claim, clean, col, E_PARENT, FILTER, FILTER_PIN, go, hex, K_FILTER, K_FILTER_REF, MID, GRAND_PARENT, outcome, pairValue,
  recorder, RELAY, selectionOf, sha, sites, unhex, type Armed,
} from "./root-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const R = () => pairValue(R_ARG);
/** The emitted root as hex, its digest and the published checks: length and digest by hand first. */
function expectRoot(b: RootBinding, spec: RootSpec, published: { octets: number; digest: string }) {
  const h = clean(rootHex(spec));
  assert.deepEqual([h.length / 2, sha(h)], [published.octets, published.digest], "the hand item matches the published table");
  assert.equal(hex(rootBindingBytes(b)), h);
  assert.equal(hex(rootBindingDigest(b)), published.digest);
  assert.equal(rootBindingLength(b), published.octets);
  // The 4.5 reader accepts the emitted bytes with their digest, and the inspected fields re-encode to them.
  const d = decodeInvocation("root", rootBindingBytes(b), rootBindingDigest(b));
  assert.ok(d.ok, "the emitted root passes the default reader");
  assert.equal(clean(rebuild(d.identity)), h);
}
/** compareRoot of each binding with each claim: true exactly on the diagonal. */
function crossCheck(bindings: readonly RootBinding[], claims: readonly string[]) {
  const ids = claims.map((h) => claim(h, sha(h)));
  for (let i = 0; i < bindings.length; i += 1) {
    for (let j = 0; j < ids.length; j += 1) {
      assert.equal(compareRoot(bindings[i]!, ids[j]!), clean(claims[i]!) === clean(claims[j]!), `binding ${i} against claim ${j}`);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// §1 One answer, three bound questions

describe("invocations §1: A, B and C", () => {
  const A = () => bound(go({ selection: selectionOf(hex(P), []), args: [["r", R()]], answers: ["keep"] }));
  const B = () => bound(go({ selection: selectionOf(hex(P), [], [choiceOf([], BODY.KP, PIN.P)]), args: [["r", R()]], answers: ["keep"] }));
  const C = () => bound(go({ selection: selectionOf(hex(H), [hex(P)], [choiceOf([0n], BODY.KP, PIN.P)]), args: [["r", R()]], answers: ["keep"] }));

  test("each root equals the published block and digest, reads back and rebuilds", () => {
    assert.equal(clean(rootHex(A_SPEC)), clean(A_PUBLISHED));
    assert.equal(clean(rootHex(B_SPEC)), clean(B_PUBLISHED));
    assert.equal(clean(rootHex(C_SPEC)), clean(C_PUBLISHED));
    expectRoot(A(), A_SPEC, { octets: 100, digest: A_DIGEST });
    expectRoot(B(), B_SPEC, { octets: 136, digest: B_DIGEST });
    expectRoot(C(), C_SPEC, { octets: 137, digest: C_DIGEST });
  });

  test("every pair: each binding matches only its own claim", () => {
    crossCheck([A(), B(), C()], [A_PUBLISHED, B_PUBLISHED, C_PUBLISHED]);
  });

  test("the rows of r supplied in the reverse order name the same relation and the same root", () => {
    const rev = makeValue({ kind: "set", of: { kind: "record", fields: [["ok", { kind: "bool" }]] } },
      [[["ok", { kind: "bool", value: true }]], [["ok", { kind: "bool", value: false }]]]);
    assert.ok(rev.ok);
    const a = bound(go({ selection: selectionOf(hex(P), []), args: [["r", rev.value]], answers: ["keep"] }));
    assert.equal(hex(rootBindingDigest(a)), A_DIGEST);
  });

  test("equal Answers hide three different questions: the observations agree, the roots do not", () => {
    // Run each program in memory (4.1) to show the equal Answer; the roots come from bindings.
    const ob = (root: string, items: string[]) => {
      const sel = selectionOf(root, items);
      const r = runProgramObserved(selectionGraphOf(sel), [["r", R()]], ["keep"], "answer", null, [], [], [], () => true);
      assert.ok(r.ok);
      return r.observation;
    };
    const a = ob(hex(P), []);
    const c = ob(hex(H), [hex(P)]);
    assert.equal(compareObservations(a, c, "answer"), "equal");
    assert.notEqual(hex(rootBindingDigest(A())), hex(rootBindingDigest(C())));
    assert.notEqual(hex(rootBindingDigest(A())), hex(rootBindingDigest(B())));
  });
});


// ---------------------------------------------------------------------------------------------
// §2 Pass one narrowed source

describe("invocations §2: E and its variations", () => {
  const sel = () => selectionOf(E_PARENT, [FILTER]);
  const table = (o: { b?: string; c?: string; bChoice?: string; cChoice?: string } = {}, armed?: Armed) => [
    col({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }, armed),
    col({ name: "B", source: "52", revision: o.b ?? "12", boundary: "02", choice: o.bChoice ?? "08" }, armed),
    col({ name: "C", source: "52", revision: o.c ?? "12", boundary: "03", cutoffs: [[1, -1n, false]], choice: o.cChoice ?? "08" }, armed),
  ];
  const E = (o: Parameters<typeof table>[0] & { assignments?: [string, (number | number[])[]][]; restrictions?: Parameters<typeof go>[0]["restrictions"]; decide?: (d: Decision) => boolean; armed?: Armed; selection?: ReturnType<typeof sel> } = {}) =>
    go({
      selection: o.selection ?? sel(), args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n, table: table(o, o.armed),
      assignments: o.assignments ?? [["s", [0, 1]]], restrictions: o.restrictions ?? [[[0], 0, [[1, 2]]]], ...(o.decide === undefined ? {} : { decide: o.decide }),
    });

  test("E: 143 octets and the published digest; no route is read", () => {
    assert.equal(clean(rootHex(E_SPEC)), clean(E_PUBLISHED));
    const armed: Armed = { log: [] };
    const rec = recorder();
    expectRoot(bound(E({ armed, decide: rec.decide })), E_SPEC, { octets: 143, digest: E_DIGEST });
    assert.deepEqual(armed.log, []);
    // Execution, the root slot, the argument at 0 and the child slot at [0], which receives C from position 1.
    assert.deepEqual(sites(rec.seen), [["execution", [], null], ["slot", [], 0], ["argument", [], 0], ["slot", [0], 0]]);
    assert.deepEqual(rec.seen[3], { kind: "slot", path: [0], ordinal: 0, columns: [2], parents: [1] });
  });

  test("the union (A,(B,A)) and B and C advancing together to 13 keep the root", () => {
    assert.equal(hex(rootBindingDigest(bound(E({ assignments: [["s", [0, [1, 0]]]] })))), E_DIGEST);
    assert.equal(hex(rootBindingDigest(bound(E({ b: "13", c: "13" })))), E_DIGEST);
  });

  test("B advancing alone while C stays at 12: invalid-binding at instructions[0]/slots[0]", () => {
    assert.equal(outcome(E({ b: "13" })), `invalid-binding [["instructions",0],["slots",0]]`);
  });

  test("a new trust choice for B that C inherits: new root, derived by hand", () => {
    const spec: RootSpec = { ...E_SPEC, slots: [[COMP_A, ["B", "52", "02", [], ["54", "09"]]]] };
    const h = clean(rootHex(spec));
    const b = bound(E({ bChoice: "09", cChoice: "09" }));
    assert.equal(hex(rootBindingBytes(b)), h);
    assert.notEqual(sha(h), E_DIGEST);
  });

  test("retain B unchanged as [[1]]: 134 octets; remove all restrictions: 127 octets", () => {
    expectRoot(bound(E({ restrictions: [[[0], 0, [[1]]]] })), { ...E_SPEC, restrictions: [[[0], 0, [[1]]]] },
      { octets: 134, digest: "da2252400bf7c76763dfc25b0f81bd8dd52574b08d7db5870ad11512bd39c0d7" });
    expectRoot(bound(E({ restrictions: [] })), { ...E_SPEC, restrictions: [] },
      { octets: 127, digest: "e202f8c72195fa154599cb3b6f79be3d338ace5e409aed6c0835f9bb1ed14512" });
  });

  test("deny combining A and B: invalid-binding at slots[0], before any child decision", () => {
    const rec = recorder((d) => d.kind === "slot" && d.path.length === 0);
    assert.equal(outcome(E({ decide: rec.decide })), `invalid-binding [["slots",0]]`);
    assert.deepEqual(sites(rec.seen), [["execution", [], null], ["slot", [], 0]]);
  });

  test("the grandchild: component 1 of the child slot does not exist; [[0]] retains all and must be omitted", () => {
    const g = selectionOf(GRAND_PARENT, [MID, FILTER]);
    const site = `invalid-binding [["instructions",0],["instructions",0],["slots",0]]`;
    assert.equal(outcome(E({ selection: g, restrictions: [[[0], 0, [[1, 2]]], [[0, 0], 0, [[1]]]] })), site);
    assert.equal(outcome(E({ selection: g, restrictions: [[[0], 0, [[1, 2]]], [[0, 0], 0, [[0]]]] })), site);
    // Without the grandchild restriction the root carries only the one at [0], under the new pin.
    const ok = bound(E({ selection: g }));
    assert.equal(hex(rootBindingBytes(ok)), clean(rootHex({ ...E_SPEC, pin: sha(GRAND_PARENT) })));
  });
});

// ---------------------------------------------------------------------------------------------
// §6 One and Two across the three snapshots

const REV = { start: { M: "01", A: "01" }, withdraw: { M: "02", A: "01" }, restore: { M: "02", A: "02" } } as const;
type Snap = keyof typeof REV;
const labTable = (s: Snap, choice = "01", armed?: Armed) => [
  col({ name: "R", source: "52", revision: "01", choice }, armed),
  col({ name: "E", source: "45", revision: "01", choice }, armed),
  col({ name: "M", source: "4d", revision: REV[s].M, choice }, armed),
  col({ name: "A", source: "41", revision: REV[s].A, choice }, armed),
];
const labArgs = (edition: 1 | 2 = 1): [string, ReturnType<typeof pairValue>][] => [
  ["report", pairValue(refArg(o1))], ["budget", pairValue(refArg(E_REF))],
  ["g", pairValue(edition === 1 ? gArg(ROSTER_1, "01") : gArg(ROSTER_2, "02"))],
];
const labBind = (changes: number[] = [2, 3]): [string, number[]][] => [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", changes]];
const ONE_SEL = () => selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
const lab = (o: {
  selection?: ReturnType<typeof ONE_SEL>; snap?: Snap; edition?: 1 | 2; level?: "answer" | "replay"; candidates?: string[];
  changes?: number[]; decide?: (d: Decision) => boolean; armed?: Armed; reversed?: boolean;
} = {}) => go({
  selection: o.selection ?? ONE_SEL(), args: o.reversed === true ? labArgs(o.edition).reverse() : labArgs(o.edition), answers: ["verdicts"],
  candidates: o.candidates ?? ["support"], level: o.level ?? "replay", table: labTable(o.snap ?? "withdraw", "01", o.armed),
  assignments: labBind(o.changes), ...(o.decide === undefined ? {} : { decide: o.decide }),
});

/** One's fifteen decisions, by hand from its declared sites: execution, four root slots, the policy call at 1
 * (its arguments, its slot s and its two reads), the reads at 2, 7, 13, 18, 19 and the correction at 24. */
const ONE_SITES = [
  ["execution", [], null], ["slot", [], 0], ["slot", [], 1], ["slot", [], 2], ["slot", [], 3],
  ["argument", [], 1], ["slot", [1], 0], ["key", [1], 0], ["key", [1], 1],
  ["key", [], 2], ["key", [], 7], ["key", [], 13], ["key", [], 18], ["key", [], 19], ["correction", [], 24],
] as const;

describe("invocations §6: which lab question survived the withdrawal?", () => {
  test("One's root is the same at Start, Withdraw and Restore: 461 octets, member 53 of the file; no route is read", () => {
    const roots = (["start", "withdraw", "restore"] as const).map((snap) => {
      const armed: Armed = { log: [] };
      const b = bound(lab({ snap, armed }));
      assert.deepEqual(armed.log, []);
      return b;
    });
    for (const b of roots) expectRoot(b, SIX_SPECS.one, SIX.one);
    assert.equal(hex(rootBindingBytes(roots[0]!)), hex(withdrawalMember(53)));
  });

  test("the original fifteen decisions of One, in walk order; the execution decision carries the publication", () => {
    const rec = recorder();
    bound(lab({ decide: rec.decide }));
    assert.deepEqual(sites(rec.seen), ONE_SITES);
    assert.deepEqual(rec.seen[0], {
      kind: "execution", path: [], pin: PIN.ONE, selection: ["verdicts"], level: "replay", candidates: ["support"], batch: false,
      publications: [{ path: [], ref: ONE_PUB }],
    });
    assert.ok(Object.isFrozen(rec.seen[0]) && Object.isFrozen((rec.seen[0] as { publications: object[] }).publications[0]));
  });

  test("Two without a publication, One directly, edition 02, Answer with and without the designation, changes (A,M)", () => {
    const two = bound(lab({ selection: selectionOf(hex(TWO), [hex(POLICY)]) }));
    const direct = bound(lab({ selection: selectionOf(hex(ONE_BYTES), [hex(POLICY)]) }));
    const edition2 = bound(lab({ edition: 2 }));
    const answerDesignating = bound(lab({ level: "answer" }));
    const answerBare = bound(lab({ level: "answer", candidates: [] }));
    const changesAM = bound(lab({ changes: [3, 2] }));
    const one = bound(lab());
    expectRoot(two, SIX_SPECS.two, SIX.two);
    expectRoot(direct, SIX_SPECS.direct, SIX.direct);
    expectRoot(edition2, SIX_SPECS.edition2, SIX.edition2);
    expectRoot(answerDesignating, SIX_SPECS.answerDesignating, SIX.answerDesignating);
    expectRoot(answerBare, SIX_SPECS.answerBare, SIX.answerBare);
    expectRoot(changesAM, SIX_SPECS.changesAM, SIX.changesAM);
    const all = [one, two, direct, edition2, answerDesignating, answerBare, changesAM];
    const names = ["one", "two", "direct", "edition2", "answerDesignating", "answerBare", "changesAM"] as const;
    crossCheck(all, names.map((n) => rootHex(SIX_SPECS[n])));
  });

  test("reversed argument supply and a different table order with the positions adjusted keep One's root", () => {
    const t = labTable("withdraw");
    const order = [3, 1, 0, 2]; // A, E, R, M
    const b = bound(go({
      selection: ONE_SEL(), args: labArgs().reverse(), answers: ["verdicts"], candidates: ["support"], level: "replay",
      table: order.map((i) => t[i]!), assignments: [["changes", [3, 0]], ["maps", [3]], ["engineering", [1]], ["lab", [2]]],
    }));
    assert.equal(hex(rootBindingDigest(b)), SIX.one.digest);
  });

  test("advancing a store revision alone changes neither root; a new trust choice changes it", () => {
    assert.equal(hex(rootBindingDigest(bound(lab({ snap: "start" })))), SIX.one.digest);
    const b = bound(go({
      selection: ONE_SEL(), args: labArgs(), answers: ["verdicts"], candidates: ["support"], level: "replay", table: labTable("withdraw", "02"),
      assignments: labBind(),
    }));
    assert.notEqual(hex(rootBindingDigest(b)), SIX.one.digest);
  });
});

// ---------------------------------------------------------------------------------------------
// §7 Same count, different questions

describe("invocations §7: Connect and Loose", () => {
  const utf8 = (s: string) => Buffer.from(s, "utf8").toString("hex");
  const tool = (letter: string, revision = "01", choice = "01") => col({ name: letter, source: utf8(`tools/${letter}`), revision, choice });
  const args = (): [string, ReturnType<typeof pairValue>][] => [
    ["entity", pairValue(CONNECT_SPEC.args[0]!)], ["dest", pairValue(CONNECT_SPEC.args[1]!)], ["curator", pairValue(CONNECT_SPEC.args[2]!)],
  ];
  const run = (root: string, o: { answers?: string[]; candidates?: string[]; level?: "answer" | "candidates" | "basis" | "replay"; tools?: number[]; c?: string; s?: string } = {}) =>
    bound(go({
      selection: selectionOf(root, []), args: args(), answers: o.answers ?? ["answer"], candidates: o.candidates ?? ["contributors"],
      level: o.level ?? "replay", table: [tool("C", o.c ?? "01"), tool("E"), tool("S", "01", o.s ?? "01")],
      assignments: [["catalog", [0]], ["tools", o.tools ?? [1, 2]]],
    }));

  test("all seven roots, every pair, and Connect on revision 05 keeps the first identity", () => {
    const r = {
      connect: run(CONNECT), loose: run(LOOSE), toolsSE: run(CONNECT, { tools: [2, 1] }),
      bothOutputs: run(CONNECT, { answers: ["contributors", "answer"], candidates: [] }), candidates: run(CONNECT, { level: "candidates" }),
      basis: run(CONNECT, { level: "basis" }), trustS: run(CONNECT, { s: "02" }),
    };
    const names = Object.keys(r) as (keyof typeof r)[];
    for (const n of names) expectRoot(r[n], SEVEN_SPECS[n], SEVEN[n]);
    crossCheck(names.map((n) => r[n]), names.map((n) => rootHex(SEVEN_SPECS[n])));
    assert.equal(hex(rootBindingDigest(run(CONNECT, { c: "05" }))), SEVEN.connect.digest);
  });
});

// ---------------------------------------------------------------------------------------------
// §8 Whose parent authorized D?

describe("invocations §8: Window", () => {
  const TRUST = "08";
  const table = (armed?: Armed) => [
    col({ name: "R", source: "52", revision: "01", choice: TRUST }, armed), col({ name: "E", source: "45", revision: "01", choice: TRUST }, armed),
    col({ name: "A", source: "41", revision: "01", choice: TRUST }, armed), col({ name: "M", source: "4d", revision: "02", choice: TRUST }, armed),
    col({ name: "D", source: "4d", revision: "02", boundary: "03", choice: TRUST }, armed),
  ];
  const RESTRICT = [[[2], 2, [[1]]], [[2], 3, [[1, 4]]], [[2, 1], 1, [[0, 4]]]] as const;
  const sel = () => selectionOf(WINDOW, [PARENT, COMPARE]);
  const win = (answers: string[], o: { decide?: (d: Decision) => boolean; armed?: Armed; restrictions?: readonly (readonly [readonly number[], number, readonly (readonly number[])[]])[] } = {}) =>
    go({
      selection: sel(), args: [["q", pairValue(qBN)]], answers, level: "replay", table: table(o.armed), assignments: [["lab", [0]], ["engineering", [1]], ["catalog", [2, 3]]],
      restrictions: (o.restrictions ?? RESTRICT) as never, ...(o.decide === undefined ? {} : { decide: o.decide }),
    });
  /** Twenty decisions by hand: execution, three root slots, the read at 0, the call at 2 with Parent's four slots and two
   * calls, each Compare with its two slots and two reads. Every site, even under a selection that enters no call. */
  const WINDOW_SITES = [
    ["execution", [], null], ["slot", [], 0], ["slot", [], 1], ["slot", [], 2], ["key", [], 0], ["argument", [], 2],
    ["slot", [2], 0], ["slot", [2], 1], ["slot", [2], 2], ["slot", [2], 3],
    ["argument", [2], 0], ["slot", [2, 0], 0], ["slot", [2, 0], 1], ["key", [2, 0], 0], ["key", [2, 0], 2],
    ["argument", [2], 1], ["slot", [2, 1], 0], ["slot", [2, 1], 1], ["key", [2, 1], 0], ["key", [2, 1], 2],
  ] as const;

  test("both outputs: 255 octets; original alone keeps all three restrictions: 254 octets; twenty decisions each", () => {
    for (const [answers, spec, published] of [[["original", "limited"], EIGHT_SPECS.window, EIGHT.window], [["original"], EIGHT_SPECS.original, EIGHT.original]] as const) {
      const rec = recorder();
      const armed: Armed = { log: [] };
      expectRoot(bound(win([...answers], { decide: rec.decide, armed })), spec, published);
      assert.deepEqual(sites(rec.seen), WINDOW_SITES);
      assert.deepEqual(armed.log, []);
      // Parent's changed slots and back's check, with the immediate parent positions.
      const slots = rec.seen.filter((d) => d.kind === "slot");
      assert.deepEqual(slots.map((d) => d.kind === "slot" ? [d.path, d.ordinal, d.columns, d.parents] : null), [
        [[], 0, [0], null], [[], 1, [1], null], [[], 2, [2, 3], null],
        [[2], 0, [0], null], [[2], 1, [1], null], [[2], 2, [3], [1]], [[2], 3, [4], [1]],
        [[2, 0], 0, [3], null], [[2, 0], 1, [4], null],
        [[2, 1], 0, [4], null], [[2, 1], 1, [4], [0]],
      ]);
    }
    crossCheck([bound(win(["original", "limited"])), bound(win(["original"]))], [rootHex(EIGHT_SPECS.window), rootHex(EIGHT_SPECS.original)]);
  });

  test("the impossible position 1 at [2,1] decodes as a claim yet cannot bind, under either selection", () => {
    const changed = [RESTRICT[0], RESTRICT[1], [[2, 1], 1, [[1, 4]]]] as const;
    for (const answers of [["original", "limited"], ["original"]]) {
      assert.equal(outcome(win(answers, { restrictions: changed })), `invalid-binding [["instructions",2],["instructions",1],["slots",1]]`);
    }
    const id = claim(rootHex(EIGHT_SPECS.position1), EIGHT.position1.digest);
    assert.equal(compareRoot(bound(win(["original", "limited"])), id), false);
  });
});

// ---------------------------------------------------------------------------------------------
// §12 Two paths to P

describe("invocations §12: four roots over two paths to P", () => {
  const pubs = (kp: "KP" | "DP", dp: "KP" | "DP" | null) => [
    choiceOf([], BODY.KB, PIN.BR), choiceOf([0n], BODY.JH, PIN.H), choiceOf([0n, 0n], BODY[kp], PIN.P),
    ...(dp === null ? [] : [choiceOf([1n, 0n], BODY[dp], PIN.P)]),
  ];
  const spec = (kp: "KP" | "DP", dp: "KP" | "DP" | null): RootSpec => ({
    ...A_SPEC, pin: PIN.BR,
    publications: [[[], REF.KB], [[0], REF.JH], [[0, 0], REF[kp]], ...(dp === null ? [] : [[[1, 0], REF[dp]] as const])],
  });
  const run = (kp: "KP" | "DP", dp: "KP" | "DP" | null) =>
    bound(go({ selection: selectionOf(hex(BR), [hex(H), hex(P)], pubs(kp, dp)), args: [["r", R()]], answers: ["keep"] }));
  const ROWS = [
    ["KP", "DP", 249, "a2c0d8896a6da66784ae2563b2855550b5bb7bc7ee3f86db6cea4a6e5535d5d7"],
    ["DP", "KP", 249, "98d2bef52d0a955b500c7ac097a85c1aced198e66e96a4fa7f324f4fc326c47c"],
    ["KP", null, 211, "f28511d62928a06eac3ea6fc02d047de6b3ed9f7e21a8b82fbb2ad15dc7dc866"],
    ["KP", "KP", 249, "76d5ced45f6942fc55b98e5dd8495dfb284bc34333d4c8224cc9f191558de429"],
  ] as const;

  test("all four bind with no lookup after selection; the first publications sequence is 150 octets", () => {
    const pubSeq = clean(rootHex(spec("KP", "DP")));
    const items = spec("KP", "DP").publications;
    const seq = clean(ar4(items));
    assert.deepEqual([seq.length / 2, sha(seq)], [150, "653e5375f1afa1e9a18b8f1b649dafa13f73f2339b01eb5817aaabf59872e074"]);
    assert.ok(pubSeq.includes(seq));
    const armedLookup = { throws: false };
    const sel = selectionOf(hex(BR), [hex(H), hex(P)], pubs("KP", "DP"), armedLookup);
    armedLookup.throws = true;
    const b = bound(go({ selection: sel, args: [["r", R()]], answers: ["keep"] }));
    assert.equal(rootBindingSelection(b), sel);
    assert.equal(selectionLinks(rootBindingSelection(b)), 4);
    const bindings = ROWS.map(([kp, dp, octets, digest]) => {
      const x = run(kp, dp);
      expectRoot(x, spec(kp, dp), { octets, digest });
      return x;
    });
    crossCheck(bindings, ROWS.map(([kp, dp]) => rootHex(spec(kp, dp))));
  });

  test("the execution decision lists all four selected publications in path order, the unused path included", () => {
    const rec = recorder();
    bound(go({ selection: selectionOf(hex(BR), [hex(H), hex(P)], pubs("KP", "DP")), args: [["r", R()]], answers: ["keep"], decide: rec.decide }));
    const d = rec.seen[0]!;
    assert.ok(d.kind === "execution");
    assert.deepEqual(d.publications, [
      { path: [], ref: REF.KB }, { path: [0n], ref: REF.JH }, { path: [0n, 0n], ref: REF.KP }, { path: [1n, 0n], ref: REF.DP },
    ]);
    // Branches calls only p: the call at 0 gets an argument decision; no instance exists for other.
    assert.deepEqual(sites(rec.seen), [["execution", [], null], ["argument", [], 0], ["argument", [0], 0]]);
  });
});

const ar4 = (items: RootSpec["publications"]) => {
  const n = items.length;
  return (0x80 | n).toString(16) + items.map(([p, ref]) => "82" + clean(path(p)) + clean(bs(ref))).join("");
};

// ---------------------------------------------------------------------------------------------
// The three opening questions

describe("the three opening questions", () => {
  test("How can One ask the same question after a withdrawal? Revisions bind evaluation, not the question", () => {
    const start = bound(lab({ snap: "start" }));
    const restore = bound(lab({ snap: "restore" }));
    const withdraw = bound(lab({ snap: "withdraw" }));
    assert.equal(hex(rootBindingBytes(start)), hex(rootBindingBytes(withdraw)));
    assert.equal(hex(rootBindingBytes(restore)), hex(rootBindingBytes(withdraw)));
    assert.equal(compareRoot(withdraw, claim(hex(withdrawalMember(53)))), true);
  });

  test("Which parent authorized C? The caller's chosen position travels: octet 174 differs, nothing else", () => {
    // root-grid.test.ts has the full §14 table; here the two rows directly.
    const sel = selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
    const t = [
      col({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
      col({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
      col({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
    ];
    const at = (i: number) => bound(go({
      selection: sel, args: [["z", pairValue("8200f4")], ["r", R()]], answers: ["zulu"], candidates: ["alpha"], clock: 0n, table: t,
      assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[i, 2]]]],
    }));
    const x = rootBindingBytes(at(0));
    const y = rootBindingBytes(at(1));
    const diff = [...x].flatMap((o, i) => (o === y[i] ? [] : [i]));
    assert.deepEqual([x.length, y.length, diff, x[174], y[174]], [184, 184, [174], 0, 1]);
  });

  test("Why does a restriction on a call that never runs still change the question? It is part of the binding", () => {
    // Window with original alone enters no call, yet its root keeps all three restrictions: 254 octets.
    const h = clean(rootHex(EIGHT_SPECS.original));
    const without = clean(rootHex({ ...EIGHT_SPECS.original, restrictions: [] }));
    assert.notEqual(sha(h), sha(without));
    assert.equal(h.length / 2, EIGHT.original.octets);
  });
});

void [K_PUB, J, COMP_B, E_RESTRICTION, isRootBinding, identityBytes, invocationPin, RootWork, unhex];
